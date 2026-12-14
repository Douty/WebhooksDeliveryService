const WAVE_FREQUENCY: f32 = 2.2;
const WAVE_SPEED: f32 = 0.45;
const MAIN_WAVE_AMPLITUDE: f32 = 0.13;
const MAIN_WAVE_DEPTH_TWIST: f32 = 1.4;
const DETAIL_WAVE_AMPLITUDE: f32 = 0.025;
const DETAIL_WAVE_DEPTH_TWIST: f32 = 2.0;
const SHEET_BASE_HEIGHT: f32 = -0.12;
const SHEET_SPACING: f32 = 0.05;
const SHEET_PHASE_SHIFT: f32 = 2.4;

fn ribbonHeight(x: f32, z: f32, sheetIndex: f32) -> f32 {
  let phase: f32 = x * WAVE_FREQUENCY + scene.time * WAVE_SPEED + sheetIndex * SHEET_PHASE_SHIFT;
  let mainWave: f32 = sin(phase + z * MAIN_WAVE_DEPTH_TWIST) * MAIN_WAVE_AMPLITUDE;
  let detailWave: f32 = sin(phase * 2.0 + z * DETAIL_WAVE_DEPTH_TWIST) * DETAIL_WAVE_AMPLITUDE;
  return SHEET_BASE_HEIGHT + sheetIndex * SHEET_SPACING + mainWave + detailWave;
}
