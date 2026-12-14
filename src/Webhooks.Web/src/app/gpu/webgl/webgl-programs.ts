import { SHADER_SOURCES, ShaderName, ShaderSource } from '../shaders/shader-sources';
import { translateWgslToGlsl } from './wgsl-to-glsl';

export const SCENE_UNIFORM_BINDING = 0;
export const LAYER_SETTINGS_BINDING = 1;
export const LAYER_TEXTURE_UNIT = 0;

export type WebGlPrograms = Record<ShaderName, WebGLProgram>;

export function createWebGlPrograms(gl: WebGL2RenderingContext): WebGlPrograms {
  const glslCache = new Map<string, string>();
  const toGlsl = (wgsl: string) => {
    if (!glslCache.has(wgsl)) glslCache.set(wgsl, translateWgslToGlsl(wgsl));
    return glslCache.get(wgsl)!;
  };
  const build = ({ vertex, fragment }: ShaderSource) =>
    linkProgram(gl, toGlsl(vertex), toGlsl(fragment));

  const shaderNames = Object.keys(SHADER_SOURCES) as ShaderName[];
  return Object.fromEntries(
    shaderNames.map((name) => [name, build(SHADER_SOURCES[name])]),
  ) as WebGlPrograms;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`WebGL program failed to link: ${gl.getProgramInfoLog(program)}`);
  }

  bindUniformBlock(gl, program, 'SceneUniformsBlock', SCENE_UNIFORM_BINDING);
  bindUniformBlock(gl, program, 'LayerSettingsBlock', LAYER_SETTINGS_BINDING);
  bindTextureUnit(gl, program, 'layerTexture', LAYER_TEXTURE_UNIT);
  return program;
}

function compileShader(gl: WebGL2RenderingContext, type: GLenum, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`WebGL shader failed to compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function bindUniformBlock(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  blockName: string,
  binding: number,
): void {
  const blockIndex = gl.getUniformBlockIndex(program, blockName);
  if (blockIndex !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, blockIndex, binding);
}

function bindTextureUnit(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  samplerName: string,
  textureUnit: number,
): void {
  const location = gl.getUniformLocation(program, samplerName);
  if (!location) return;
  gl.useProgram(program);
  gl.uniform1i(location, textureUnit);
}
