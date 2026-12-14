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

const SPARKLE_HALF_WIDTH = 3.2;
const SPARKLE_FADE_START = 2.4;
const SPARKLE_HALF_DEPTH = 0.7;
const DRIFT_SPEED = 0.006;
const DRIFT_SPEED_BASE = 0.4;
const BACK_SHEET_CHANCE_THRESHOLD = 0.6;
const HEIGHT_JITTER = 0.05;
const MIN_SIZE_PIXELS = 1.5;
const SIZE_RANGE_PIXELS = 3.0;
const REFERENCE_SCREEN_HEIGHT = 1080.0;
const TWINKLE_MIN_SPEED = 0.8;
const TWINKLE_SPEED_RANGE = 2.0;
const TWINKLE_PHASE_SPREAD = 40.0;
const MAX_BRIGHTNESS = 0.85;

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
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  return corners[vertexIndex];
}

fn sparkleWorldPosition(seeds: SparkleSeeds) -> vec3f {
  let drift = scene.time * DRIFT_SPEED * (DRIFT_SPEED_BASE + seeds.size);
  let x = fract(seeds.startX + drift) * (2.0 * SPARKLE_HALF_WIDTH) - SPARKLE_HALF_WIDTH;
  let z = mix(-SPARKLE_HALF_DEPTH, SPARKLE_HALF_DEPTH, seeds.depth);
  let sheetIndex = select(0.0, 1.0, seeds.sheet > BACK_SHEET_CHANCE_THRESHOLD);
  let y = ribbonHeight(x, z, sheetIndex) + (seeds.size - 0.5) * HEIGHT_JITTER;
  return vec3f(x, y, z);
}

fn twinkle(seeds: SparkleSeeds) -> f32 {
  let speed = TWINKLE_MIN_SPEED + seeds.startX * TWINKLE_SPEED_RANGE;
  let pulse = 0.5 + 0.5 * sin(scene.time * speed + seeds.depth * TWINKLE_PHASE_SPREAD);
  return pulse * pulse * pulse;
}

fn sparkleSizeInClipSpace(seeds: SparkleSeeds) -> vec2f {
  let sizeInPixels = (MIN_SIZE_PIXELS + SIZE_RANGE_PIXELS * seeds.size) * scene.resolution.y / REFERENCE_SCREEN_HEIGHT;
  return vec2f(sizeInPixels * 2.0) / scene.resolution;
}

@vertex
fn main(@builtin(vertex_index) vertexIndex: u32, @builtin(instance_index) sparkleIndex: u32) -> VertexOut {
  let seeds = sparkleSeeds(f32(sparkleIndex));
  let worldPosition = sparkleWorldPosition(seeds);
  let centerClip = scene.viewProjection * vec4f(worldPosition, 1.0);
  let corner = quadCorner(vertexIndex);
  let cornerOffset = corner * sparkleSizeInClipSpace(seeds) * centerClip.w;
  let sideFade = smoothstep(SPARKLE_HALF_WIDTH, SPARKLE_FADE_START, abs(worldPosition.x));

  var out: VertexOut;
  out.clipPosition = centerClip + vec4f(cornerOffset, 0.0, 0.0);
  out.quadUv = corner;
  out.brightness = twinkle(seeds) * MAX_BRIGHTNESS * sideFade * scene.fadeIn;
  return out;
}
