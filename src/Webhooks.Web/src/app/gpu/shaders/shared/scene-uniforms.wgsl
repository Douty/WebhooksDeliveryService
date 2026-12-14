struct SceneUniforms {
  viewProjection: mat4x4f,
  cameraPosition: vec4f,
  themeColor: vec4f,
  resolution: vec2f,
  time: f32,
  fadeIn: f32,
};

@group(0) @binding(0) var<uniform> scene: SceneUniforms;
