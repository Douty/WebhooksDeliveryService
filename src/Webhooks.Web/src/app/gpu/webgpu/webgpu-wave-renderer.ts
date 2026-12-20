import { Vec3 } from '../matrix';
import { createRibbonGrid } from '../ribbon-grid';
import {
  BOOSTED_SPARKLE_COUNT,
  createLayerSettings,
  FULLSCREEN_TRIANGLE_VERTEX_COUNT,
  LAYER_SETTINGS_BYTES,
  LayerSettings,
  MSAA_SAMPLE_COUNT,
  QUAD_VERTEX_COUNT,
  RIBBON_SHEET_COUNT,
} from '../wave-config';
import { SCENE_UNIFORM_BYTES, WaveRenderer } from '../wave-renderer';
import {
  createLayerLayout,
  createSceneLayout,
  createWebGpuPipelines,
  LAYER_FORMAT,
  WebGpuPipelines,
} from './webgpu-pipelines';

const TRANSPARENT: GPUColor = { r: 0, g: 0, b: 0, a: 0 };
const OPAQUE_BLACK: GPUColor = { r: 0, g: 0, b: 0, a: 1 };

type LayerSettingsBuffers = Record<keyof LayerSettings, GPUBuffer>;

interface RibbonBuffers {
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexCount: number;
}

interface RenderTargets {
  multisampledWave: GPUTexture;
  waveLayer: GPUTexture;
  blurLayer: GPUTexture;
  horizontalBlurInput: GPUBindGroup;
  verticalGlowInput: GPUBindGroup;
  sharpCompositeInput: GPUBindGroup;
}

export class WebGpuWaveRenderer extends WaveRenderer {
  private readonly pipelines: WebGpuPipelines;
  private readonly layerLayout: GPUBindGroupLayout;
  private readonly sceneBuffer: GPUBuffer;
  private readonly sceneBindGroup: GPUBindGroup;
  private readonly layerSettingsBuffers: LayerSettingsBuffers;
  private readonly layerSampler: GPUSampler;
  private readonly ribbon: RibbonBuffers;
  private targets?: RenderTargets;

  static async create(
    canvas: HTMLCanvasElement,
    themeColor: Vec3,
  ): Promise<WebGpuWaveRenderer | null> {
    const device = await requestGpuDevice();
    if (!device) return null;

    const context = canvas.getContext('webgpu');
    if (!context) {
      device.destroy();
      return null;
    }
    return new WebGpuWaveRenderer(canvas, device, context, themeColor);
  }

  private constructor(
    canvas: HTMLCanvasElement,
    private readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    themeColor: Vec3,
  ) {
    super(canvas, themeColor);
    const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format: canvasFormat, alphaMode: 'opaque' });

    const sceneLayout = createSceneLayout(device);
    this.layerLayout = createLayerLayout(device);
    this.pipelines = createWebGpuPipelines(device, canvasFormat, sceneLayout, this.layerLayout);

    this.sceneBuffer = this.createUniformBuffer(SCENE_UNIFORM_BYTES);
    this.sceneBindGroup = device.createBindGroup({
      layout: sceneLayout,
      entries: [{ binding: 0, resource: { buffer: this.sceneBuffer } }],
    });

    this.layerSettingsBuffers = {
      horizontalBlur: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      verticalGlow: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      sharpComposite: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
    };
    this.layerSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.ribbon = this.createRibbonBuffers();

    device.lost.then(() => this.destroy());
    this.startAnimation();
  }

  protected override resizeRenderTargets(width: number, height: number): void {
    this.writeLayerSettings(createLayerSettings(height));
    this.destroyTargets();
    this.targets = this.createTargets(width, height);
  }

  protected override drawFrame(sceneUniforms: Float32Array): void {
    const targets = this.targets!;
    this.device.queue.writeBuffer(this.sceneBuffer, 0, sceneUniforms);

    const encoder = this.device.createCommandEncoder();
    this.drawWaveLayer(encoder, targets);
    this.drawHorizontalBlur(encoder, targets);
    this.drawToScreen(encoder, targets);
    this.device.queue.submit([encoder.finish()]);
  }

  protected override releaseGpuResources(): void {
    this.destroyTargets();
    this.device.destroy();
  }

  private writeLayerSettings(settings: LayerSettings): void {
    for (const layer of Object.keys(settings) as (keyof LayerSettings)[]) {
      this.device.queue.writeBuffer(this.layerSettingsBuffers[layer], 0, settings[layer]);
    }
  }

  private createTargets(width: number, height: number): RenderTargets {
    const waveLayer = this.createLayerTexture(width, height);
    const blurLayer = this.createLayerTexture(width, height);
    const settings = this.layerSettingsBuffers;
    return {
      multisampledWave: this.createLayerTexture(width, height, MSAA_SAMPLE_COUNT),
      waveLayer,
      blurLayer,
      horizontalBlurInput: this.createLayerBindGroup(waveLayer, settings.horizontalBlur),
      verticalGlowInput: this.createLayerBindGroup(blurLayer, settings.verticalGlow),
      sharpCompositeInput: this.createLayerBindGroup(waveLayer, settings.sharpComposite),
    };
  }

  private destroyTargets(): void {
    this.targets?.multisampledWave.destroy();
    this.targets?.waveLayer.destroy();
    this.targets?.blurLayer.destroy();
    this.targets = undefined;
  }

  private drawWaveLayer(encoder: GPUCommandEncoder, targets: RenderTargets): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: targets.multisampledWave.createView(),
          resolveTarget: targets.waveLayer.createView(),
          loadOp: 'clear',
          storeOp: 'discard',
          clearValue: TRANSPARENT,
        },
      ],
    });
    pass.setBindGroup(0, this.sceneBindGroup);

    pass.setPipeline(this.pipelines.ribbon);
    pass.setVertexBuffer(0, this.ribbon.vertexBuffer);
    pass.setIndexBuffer(this.ribbon.indexBuffer, 'uint32');
    pass.drawIndexed(this.ribbon.indexCount, RIBBON_SHEET_COUNT);

    pass.setPipeline(this.pipelines.sparkles);
    pass.draw(QUAD_VERTEX_COUNT, BOOSTED_SPARKLE_COUNT);
    pass.end();
  }

  private drawHorizontalBlur(encoder: GPUCommandEncoder, targets: RenderTargets): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: targets.blurLayer.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: TRANSPARENT,
        },
      ],
    });
    drawFullscreen(pass, this.pipelines.horizontalBlur, targets.horizontalBlurInput);
    pass.end();
  }

  private drawToScreen(encoder: GPUCommandEncoder, targets: RenderTargets): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: OPAQUE_BLACK,
        },
      ],
    });
    drawFullscreen(pass, this.pipelines.background, this.sceneBindGroup);
    drawFullscreen(pass, this.pipelines.verticalGlow, targets.verticalGlowInput);
    drawFullscreen(pass, this.pipelines.sharpComposite, targets.sharpCompositeInput);
    pass.end();
  }

  private createRibbonBuffers(): RibbonBuffers {
    const grid = createRibbonGrid();
    return {
      vertexBuffer: this.uploadBuffer(grid.vertices, GPUBufferUsage.VERTEX),
      indexBuffer: this.uploadBuffer(grid.indices, GPUBufferUsage.INDEX),
      indexCount: grid.indices.length,
    };
  }

  private uploadBuffer(data: Float32Array | Uint32Array, usage: GPUBufferUsageFlags): GPUBuffer {
    const buffer = this.device.createBuffer({
      size: data.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  private createUniformBuffer(byteSize: number): GPUBuffer {
    return this.device.createBuffer({
      size: byteSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  private createLayerTexture(width: number, height: number, sampleCount = 1): GPUTexture {
    const canBeSampled = sampleCount === 1;
    return this.device.createTexture({
      size: [width, height],
      sampleCount,
      format: LAYER_FORMAT,
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT | (canBeSampled ? GPUTextureUsage.TEXTURE_BINDING : 0),
    });
  }

  private createLayerBindGroup(source: GPUTexture, settings: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.layerLayout,
      entries: [
        { binding: 0, resource: source.createView() },
        { binding: 1, resource: this.layerSampler },
        { binding: 2, resource: { buffer: settings } },
      ],
    });
  }
}

async function requestGpuDevice(): Promise<GPUDevice | null> {
  if (!('gpu' in navigator)) return null;
  const adapter = await navigator.gpu.requestAdapter();
  return adapter ? adapter.requestDevice() : null;
}

function drawFullscreen(
  pass: GPURenderPassEncoder,
  pipeline: GPURenderPipeline,
  bindGroup: GPUBindGroup,
): void {
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(FULLSCREEN_TRIANGLE_VERTEX_COUNT);
}
