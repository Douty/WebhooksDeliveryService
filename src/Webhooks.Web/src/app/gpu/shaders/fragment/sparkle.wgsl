struct FragmentIn {
  @location(0) quadUv: vec2f,
  @location(1) brightness: f32,
};

const DOT_FALLOFF = 5.0;

@fragment
fn main(in: FragmentIn) -> @location(0) vec4f {
  let distanceSquared = dot(in.quadUv, in.quadUv);
  let glow = in.brightness * exp(-distanceSquared * DOT_FALLOFF);
  return vec4f(vec3f(glow), glow);
}
