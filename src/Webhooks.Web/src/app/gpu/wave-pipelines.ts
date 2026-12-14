import sceneUniforms from './shaders/shared/scene-uniforms.wgsl';
import ribbonHeight from './shaders/shared/ribbon-height.wgsl';
import layerBindings from './shaders/shared/layer-bindings.wgsl';
import fullscreenVertex from './shaders/vertex/fullscreen.wgsl';
import ribbonVertex from './shaders/vertex/ribbon.wgsl';
import sparkleVertex from './shaders/vertex/sparkle.wgsl';
import backgroundFragment from './shaders/fragment/background.wgsl';
import ribbonFragment from './shaders/fragment/ribbon.wgsl';
import sparkleFragment from './shaders/fragment/sparkle.wgsl';
import blurFragment from './shaders/fragment/blur.wgsl';
import compositeFragment from './shaders/fragment/composite.wgsl';
import { RIBBON_VERTEX_LAYOUT } from './ribbon-mesh';

export const LAYER_FORMAT: GPUTextureFormat = 'rgba16float';
export const MSAA_SAMPLE_COUNT = 4;

export interface WavePipelines {
  background: GPURenderPipeline;
  ribbon: GPURenderPipeline;
  sparkles: GPURenderPipeline;
  horizontalBlur: GPURenderPipeline;
  verticalGlow: GPURenderPipeline;
  sharpComposite: GPURenderPipeline;
}

interface PipelineOptions {
  bindGroupLayout: GPUBindGroupLayout;
  vertexShader: string;
  fragmentShader: string;
  targetFormat: GPUTextureFormat;
  blend?: GPUBlendState;
  vertexBuffers?: GPUVertexBufferLayout[];
  sampleCount?: number;
}

const ADDITIVE_BLEND: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
};

export function createSceneLayout(device: GPUDevice): GPUBindGroupLayout {
  return device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
    ],
  });
}

export function createLayerLayout(device: GPUDevice): GPUBindGroupLayout {
  return device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: {} },
    ],
  });
}

export function createWavePipelines(
  device: GPUDevice,
  canvasFormat: GPUTextureFormat,
  sceneLayout: GPUBindGroupLayout,
  layerLayout: GPUBindGroupLayout,
): WavePipelines {
  const build = (options: PipelineOptions) => createPipeline(device, options);

  return {
    background: build({
      bindGroupLayout: sceneLayout,
      vertexShader: fullscreenVertex,
      fragmentShader: sceneUniforms + backgroundFragment,
      targetFormat: canvasFormat,
    }),
    ribbon: build({
      bindGroupLayout: sceneLayout,
      vertexShader: sceneUniforms + ribbonHeight + ribbonVertex,
      fragmentShader: sceneUniforms + ribbonFragment,
      targetFormat: LAYER_FORMAT,
      blend: ADDITIVE_BLEND,
      vertexBuffers: [RIBBON_VERTEX_LAYOUT],
      sampleCount: MSAA_SAMPLE_COUNT,
    }),
    sparkles: build({
      bindGroupLayout: sceneLayout,
      vertexShader: sceneUniforms + ribbonHeight + sparkleVertex,
      fragmentShader: sparkleFragment,
      targetFormat: LAYER_FORMAT,
      blend: ADDITIVE_BLEND,
      sampleCount: MSAA_SAMPLE_COUNT,
    }),
    horizontalBlur: build({
      bindGroupLayout: layerLayout,
      vertexShader: fullscreenVertex,
      fragmentShader: layerBindings + blurFragment,
      targetFormat: LAYER_FORMAT,
    }),
    verticalGlow: build({
      bindGroupLayout: layerLayout,
      vertexShader: fullscreenVertex,
      fragmentShader: layerBindings + blurFragment,
      targetFormat: canvasFormat,
      blend: ADDITIVE_BLEND,
    }),
    sharpComposite: build({
      bindGroupLayout: layerLayout,
      vertexShader: fullscreenVertex,
      fragmentShader: layerBindings + compositeFragment,
      targetFormat: canvasFormat,
      blend: ADDITIVE_BLEND,
    }),
  };
}

function createPipeline(device: GPUDevice, options: PipelineOptions): GPURenderPipeline {
  return device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [options.bindGroupLayout] }),
    vertex: {
      module: device.createShaderModule({ code: options.vertexShader }),
      entryPoint: 'main',
      buffers: options.vertexBuffers ?? [],
    },
    fragment: {
      module: device.createShaderModule({ code: options.fragmentShader }),
      entryPoint: 'main',
      targets: [{ format: options.targetFormat, blend: options.blend }],
    },
    primitive: { topology: 'triangle-list' },
    multisample: { count: options.sampleCount ?? 1 },
  });
}
