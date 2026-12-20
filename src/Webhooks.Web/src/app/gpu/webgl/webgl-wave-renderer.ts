import { Vec3 } from '../matrix';
import { createRibbonGrid, RIBBON_VERTEX_STRIDE, RibbonGrid } from '../ribbon-grid';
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
  createWebGlPrograms,
  LAYER_SETTINGS_BINDING,
  LAYER_TEXTURE_UNIT,
  SCENE_UNIFORM_BINDING,
  WebGlPrograms,
} from './webgl-programs';

type Rgba = [number, number, number, number];

const TRANSPARENT: Rgba = [0, 0, 0, 0];
const OPAQUE_BLACK: Rgba = [0, 0, 0, 1];
const GRID_UV_ATTRIBUTE = 0;

type LayerSettingsBuffers = Record<keyof LayerSettings, WebGLBuffer>;

interface TextureLayer {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
}

interface MultisampledLayer {
  renderbuffer: WebGLRenderbuffer;
  framebuffer: WebGLFramebuffer;
}

interface RenderTargets {
  multisampledWave: MultisampledLayer | null;
  waveLayer: TextureLayer;
  blurLayer: TextureLayer;
}

export class WebGlWaveRenderer extends WaveRenderer {
  private readonly programs: WebGlPrograms;
  private readonly layerFormat: GLenum;
  private readonly sampleCount: number;
  private readonly sceneBuffer: WebGLBuffer;
  private readonly layerSettingsBuffers: LayerSettingsBuffers;
  private readonly ribbonVertexArray: WebGLVertexArrayObject;
  private readonly ribbonIndexCount: number;
  private readonly emptyVertexArray: WebGLVertexArrayObject;
  private targets?: RenderTargets;

  static create(canvas: HTMLCanvasElement, themeColor: Vec3): WebGlWaveRenderer | null {
    if (typeof WebGL2RenderingContext === 'undefined') return null;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
    });
    return gl ? new WebGlWaveRenderer(canvas, gl, themeColor) : null;
  }

  private constructor(
    canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    themeColor: Vec3,
  ) {
    super(canvas, themeColor);
    this.layerFormat = gl.getExtension('EXT_color_buffer_float') ? gl.RGBA16F : gl.RGBA8;
    this.sampleCount = this.supportedSampleCount();
    this.programs = createWebGlPrograms(gl);

    this.sceneBuffer = this.createUniformBuffer(SCENE_UNIFORM_BYTES);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, SCENE_UNIFORM_BINDING, this.sceneBuffer);
    this.layerSettingsBuffers = {
      horizontalBlur: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      verticalGlow: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
      sharpComposite: this.createUniformBuffer(LAYER_SETTINGS_BYTES),
    };

    const grid = createRibbonGrid();
    this.ribbonVertexArray = this.createRibbonVertexArray(grid);
    this.ribbonIndexCount = grid.indices.length;
    this.emptyVertexArray = gl.createVertexArray();

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.startAnimation();
  }

  protected override resizeRenderTargets(width: number, height: number): void {
    this.writeLayerSettings(createLayerSettings(height));
    this.destroyTargets();
    this.targets = {
      multisampledWave: this.sampleCount > 0 ? this.createMultisampledLayer(width, height) : null,
      waveLayer: this.createTextureLayer(width, height),
      blurLayer: this.createTextureLayer(width, height),
    };
  }

  protected override drawFrame(sceneUniforms: Float32Array): void {
    const gl = this.gl;
    const targets = this.targets!;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.sceneBuffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, sceneUniforms);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    this.drawWaveLayer(targets);
    this.drawHorizontalBlur(targets);
    this.drawToScreen(targets);
  }

  protected override releaseGpuResources(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.targets = undefined;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private readonly handleContextLost = (): void => this.destroy();

  private drawWaveLayer(targets: RenderTargets): void {
    const gl = this.gl;
    const renderTarget = targets.multisampledWave ?? targets.waveLayer;
    this.bindAndClear(renderTarget.framebuffer, TRANSPARENT);
    this.setAdditiveBlending(true);

    gl.useProgram(this.programs.ribbon);
    gl.bindVertexArray(this.ribbonVertexArray);
    gl.drawElementsInstanced(
      gl.TRIANGLES,
      this.ribbonIndexCount,
      gl.UNSIGNED_INT,
      0,
      RIBBON_SHEET_COUNT,
    );

    gl.useProgram(this.programs.sparkles);
    gl.bindVertexArray(this.emptyVertexArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, QUAD_VERTEX_COUNT, BOOSTED_SPARKLE_COUNT);

    if (targets.multisampledWave) {
      this.resolveMultisampled(targets.multisampledWave, targets.waveLayer);
    }
  }

  private drawHorizontalBlur(targets: RenderTargets): void {
    this.bindAndClear(targets.blurLayer.framebuffer, TRANSPARENT);
    this.setAdditiveBlending(false);
    this.drawLayer(this.programs.blur, targets.waveLayer, this.layerSettingsBuffers.horizontalBlur);
  }

  private drawToScreen(targets: RenderTargets): void {
    const settings = this.layerSettingsBuffers;
    this.bindAndClear(null, OPAQUE_BLACK);
    this.setAdditiveBlending(false);
    this.drawFullscreen(this.programs.background);

    this.setAdditiveBlending(true);
    this.drawLayer(this.programs.blur, targets.blurLayer, settings.verticalGlow);
    this.drawLayer(this.programs.composite, targets.waveLayer, settings.sharpComposite);
  }

  private drawLayer(program: WebGLProgram, source: TextureLayer, settings: WebGLBuffer): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + LAYER_TEXTURE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, LAYER_SETTINGS_BINDING, settings);
    this.drawFullscreen(program);
  }

  private drawFullscreen(program: WebGLProgram): void {
    const gl = this.gl;
    gl.useProgram(program);
    gl.bindVertexArray(this.emptyVertexArray);
    gl.drawArrays(gl.TRIANGLES, 0, FULLSCREEN_TRIANGLE_VERTEX_COUNT);
  }

  private bindAndClear(framebuffer: WebGLFramebuffer | null, [r, g, b, a]: Rgba): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  private setAdditiveBlending(enabled: boolean): void {
    const gl = this.gl;
    if (!enabled) {
      gl.disable(gl.BLEND);
      return;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
  }

  private resolveMultisampled(source: MultisampledLayer, destination: TextureLayer): void {
    const gl = this.gl;
    const { width, height } = this.canvas;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, destination.framebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  private writeLayerSettings(settings: LayerSettings): void {
    const gl = this.gl;
    for (const layer of Object.keys(settings) as (keyof LayerSettings)[]) {
      gl.bindBuffer(gl.UNIFORM_BUFFER, this.layerSettingsBuffers[layer]);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, settings[layer]);
    }
  }

  private supportedSampleCount(): number {
    const gl = this.gl;
    const sampleCounts = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      this.layerFormat,
      gl.SAMPLES,
    ) as Int32Array | null;
    return Math.min(MSAA_SAMPLE_COUNT, sampleCounts?.[0] ?? 0);
  }

  private createTextureLayer(width: number, height: number): TextureLayer {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.layerFormat, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer };
  }

  private createMultisampledLayer(width: number, height: number): MultisampledLayer {
    const gl = this.gl;
    const renderbuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
    gl.renderbufferStorageMultisample(
      gl.RENDERBUFFER,
      this.sampleCount,
      this.layerFormat,
      width,
      height,
    );

    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, renderbuffer);
    return { renderbuffer, framebuffer };
  }

  private destroyTargets(): void {
    const gl = this.gl;
    const targets = this.targets;
    if (!targets) return;

    for (const layer of [targets.waveLayer, targets.blurLayer]) {
      gl.deleteTexture(layer.texture);
      gl.deleteFramebuffer(layer.framebuffer);
    }
    if (targets.multisampledWave) {
      gl.deleteRenderbuffer(targets.multisampledWave.renderbuffer);
      gl.deleteFramebuffer(targets.multisampledWave.framebuffer);
    }
    this.targets = undefined;
  }

  private createRibbonVertexArray(grid: RibbonGrid): WebGLVertexArrayObject {
    const gl = this.gl;
    const vertexArray = gl.createVertexArray();
    gl.bindVertexArray(vertexArray);

    this.uploadBuffer(gl.ARRAY_BUFFER, grid.vertices);
    gl.enableVertexAttribArray(GRID_UV_ATTRIBUTE);
    gl.vertexAttribPointer(GRID_UV_ATTRIBUTE, 2, gl.FLOAT, false, RIBBON_VERTEX_STRIDE, 0);
    this.uploadBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.indices);

    gl.bindVertexArray(null);
    return vertexArray;
  }

  private uploadBuffer(target: GLenum, data: Float32Array | Uint32Array): WebGLBuffer {
    const gl = this.gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  }

  private createUniformBuffer(byteSize: number): WebGLBuffer {
    const gl = this.gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, byteSize, gl.DYNAMIC_DRAW);
    return buffer;
  }
}
