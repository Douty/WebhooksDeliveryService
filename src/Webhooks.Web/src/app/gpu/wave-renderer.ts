import { lookAt, multiply, perspective, smoothstep, Vec3 } from './matrix';
import { BOOSTED_SPARKLE_SPEED } from './wave-config';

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
const BOOST_EASE_SPEED = 1.2;
const FLARE_RISE_SECONDS = 0.25;
const FLARE_FADE_SECONDS = 2.5;
const SURGE_SECONDS = 1.5;
const SURGE_PEAK_SPEED = 3;

const SCENE_UNIFORM_FLOATS = 32;
export const SCENE_UNIFORM_BYTES = SCENE_UNIFORM_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export abstract class WaveRenderer {
  private readonly sceneUniforms = new Float32Array(SCENE_UNIFORM_FLOATS);
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private elapsedSeconds = 0;
  private sparkleSeconds = 0;
  private boost = 0;
  private boostTarget = 0;
  private flare = 0;
  private flareRising = false;
  private surgeProgress = 1;
  private fadeProgress = 0;
  private lastFrameTime = performance.now();
  private animationFrameId = 0;
  private hasRenderTargets = false;
  private destroyed = false;

  protected constructor(
    protected readonly canvas: HTMLCanvasElement,
    private readonly themeColor: Vec3,
  ) {}

  setBoosted(boosted: boolean): void {
    this.boostTarget = boosted ? 1 : 0;
  }

  celebrateOrder(): void {
    this.flareRising = true;
    this.surgeProgress =
      this.surgeProgress >= 1 ? 0 : Math.min(this.surgeProgress, 1 - this.surgeProgress);
  }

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
    this.surgeProgress = Math.min(1, this.surgeProgress + deltaSeconds / SURGE_SECONDS);
    const surgeSpeed = 1 + Math.sin(Math.PI * this.surgeProgress) * (SURGE_PEAK_SPEED - 1);
    this.elapsedSeconds += deltaSeconds * motionSpeed * surgeSpeed;
    this.boost = stepToward(this.boost, this.boostTarget, deltaSeconds * BOOST_EASE_SPEED);
    const sparkleSpeed = 1 + smoothstep(this.boost) * (BOOSTED_SPARKLE_SPEED - 1);
    this.sparkleSeconds += deltaSeconds * motionSpeed * sparkleSpeed;
    this.fadeProgress = Math.min(1, this.fadeProgress + deltaSeconds * FADE_IN_SPEED);
    this.advanceFlare(deltaSeconds);
  }

  private advanceFlare(deltaSeconds: number): void {
    if (this.flareRising) {
      this.flare = Math.min(1, this.flare + deltaSeconds / FLARE_RISE_SECONDS);
      this.flareRising = this.flare < 1;
    } else {
      this.flare = Math.max(0, this.flare - deltaSeconds / FLARE_FADE_SECONDS);
    }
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
      this.sparkleSeconds, smoothstep(this.boost), smoothstep(this.flare),
    ]);
    return this.sceneUniforms;
  }
}

function stepToward(value: number, target: number, maxStep: number): number {
  return value + Math.max(-maxStep, Math.min(maxStep, target - value));
}
