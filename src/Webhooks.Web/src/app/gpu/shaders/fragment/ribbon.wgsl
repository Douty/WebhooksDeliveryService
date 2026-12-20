struct FragmentIn {
  @location(0) worldPosition: vec3f,
  @location(1) normal: vec3f,
  @location(2) edgeFade: f32,
};

const LIGHT_DIRECTION: vec3f = vec3f(-0.2, 0.55, -0.8);
const RIM_SHARPNESS: f32 = 7.0;
const RIM_BRIGHTNESS: f32 = 0.9;
const BASE_BRIGHTNESS: f32 = 0.025;
const GLINT_SHININESS: f32 = 60.0;
const GLINT_BRIGHTNESS: f32 = 1.8;
const SHEEN_SPEED: f32 = 0.06;
const SHEEN_TRAVEL_DISTANCE: f32 = 9.0;
const SHEEN_TIGHTNESS: f32 = 1.5;
const SHEEN_BRIGHTNESS: f32 = 1.2;
const THEME_TINT_AMOUNT: f32 = 0.2;
const FLARE_BRIGHTNESS: f32 = 1.5;

fn normalFacingCamera(normal: vec3f, toCamera: vec3f) -> vec3f {
  let unitNormal: vec3f = normalize(normal);
  return select(unitNormal, -unitNormal, dot(unitNormal, toCamera) < 0.0);
}

fn rimLight(grazing: f32) -> f32 {
  return pow(grazing, RIM_SHARPNESS) * RIM_BRIGHTNESS + BASE_BRIGHTNESS;
}

fn specularGlint(normal: vec3f, toCamera: vec3f) -> f32 {
  let halfway: vec3f = normalize(normalize(LIGHT_DIRECTION) + toCamera);
  return pow(max(dot(normal, halfway), 0.0), GLINT_SHININESS) * GLINT_BRIGHTNESS;
}

fn movingSheen(worldX: f32, grazing: f32) -> f32 {
  let sheenX: f32 = fract(scene.time * SHEEN_SPEED) * SHEEN_TRAVEL_DISTANCE - SHEEN_TRAVEL_DISTANCE * 0.5;
  let distanceToSheen: f32 = worldX - sheenX;
  return exp(-distanceToSheen * distanceToSheen * SHEEN_TIGHTNESS) * grazing * grazing * SHEEN_BRIGHTNESS;
}

@fragment
fn main(fragmentIn: FragmentIn) -> @location(0) vec4f {
  let toCamera: vec3f = normalize(scene.cameraPosition.xyz - fragmentIn.worldPosition);
  let normal: vec3f = normalFacingCamera(fragmentIn.normal, toCamera);
  let grazing: f32 = max(1.0 - dot(normal, toCamera), 0.0);

  let lighting: f32 = rimLight(grazing) + specularGlint(normal, toCamera) + movingSheen(fragmentIn.worldPosition.x, grazing);
  let flare: f32 = 1.0 + scene.flare * FLARE_BRIGHTNESS;
  let brightness: f32 = lighting * flare * fragmentIn.edgeFade * scene.fadeIn;
  let ribbonColor: vec3f = mix(vec3f(1.0), scene.themeColor.rgb, THEME_TINT_AMOUNT);
  return vec4f(ribbonColor * brightness, brightness);
}
