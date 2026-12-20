struct VertexOut {
  @builtin(position) clipPosition: vec4f,
  @location(0) quadUv: vec2f,
  @location(1) brightness: f32,
};

struct SparkleSeeds {
  startX: f32,
  depth: f32,
  sheet: f32,
  size: f32,
};

const SPARKLE_HALF_WIDTH: f32 = 3.2;
const SPARKLE_FADE_START: f32 = 2.4;
const SPARKLE_HALF_DEPTH: f32 = 0.7;
const DRIFT_SPEED: f32 = 0.006;
const DRIFT_SPEED_BASE: f32 = 0.4;
const BACK_SHEET_CHANCE_THRESHOLD: f32 = 0.6;
const HEIGHT_JITTER: f32 = 0.05;
const MIN_SIZE_PIXELS: f32 = 1.5;
const SIZE_RANGE_PIXELS: f32 = 3.0;
const REFERENCE_SCREEN_HEIGHT: f32 = 1080.0;
const TWINKLE_MIN_SPEED: f32 = 0.8;
const TWINKLE_SPEED_RANGE: f32 = 2.0;
const TWINKLE_PHASE_SPREAD: f32 = 40.0;
const MAX_BRIGHTNESS: f32 = 0.85;

fn random(seed: f32) -> f32 {
  return fract(sin(seed * 127.1) * 43758.5453);
}

fn sparkleSeeds(sparkleIndex: f32) -> SparkleSeeds {
  return SparkleSeeds(
    random(sparkleIndex * 1.17 + 0.3),
    random(sparkleIndex * 2.31 + 3.1),
    random(sparkleIndex * 0.73 + 7.7),
    random(sparkleIndex * 5.1 + 1.3),
  );
}

fn quadCorner(vertexIndex: u32) -> vec2f {
  var corners: array<vec2f, 6> = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  return corners[vertexIndex];
}

fn sparkleWorldPosition(seeds: SparkleSeeds) -> vec3f {
  let drift: f32 = scene.sparkleTime * DRIFT_SPEED * (DRIFT_SPEED_BASE + seeds.size);
  let x: f32 = fract(seeds.startX + drift) * (2.0 * SPARKLE_HALF_WIDTH) - SPARKLE_HALF_WIDTH;
  let z: f32 = mix(-SPARKLE_HALF_DEPTH, SPARKLE_HALF_DEPTH, seeds.depth);
  let sheetIndex: f32 = select(0.0, 1.0, seeds.sheet > BACK_SHEET_CHANCE_THRESHOLD);
  let y: f32 = ribbonHeight(x, z, sheetIndex) + (seeds.size - 0.5) * HEIGHT_JITTER;
  return vec3f(x, y, z);
}

fn twinkle(seeds: SparkleSeeds) -> f32 {
  let speed: f32 = TWINKLE_MIN_SPEED + seeds.startX * TWINKLE_SPEED_RANGE;
  let pulse: f32 = 0.5 + 0.5 * sin(scene.sparkleTime * speed + seeds.depth * TWINKLE_PHASE_SPREAD);
  return pulse * pulse * pulse;
}

fn sparkleSizeInClipSpace(seeds: SparkleSeeds) -> vec2f {
  let sizeInPixels: f32 = (MIN_SIZE_PIXELS + SIZE_RANGE_PIXELS * seeds.size) * scene.resolution.y / REFERENCE_SCREEN_HEIGHT;
  return vec2f(sizeInPixels * 2.0) / scene.resolution;
}

@vertex
fn main(@builtin(vertex_index) vertexIndex: u32, @builtin(instance_index) sparkleIndex: u32) -> VertexOut {
  let seeds: SparkleSeeds = sparkleSeeds(f32(sparkleIndex));
  let worldPosition: vec3f = sparkleWorldPosition(seeds);
  let centerClip: vec4f = scene.viewProjection * vec4f(worldPosition, 1.0);
  let corner: vec2f = quadCorner(vertexIndex);
  let cornerOffset: vec2f = corner * sparkleSizeInClipSpace(seeds) * centerClip.w;
  let sideFade: f32 = smoothstep(SPARKLE_HALF_WIDTH, SPARKLE_FADE_START, abs(worldPosition.x));
  let boostFade: f32 = select(1.0, scene.boost, f32(sparkleIndex) >= BASE_SPARKLE_COUNT);

  var vertexOut: VertexOut;
  vertexOut.clipPosition = centerClip + vec4f(cornerOffset, 0.0, 0.0);
  vertexOut.quadUv = corner;
  vertexOut.brightness = twinkle(seeds) * MAX_BRIGHTNESS * sideFade * boostFade * scene.fadeIn;
  return vertexOut;
}
