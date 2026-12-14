export type Vec3 = [number, number, number];
export type Mat4 = number[];

export function perspective(
  fieldOfViewY: number,
  aspectRatio: number,
  nearPlane: number,
  farPlane: number,
): Mat4 {
  const focalLength = 1 / Math.tan(fieldOfViewY / 2);
  const depthRange = nearPlane - farPlane;
  // prettier-ignore
  return [
    focalLength / aspectRatio, 0, 0, 0,
    0, focalLength, 0, 0,
    0, 0, farPlane / depthRange, -1,
    0, 0, (nearPlane * farPlane) / depthRange, 0,
  ];
}

export function lookAt(eye: Vec3, target: Vec3, worldUp: Vec3): Mat4 {
  const cameraBack = normalize(subtract(eye, target));
  const cameraRight = normalize(cross(worldUp, cameraBack));
  const cameraUp = cross(cameraBack, cameraRight);
  // prettier-ignore
  return [
    cameraRight[0], cameraUp[0], cameraBack[0], 0,
    cameraRight[1], cameraUp[1], cameraBack[1], 0,
    cameraRight[2], cameraUp[2], cameraBack[2], 0,
    -dot(cameraRight, eye), -dot(cameraUp, eye), -dot(cameraBack, eye), 1,
  ];
}

export function multiply(left: Mat4, right: Mat4): Mat4 {
  const result = new Array<number>(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += left[i * 4 + row] * right[column * 4 + i];
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

export function smoothstep(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}
