struct FragmentIn {
  @builtin(position) pixel: vec4f,
};

const MAX_BLUR_RADIUS: i32 = 64;

fn gaussianWeight(offset: f32, sigma: f32) -> f32 {
  return exp(-(offset * offset) / (2.0 * sigma * sigma));
}

@fragment
fn main(fragmentIn: FragmentIn) -> @location(0) vec4f {
  let layerSize: vec2f = vec2f(textureDimensions(layerTexture));
  let uv: vec2f = fragmentIn.pixel.xy / layerSize;
  let texelStep: vec2f = layer.blurDirection / layerSize;
  let radius: i32 = min(i32(ceil(layer.blurSigma * 3.0)), MAX_BLUR_RADIUS);

  var weightedSum: vec4f = vec4f(0.0);
  var totalWeight: f32 = 0.0;
  for (var texelOffset: i32 = -radius; texelOffset <= radius; texelOffset++) {
    let offset: f32 = f32(texelOffset);
    let weight: f32 = gaussianWeight(offset, layer.blurSigma);
    weightedSum += textureSampleLevel(layerTexture, layerSampler, uv + texelStep * offset, 0.0) * weight;
    totalWeight += weight;
  }
  return weightedSum / totalWeight * layer.strength;
}
