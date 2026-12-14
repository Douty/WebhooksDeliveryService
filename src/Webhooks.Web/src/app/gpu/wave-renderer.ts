import { lookAt, multiply, perspective, smoothstep, Vec3 } from './matrix';
import { createRibbonMesh, RibbonMesh } from './ribbon-mesh';
import {
  createLayerLayout,
  createSceneLayout,
  createWavePipelines,
  LAYER_FORMAT,
  MSAA_SAMPLE_COUNT,
  WavePipelines,
} from './wave-pipelines';

const DEFAULT_THEME_COLOR: Vec3 = [0.26, 0.7, 0.82];

const RIBBON_COLUMNS = 280;
const RIBBON_ROWS = 56;
const RIBBON_SHEET_COUNT = 2;
const SPARKLE_COUNT = 240;

const GLOW_BLUR_SIGMA = 1;
const GLOW_STRENGTH = 0.2;
const SHARP_LINE_STRENGTH = 0.1;
const MIN_BLUR_SIGMA = 0.5;
const REFERENCE_SCREEN_HEIGHT = 1080;

const CAMERA_POSITION: Vec3 = [0, 0.34, 2.6];
const CAMERA_TARGET: Vec3 = [0, 0, 0];
const WORLD_UP: Vec3 = [0, 1, 0];
const FIELD_OF_VIEW_RADIANS = (45 * Math.PI) / 180;
const NEAR_PLANE = 0.1;
const FAR_PLANE = 20;

const MAX_PIXEL_RATIO = 2;
const MAX_FRAME_SECONDS = 0.05;
const FADE_IN_SPEED = 0.7;
const REDUCED_MOTION_SPEED = 0.25;

const SCENE_UNIFORM_FLOATS = 32;
const LAYER_SETTINGS_BYTES = 16;
const QUAD_VERTEX_COUNT = 6;
const FULLSCREEN_TRIANGLE_VERTEX_COUNT = 3;
const TRANSPARENT: GPUColor = { r: 0, g: 0, b: 0, a: 0 };
const OPAQUE_BLACK: GPUColor = { r: 0, g: 0, b: 0, a: 1 };

interface LayerSettingsBuffers {
  horizontalBlur: GPUBuffer;
  verticalGlow: GPUBuffer;
  sharpComposite: GPUBuffer;
}

interface RenderTargets {
  multisampledWave: GPUTexture;
  waveLayer: GPUTexture;
  blurLayer: GPUTexture;
  horizontalBlurInput: GPUBindGroup;
  verticalGlowInput: GPUBindGroup;
  sharpCompositeInput: GPUBindGroup;
}

export class WaveRenderer {
  private readonly pipelines: WavePipelines;
  private readonly layerLayout: GPUBindGroupLayout;
  private readonly sceneBuffer: GPUBuffer;
  private readonly sceneBindGroup: GPUBindGroup;
  private readonly sceneUniforms = new Float32Array(SCENE_UNIFORM_FLOATS);
  private readonly layerSettings: LayerSettingsBuffers;
  private readonly layerSampler: GPUSampler;
  private readonly ribbonMesh: RibbonMesh;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  private targets?: RenderTargets;
  private elapsedSeconds = 0;
  private fadeProgress = 0;
  private lastFrameTime = performance.now();
  private animationFrameId = 0;
  private destroyed = false;

  static async create(
    canvas: HTMLCanvasElement,
    themeColor: Vec3 = DEFAULT_THEME_COLOR,
  ): Promise<WaveRenderer | null> {
    const device = await requestGpuDevice();
    if (!device) return null;

    const context = canvas.getContext('webgpu');
    if (!context) {
      device.destroy();
      return null;
    }
    return new WaveRenderer(canvas, device, context, themeColor);
  }

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    private readonly themeColor: Vec3,
  ) {
    const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format: canvasFormat, alphaMode: 'opaque' });

    const sceneLayout = createSceneLayout(device);
    this.layerLayout = createLayerLayout(device);
    this.pipelines = createWavePipelines(device, canvasFormat, sceneLayout, this.layerLayout);

    this.sceneBuffer = this.createUniformBuffer(this.sceneUniforms.byteLength);
    this.sceneBindGroup = device.createBindGroup({
      layout: sceneLayout,
      entries: [{ binding: 0, resource: { buffer: this.sceneBuffer } }],
    });

    this.layerSettings = {
      horizontalBlur: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      verticalGlow: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      sharpComposite: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
    };
    this.layerSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.ribbonMesh = createRibbonMesh(device, RIBBON_COLUMNS, RIBBON_ROWS);

    device.lost.then(() => this.destroy());
    this.animationFrameId = requestAnimationFrame(this.renderFrame);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.animationFrameId);
    this.destroyTargets();
    this.device.destroy();
  }

  private readonly renderFrame = (now: number): void => {
    if (this.destroyed) return;
    this.advanceClock(now);
    this.resizeToDisplay();
    this.writeSceneUniforms();
    this.drawFrame(this.targets!);
    this.animationFrameId = requestAnimationFrame(this.renderFrame);
  };

  private advanceClock(now: number): void {
    const deltaSeconds = Math.min(MAX_FRAME_SECONDS, (now - this.lastFrameTime) / 1000);
    const motionSpeed = this.reducedMotion.matches ? REDUCED_MOTION_SPEED : 1;
    this.lastFrameTime = now;
    this.elapsedSeconds += deltaSeconds * motionSpeed;
    this.fadeProgress = Math.min(1, this.fadeProgress + deltaSeconds * FADE_IN_SPEED);
  }

  private resizeToDisplay(): void {
    const pixelRatio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * pixelRatio));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * pixelRatio));
    const sizeUnchanged = width === this.canvas.width && height === this.canvas.height;
    if (sizeUnchanged && this.targets) return;

    this.canvas.width = width;
    this.canvas.height = height;
    this.writeLayerSettings(height);
    this.destroyTargets();
    this.targets = this.createTargets(width, height);
  }

  private writeLayerSettings(screenHeight: number): void {
    const blurSigma = Math.max(
      MIN_BLUR_SIGMA,
      (GLOW_BLUR_SIGMA * screenHeight) / REFERENCE_SCREEN_HEIGHT,
    );
    const { horizontalBlur, verticalGlow, sharpComposite } = this.layerSettings;
    this.writeLayerSetting(horizontalBlur, [1, 0], blurSigma, 1);
    this.writeLayerSetting(verticalGlow, [0, 1], blurSigma, GLOW_STRENGTH);
    this.writeLayerSetting(sharpComposite, [0, 0], 0, SHARP_LINE_STRENGTH);
  }

  private writeLayerSetting(
    buffer: GPUBuffer,
    blurDirection: [number, number],
    blurSigma: number,
    strength: number,
  ): void {
    const settings = new Float32Array([...blurDirection, blurSigma, strength]);
    this.device.queue.writeBuffer(buffer, 0, settings);
  }

  private createTargets(width: number, height: number): RenderTargets {
    const waveLayer = this.createLayerTexture(width, height);
    const blurLayer = this.createLayerTexture(width, height);
    return {
      multisampledWave: this.createLayerTexture(width, height, MSAA_SAMPLE_COUNT),
      waveLayer,
      blurLayer,
      horizontalBlurInput: this.createLayerBindGroup(waveLayer, this.layerSettings.horizontalBlur),
      verticalGlowInput: this.createLayerBindGroup(blurLayer, this.layerSettings.verticalGlow),
      sharpCompositeInput: this.createLayerBindGroup(waveLayer, this.layerSettings.sharpComposite),
    };
  }

  private destroyTargets(): void {
    this.targets?.multisampledWave.destroy();
    this.targets?.waveLayer.destroy();
    this.targets?.blurLayer.destroy();
    this.targets = undefined;
  }

  private writeSceneUniforms(): void {
    const { width, height } = this.canvas;
    const projection = perspective(FIELD_OF_VIEW_RADIANS, width / height, NEAR_PLANE, FAR_PLANE);
    const view = lookAt(CAMERA_POSITION, CAMERA_TARGET, WORLD_UP);
    // prettier-ignore
    this.sceneUniforms.set([
      ...multiply(projection, view),
      ...CAMERA_POSITION, 1,
      ...this.themeColor, 1,
      width, height, this.elapsedSeconds, smoothstep(this.fadeProgress),
    ]);
    this.device.queue.writeBuffer(this.sceneBuffer, 0, this.sceneUniforms);
  }

  private drawFrame(targets: RenderTargets): void {
    const encoder = this.device.createCommandEncoder();
    this.drawWaveLayer(encoder, targets);
    this.drawHorizontalBlur(encoder, targets);
    this.drawToScreen(encoder, targets);
    this.device.queue.submit([encoder.finish()]);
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
    pass.setVertexBuffer(0, this.ribbonMesh.vertexBuffer);
    pass.setIndexBuffer(this.ribbonMesh.indexBuffer, 'uint32');
    pass.drawIndexed(this.ribbonMesh.indexCount, RIBBON_SHEET_COUNT);

    pass.setPipeline(this.pipelines.sparkles);
    pass.draw(QUAD_VERTEX_COUNT, SPARKLE_COUNT);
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
