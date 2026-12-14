struct FragmentIn {
  @location(0) quadUv: vec2f,
  @location(1) brightness: f32,
};

const DOT_FALLOFF: f32 = 5.0;

@fragment
fn main(fragmentIn: FragmentIn) -> @location(0) vec4f {
  let distanceSquared: f32 = dot(fragmentIn.quadUv, fragmentIn.quadUv);
  let glow: f32 = fragmentIn.brightness * exp(-distanceSquared * DOT_FALLOFF);
  return vec4f(vec3f(glow), glow);
}
