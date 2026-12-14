export interface RibbonMesh {
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer;
  indexCount: number;
}

export const RIBBON_VERTEX_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: 2 * Float32Array.BYTES_PER_ELEMENT,
  attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
};

export function createRibbonMesh(device: GPUDevice, columns: number, rows: number): RibbonMesh {
  const vertices = createGridVertices(columns, rows);
  const indices = createGridIndices(columns, rows);
  return {
    vertexBuffer: uploadBuffer(device, vertices, GPUBufferUsage.VERTEX),
    indexBuffer: uploadBuffer(device, indices, GPUBufferUsage.INDEX),
    indexCount: indices.length,
  };
}

function createGridVertices(columns: number, rows: number): Float32Array {
  const vertices = new Float32Array((columns + 1) * (rows + 1) * 2);
  let writeIndex = 0;
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      vertices[writeIndex++] = column / columns;
      vertices[writeIndex++] = row / rows;
    }
  }
  return vertices;
}

function createGridIndices(columns: number, rows: number): Uint32Array {
  const verticesPerRow = columns + 1;
  const indices = new Uint32Array(columns * rows * 6);
  let writeIndex = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const topLeft = row * verticesPerRow + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + verticesPerRow;
      const bottomRight = bottomLeft + 1;
      indices.set([topLeft, topRight, bottomLeft, bottomLeft, topRight, bottomRight], writeIndex);
      writeIndex += 6;
    }
  }
  return indices;
}

function uploadBuffer(
  device: GPUDevice,
  data: Float32Array | Uint32Array,
  usage: GPUBufferUsageFlags,
): GPUBuffer {
  const buffer = device.createBuffer({
    size: data.byteLength,
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, data);
  return buffer;
}
