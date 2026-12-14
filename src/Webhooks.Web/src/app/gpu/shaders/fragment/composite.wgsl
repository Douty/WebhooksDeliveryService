struct FragmentIn {
  @builtin(position) pixel: vec4f,
};

@fragment
fn main(fragmentIn: FragmentIn) -> @location(0) vec4f {
  return textureLoad(layerTexture, vec2i(fragmentIn.pixel.xy), 0) * layer.strength;
}
