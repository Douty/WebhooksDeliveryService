struct FragmentIn {
  @builtin(position) pixel: vec4f,
};

const MAX_BLUR_RADIUS = 64;

fn gaussianWeight(offset: f32, sigma: f32) -> f32 {
  return exp(-(offset * offset) / (2.0 * sigma * sigma));
}

@fragment
fn main(in: FragmentIn) -> @location(0) vec4f {
  let textureSize = vec2f(textureDimensions(layerTexture));
  let uv = in.pixel.xy / textureSize;
  let texelStep = layer.blurDirection / textureSize;
  let radius = min(i32(ceil(layer.blurSigma * 3.0)), MAX_BLUR_RADIUS);

  var weightedSum = vec4f(0.0);
  var totalWeight = 0.0;
  for (var texelOffset = -radius; texelOffset <= radius; texelOffset++) {
    let offset = f32(texelOffset);
    let weight = gaussianWeight(offset, layer.blurSigma);
    weightedSum += textureSampleLevel(layerTexture, layerSampler, uv + texelStep * offset, 0.0) * weight;
    totalWeight += weight;
  }
  return weightedSum / totalWeight * layer.strength;
}
