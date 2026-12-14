const WAVE_FREQUENCY = 2.2;
const WAVE_SPEED = 0.45;
const MAIN_WAVE_AMPLITUDE = 0.13;
const MAIN_WAVE_DEPTH_TWIST = 1.4;
const DETAIL_WAVE_AMPLITUDE = 0.025;
const DETAIL_WAVE_DEPTH_TWIST = 2.0;
const SHEET_BASE_HEIGHT = -0.12;
const SHEET_SPACING = 0.05;
const SHEET_PHASE_SHIFT = 2.4;

fn ribbonHeight(x: f32, z: f32, sheetIndex: f32) -> f32 {
  let phase = x * WAVE_FREQUENCY + scene.time * WAVE_SPEED + sheetIndex * SHEET_PHASE_SHIFT;
  let mainWave = sin(phase + z * MAIN_WAVE_DEPTH_TWIST) * MAIN_WAVE_AMPLITUDE;
  let detailWave = sin(phase * 2.0 + z * DETAIL_WAVE_DEPTH_TWIST) * DETAIL_WAVE_AMPLITUDE;
  return SHEET_BASE_HEIGHT + sheetIndex * SHEET_SPACING + mainWave + detailWave;
}
