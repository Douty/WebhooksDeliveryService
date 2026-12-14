struct FragmentIn {
  @builtin(position) pixel: vec4f,
};

@fragment
fn main(in: FragmentIn) -> @location(0) vec4f {
  return textureLoad(layerTexture, vec2i(in.pixel.xy), 0) * layer.strength;
}
