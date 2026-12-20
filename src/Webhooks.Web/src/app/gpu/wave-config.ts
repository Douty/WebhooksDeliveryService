import { Vec3 } from './matrix';

export const DEFAULT_THEME_COLOR: Vec3 = [0.26, 0.7, 0.82];

export const RIBBON_COLUMNS = 280;
export const RIBBON_ROWS = 56;
export const RIBBON_SHEET_COUNT = 2;
export const SPARKLE_COUNT = 240;
export const BOOSTED_SPARKLE_COUNT = SPARKLE_COUNT * 3;
export const BOOSTED_SPARKLE_SPEED = 6;
export const MSAA_SAMPLE_COUNT = 4;

export const GLOW_BLUR_SIGMA = 1;
export const GLOW_STRENGTH = 0.2;
export const SHARP_LINE_STRENGTH = 0.1;
const MIN_BLUR_SIGMA = 0.5;
const REFERENCE_SCREEN_HEIGHT = 1080;

export const QUAD_VERTEX_COUNT = 6;
export const FULLSCREEN_TRIANGLE_VERTEX_COUNT = 3;
export const LAYER_SETTINGS_BYTES = 4 * Float32Array.BYTES_PER_ELEMENT;

export interface LayerSettings {
  horizontalBlur: Float32Array;
  verticalGlow: Float32Array;
  sharpComposite: Float32Array;
}

export function createLayerSettings(screenHeight: number): LayerSettings {
  const blurSigma = Math.max(
    MIN_BLUR_SIGMA,
    (GLOW_BLUR_SIGMA * screenHeight) / REFERENCE_SCREEN_HEIGHT,
  );
  return {
    horizontalBlur: packLayerSettings([1, 0], blurSigma, 1),
    verticalGlow: packLayerSettings([0, 1], blurSigma, GLOW_STRENGTH),
    sharpComposite: packLayerSettings([0, 0], 0, SHARP_LINE_STRENGTH),
  };
}

function packLayerSettings(
  blurDirection: [number, number],
  blurSigma: number,
  strength: number,
): Float32Array {
  return new Float32Array([...blurDirection, blurSigma, strength]);
}
