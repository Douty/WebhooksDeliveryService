struct VertexOut {
  @builtin(position) clipPosition: vec4f,
  @location(0) worldPosition: vec3f,
  @location(1) normal: vec3f,
  @location(2) edgeFade: f32,
};

const RIBBON_HALF_WIDTH: f32 = 3.4;
const RIBBON_HALF_DEPTH: f32 = 0.9;
const END_FADE_WIDTH: f32 = 0.1;
const DEPTH_FADE_WIDTH: f32 = 0.3;
const BACK_SHEET_DIMMING: f32 = 0.35;
const NORMAL_SAMPLE_STEP: f32 = 0.01;

fn ribbonNormal(x: f32, z: f32, sheetIndex: f32) -> vec3f {
  let offset: f32 = NORMAL_SAMPLE_STEP;
  let slopeAlongX: f32 = (ribbonHeight(x + offset, z, sheetIndex) - ribbonHeight(x - offset, z, sheetIndex)) / (2.0 * offset);
  let slopeAlongZ: f32 = (ribbonHeight(x, z + offset, sheetIndex) - ribbonHeight(x, z - offset, sheetIndex)) / (2.0 * offset);
  return vec3f(-slopeAlongX, 1.0, -slopeAlongZ);
}

fn ribbonEdgeFade(grid: vec2f) -> f32 {
  let fadeAtEnds: f32 = smoothstep(0.0, END_FADE_WIDTH, grid.x) * smoothstep(1.0, 1.0 - END_FADE_WIDTH, grid.x);
  let fadeAtFrontAndBack: f32 = smoothstep(0.0, DEPTH_FADE_WIDTH, grid.y) * smoothstep(1.0, 1.0 - DEPTH_FADE_WIDTH, grid.y);
  return fadeAtEnds * fadeAtFrontAndBack;
}

@vertex
fn main(@location(0) gridUv: vec2f, @builtin(instance_index) sheet: u32) -> VertexOut {
  let sheetIndex: f32 = f32(sheet);
  let x: f32 = mix(-RIBBON_HALF_WIDTH, RIBBON_HALF_WIDTH, gridUv.x);
  let z: f32 = mix(-RIBBON_HALF_DEPTH, RIBBON_HALF_DEPTH, gridUv.y);
  let worldPosition: vec3f = vec3f(x, ribbonHeight(x, z, sheetIndex), z);

  var vertexOut: VertexOut;
  vertexOut.clipPosition = scene.viewProjection * vec4f(worldPosition, 1.0);
  vertexOut.worldPosition = worldPosition;
  vertexOut.normal = ribbonNormal(x, z, sheetIndex);
  vertexOut.edgeFade = ribbonEdgeFade(gridUv) * (1.0 - sheetIndex * BACK_SHEET_DIMMING);
  return vertexOut;
}
