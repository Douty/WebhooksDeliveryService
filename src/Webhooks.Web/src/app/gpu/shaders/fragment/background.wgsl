struct FragmentIn {
  @builtin(position) pixel: vec4f,
  @location(0) uv: vec2f,
};

const BOTTOM_BRIGHTNESS: f32 = 0.22;
const MIDDLE_BRIGHTNESS: f32 = 0.95;
const TOP_BRIGHTNESS: f32 = 0.55;
const MIDDLE_HEIGHT: f32 = 0.72;
const GLOW_CENTER: vec2f = vec2f(0.3, 0.75);
const GLOW_BRIGHTNESS: f32 = 0.22;
const GLOW_FALLOFF: f32 = 2.5;
const VIGNETTE_STRENGTH: f32 = 0.8;
const FLARE_BRIGHTNESS: f32 = 0.4;

fn random(seed: vec2f) -> f32 {
  return fract(sin(dot(seed, vec2f(12.9898, 78.233))) * 43758.5453);
}

fn verticalGradient(baseColor: vec3f, height: f32) -> vec3f {
  let bottomToMiddle: vec3f = mix(baseColor * BOTTOM_BRIGHTNESS, baseColor * MIDDLE_BRIGHTNESS, smoothstep(0.0, MIDDLE_HEIGHT, height));
  return mix(bottomToMiddle, baseColor * TOP_BRIGHTNESS, smoothstep(MIDDLE_HEIGHT, 1.0, height));
}

fn cornerGlow(baseColor: vec3f, uv: vec2f) -> vec3f {
  let aspectScale: vec2f = vec2f(scene.resolution.x / scene.resolution.y, 1.0);
  let distanceToGlow: f32 = distance(uv * aspectScale, GLOW_CENTER * aspectScale);
  return baseColor * GLOW_BRIGHTNESS * exp(-distanceToGlow * distanceToGlow * GLOW_FALLOFF);
}

fn vignette(uv: vec2f) -> f32 {
  let fromCenter: vec2f = uv - 0.5;
  return 1.0 - dot(fromCenter, fromCenter) * VIGNETTE_STRENGTH;
}

fn ditherNoise(pixel: vec2f) -> f32 {
  return (random(pixel + fract(scene.time)) - 0.5) / 255.0;
}

@fragment
fn main(fragmentIn: FragmentIn) -> @location(0) vec4f {
  let baseColor: vec3f = scene.themeColor.rgb * scene.themeColor.a;
  let shadedColor: vec3f = (verticalGradient(baseColor, fragmentIn.uv.y) + cornerGlow(baseColor, fragmentIn.uv)) * vignette(fragmentIn.uv);
  let flaredColor: vec3f = shadedColor * (1.0 + scene.flare * FLARE_BRIGHTNESS);
  let finalColor: vec3f = flaredColor + ditherNoise(fragmentIn.pixel.xy);
  return vec4f(finalColor * scene.fadeIn, 1.0);
}
