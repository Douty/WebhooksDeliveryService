import { SHADER_SOURCES, ShaderSource } from '../shaders/shader-sources';
import { RIBBON_VERTEX_STRIDE } from '../ribbon-grid';
import { MSAA_SAMPLE_COUNT } from '../wave-config';

export const LAYER_FORMAT: GPUTextureFormat = 'rgba16float';

export interface WebGpuPipelines {
  background: GPURenderPipeline;
  ribbon: GPURenderPipeline;
  sparkles: GPURenderPipeline;
  horizontalBlur: GPURenderPipeline;
  verticalGlow: GPURenderPipeline;
  sharpComposite: GPURenderPipeline;
}

interface PipelineOptions {
  bindGroupLayout: GPUBindGroupLayout;
  shader: ShaderSource;
  targetFormat: GPUTextureFormat;
  blend?: GPUBlendState;
  vertexBuffers?: GPUVertexBufferLayout[];
  sampleCount?: number;
}

const RIBBON_VERTEX_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: RIBBON_VERTEX_STRIDE,
  attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
};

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

export function createWebGpuPipelines(
  device: GPUDevice,
  canvasFormat: GPUTextureFormat,
  sceneLayout: GPUBindGroupLayout,
  layerLayout: GPUBindGroupLayout,
): WebGpuPipelines {
  const build = (options: PipelineOptions) => createPipeline(device, options);

  return {
    background: build({
      bindGroupLayout: sceneLayout,
      shader: SHADER_SOURCES.background,
      targetFormat: canvasFormat,
    }),
    ribbon: build({
      bindGroupLayout: sceneLayout,
      shader: SHADER_SOURCES.ribbon,
      targetFormat: LAYER_FORMAT,
      blend: ADDITIVE_BLEND,
      vertexBuffers: [RIBBON_VERTEX_LAYOUT],
      sampleCount: MSAA_SAMPLE_COUNT,
    }),
    sparkles: build({
      bindGroupLayout: sceneLayout,
      shader: SHADER_SOURCES.sparkles,
      targetFormat: LAYER_FORMAT,
      blend: ADDITIVE_BLEND,
      sampleCount: MSAA_SAMPLE_COUNT,
    }),
    horizontalBlur: build({
      bindGroupLayout: layerLayout,
      shader: SHADER_SOURCES.blur,
      targetFormat: LAYER_FORMAT,
    }),
    verticalGlow: build({
      bindGroupLayout: layerLayout,
      shader: SHADER_SOURCES.blur,
      targetFormat: canvasFormat,
      blend: ADDITIVE_BLEND,
    }),
    sharpComposite: build({
      bindGroupLayout: layerLayout,
      shader: SHADER_SOURCES.composite,
      targetFormat: canvasFormat,
      blend: ADDITIVE_BLEND,
    }),
  };
}

function createPipeline(device: GPUDevice, options: PipelineOptions): GPURenderPipeline {
  return device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [options.bindGroupLayout] }),
    vertex: {
      module: device.createShaderModule({ code: options.shader.vertex }),
      entryPoint: 'main',
      buffers: options.vertexBuffers ?? [],
    },
    fragment: {
      module: device.createShaderModule({ code: options.shader.fragment }),
      entryPoint: 'main',
      targets: [{ format: options.targetFormat, blend: options.blend }],
    },
    primitive: { topology: 'triangle-list' },
    multisample: { count: options.sampleCount ?? 1 },
  });
}
