import { Vec3 } from './matrix';
import { DEFAULT_THEME_COLOR } from './wave-config';
import { WaveRenderer } from './wave-renderer';
import { WebGlWaveRenderer } from './webgl/webgl-wave-renderer';
import { WebGpuWaveRenderer } from './webgpu/webgpu-wave-renderer';

export async function createWaveRenderer(
  canvas: HTMLCanvasElement,
  themeColor: Vec3 = DEFAULT_THEME_COLOR,
): Promise<WaveRenderer | null> {
  try {
    const webGpuRenderer = await WebGpuWaveRenderer.create(canvas, themeColor);
    if (webGpuRenderer) return webGpuRenderer;
  } catch (error) {
    console.warn('WebGPU wave renderer failed, falling back to WebGL.', error);
  }
  return WebGlWaveRenderer.create(canvas, themeColor);
}
