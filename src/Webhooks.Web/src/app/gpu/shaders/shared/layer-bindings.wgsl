struct LayerSettings {
  blurDirection: vec2f,
  blurSigma: f32,
  strength: f32,
};

@group(0) @binding(0) var layerTexture: texture_2d<f32>;
@group(0) @binding(1) var layerSampler: sampler;
@group(0) @binding(2) var<uniform> layer: LayerSettings;
