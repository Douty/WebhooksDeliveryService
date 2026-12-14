import { RIBBON_COLUMNS, RIBBON_ROWS } from './wave-config';

export interface RibbonGrid {
  vertices: Float32Array;
  indices: Uint32Array;
}

export const RIBBON_VERTEX_STRIDE = 2 * Float32Array.BYTES_PER_ELEMENT;

export function createRibbonGrid(columns = RIBBON_COLUMNS, rows = RIBBON_ROWS): RibbonGrid {
  return {
    vertices: createGridVertices(columns, rows),
    indices: createGridIndices(columns, rows),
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
