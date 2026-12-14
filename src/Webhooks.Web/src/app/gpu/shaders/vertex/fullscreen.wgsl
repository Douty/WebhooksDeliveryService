struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

fn fullscreenTriangleCorner(vertexIndex: u32) -> vec2f {
  var corners: array<vec2f, 3> = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(-1.0, 1.0), vec2f(3.0, 1.0));
  return corners[vertexIndex];
}

@vertex
fn main(@builtin(vertex_index) vertexIndex: u32) -> VertexOut {
  let corner: vec2f = fullscreenTriangleCorner(vertexIndex);
  return VertexOut(vec4f(corner, 0.0, 1.0), corner * 0.5 + 0.5);
}
