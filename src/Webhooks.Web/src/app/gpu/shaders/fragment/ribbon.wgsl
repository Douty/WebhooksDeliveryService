struct FragmentIn {
  @location(0) worldPosition: vec3f,
  @location(1) normal: vec3f,
  @location(2) edgeFade: f32,
};

const LIGHT_DIRECTION = vec3f(-0.2, 0.55, -0.8);
const RIM_SHARPNESS = 7.0;
const RIM_BRIGHTNESS = 0.9;
const BASE_BRIGHTNESS = 0.025;
const GLINT_SHININESS = 60.0;
const GLINT_BRIGHTNESS = 1.8;
const SHEEN_SPEED = 0.06;
const SHEEN_TRAVEL_DISTANCE = 9.0;
const SHEEN_TIGHTNESS = 1.5;
const SHEEN_BRIGHTNESS = 1.2;
const THEME_TINT_AMOUNT = 0.2;

fn normalFacingCamera(normal: vec3f, toCamera: vec3f) -> vec3f {
  let unitNormal = normalize(normal);
  return select(unitNormal, -unitNormal, dot(unitNormal, toCamera) < 0.0);
}

fn rimLight(grazing: f32) -> f32 {
  return pow(grazing, RIM_SHARPNESS) * RIM_BRIGHTNESS + BASE_BRIGHTNESS;
}

fn specularGlint(normal: vec3f, toCamera: vec3f) -> f32 {
  let halfway = normalize(normalize(LIGHT_DIRECTION) + toCamera);
  return pow(max(dot(normal, halfway), 0.0), GLINT_SHININESS) * GLINT_BRIGHTNESS;
}

fn movingSheen(worldX: f32, grazing: f32) -> f32 {
  let sheenX = fract(scene.time * SHEEN_SPEED) * SHEEN_TRAVEL_DISTANCE - SHEEN_TRAVEL_DISTANCE * 0.5;
  let distanceToSheen = worldX - sheenX;
  return exp(-distanceToSheen * distanceToSheen * SHEEN_TIGHTNESS) * grazing * grazing * SHEEN_BRIGHTNESS;
}

@fragment
fn main(in: FragmentIn) -> @location(0) vec4f {
  let toCamera = normalize(scene.cameraPosition.xyz - in.worldPosition);
  let normal = normalFacingCamera(in.normal, toCamera);
  let grazing = 1.0 - dot(normal, toCamera);

  let lighting = rimLight(grazing) + specularGlint(normal, toCamera) + movingSheen(in.worldPosition.x, grazing);
  let brightness = lighting * in.edgeFade * scene.fadeIn;
  let ribbonColor = mix(vec3f(1.0), scene.themeColor.rgb, THEME_TINT_AMOUNT);
  return vec4f(ribbonColor * brightness, brightness);
}
