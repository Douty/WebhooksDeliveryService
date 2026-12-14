import { lookAt, multiply, perspective, smoothstep, Vec3 } from './matrix';

const CAMERA_POSITION: Vec3 = [0, 0.34, 2.6];
const CAMERA_TARGET: Vec3 = [0, 0, 0];
const WORLD_UP: Vec3 = [0, 1, 0];
const FIELD_OF_VIEW_RADIANS = (45 * Math.PI) / 180;
const NEAR_PLANE = 0.1;
const FAR_PLANE = 20;

const MAX_PIXEL_RATIO = 2;
const MAX_FRAME_SECONDS = 0.05;
const FADE_IN_SPEED = 0.7;
const REDUCED_MOTION_SPEED = 0.25;

const SCENE_UNIFORM_FLOATS = 32;
export const SCENE_UNIFORM_BYTES = SCENE_UNIFORM_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export abstract class WaveRenderer {
  private readonly sceneUniforms = new Float32Array(SCENE_UNIFORM_FLOATS);
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private elapsedSeconds = 0;
  private fadeProgress = 0;
  private lastFrameTime = performance.now();
  private animationFrameId = 0;
  private hasRenderTargets = false;
  private destroyed = false;

  protected constructor(
    protected readonly canvas: HTMLCanvasElement,
    private readonly themeColor: Vec3,
  ) {}

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.animationFrameId);
    this.releaseGpuResources();
  }

  protected startAnimation(): void {
    this.animationFrameId = requestAnimationFrame(this.renderFrame);
  }

  protected abstract resizeRenderTargets(width: number, height: number): void;
  protected abstract drawFrame(sceneUniforms: Float32Array): void;
  protected abstract releaseGpuResources(): void;

  private readonly renderFrame = (now: number): void => {
    if (this.destroyed) return;
    this.advanceClock(now);
    this.resizeToDisplay();
    this.drawFrame(this.packSceneUniforms());
    this.animationFrameId = requestAnimationFrame(this.renderFrame);
  };

  private advanceClock(now: number): void {
    const deltaSeconds = Math.min(MAX_FRAME_SECONDS, (now - this.lastFrameTime) / 1000);
    const motionSpeed = this.reducedMotion.matches ? REDUCED_MOTION_SPEED : 1;
    this.lastFrameTime = now;
    this.elapsedSeconds += deltaSeconds * motionSpeed;
    this.fadeProgress = Math.min(1, this.fadeProgress + deltaSeconds * FADE_IN_SPEED);
  }

  private resizeToDisplay(): void {
    const pixelRatio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const width = Math.max(1, Math.floor(this.canvas.clientWidth * pixelRatio));
    const height = Math.max(1, Math.floor(this.canvas.clientHeight * pixelRatio));
    const sizeUnchanged = width === this.canvas.width && height === this.canvas.height;
    if (sizeUnchanged && this.hasRenderTargets) return;

    this.canvas.width = width;
    this.canvas.height = height;
    this.resizeRenderTargets(width, height);
    this.hasRenderTargets = true;
  }

  private packSceneUniforms(): Float32Array {
    const { width, height } = this.canvas;
    const projection = perspective(FIELD_OF_VIEW_RADIANS, width / height, NEAR_PLANE, FAR_PLANE);
    const view = lookAt(CAMERA_POSITION, CAMERA_TARGET, WORLD_UP);
    // prettier-ignore
    this.sceneUniforms.set([
      ...multiply(projection, view),
      ...CAMERA_POSITION, 1,
      ...this.themeColor, 1,
      width, height, this.elapsedSeconds, smoothstep(this.fadeProgress),
    ]);
    return this.sceneUniforms;
  }
}
