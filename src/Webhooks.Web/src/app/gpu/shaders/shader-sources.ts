import sceneUniforms from './shared/scene-uniforms.wgsl';
import ribbonHeight from './shared/ribbon-height.wgsl';
import layerBindings from './shared/layer-bindings.wgsl';
import fullscreenVertex from './vertex/fullscreen.wgsl';
import ribbonVertex from './vertex/ribbon.wgsl';
import sparkleVertex from './vertex/sparkle.wgsl';
import backgroundFragment from './fragment/background.wgsl';
import ribbonFragment from './fragment/ribbon.wgsl';
import sparkleFragment from './fragment/sparkle.wgsl';
import blurFragment from './fragment/blur.wgsl';
import compositeFragment from './fragment/composite.wgsl';
import { SPARKLE_COUNT } from '../wave-config';

const sparkleConstants = `const BASE_SPARKLE_COUNT: f32 = ${SPARKLE_COUNT}.0;\n`;

export interface ShaderSource {
  vertex: string;
  fragment: string;
}

export const SHADER_SOURCES = {
  background: {
    vertex: fullscreenVertex,
    fragment: sceneUniforms + backgroundFragment,
  },
  ribbon: {
    vertex: sceneUniforms + ribbonHeight + ribbonVertex,
    fragment: sceneUniforms + ribbonFragment,
  },
  sparkles: {
    vertex: sceneUniforms + ribbonHeight + sparkleConstants + sparkleVertex,
    fragment: sparkleFragment,
  },
  blur: {
    vertex: fullscreenVertex,
    fragment: layerBindings + blurFragment,
  },
  composite: {
    vertex: fullscreenVertex,
    fragment: layerBindings + compositeFragment,
  },
} satisfies Record<string, ShaderSource>;

export type ShaderName = keyof typeof SHADER_SOURCES;
