/**
 * Fixed-timestep game loop with interpolation
 * Target: 60 FPS (16.666ms per tick)
 */

import { eventBus, emit } from './eventBus.js';

const TICK_RATE = 60;
const TICK_MS = 1000 / TICK_RATE;
const MAX_ACCUMULATOR = TICK_MS * 5; // Cap spiral of death at 5 frames

export interface GameLoopCallbacks {
  update: (dt: number) => void;      // Fixed timestep update (dt = 1/60)
  render: (alpha: number) => void;   // Interpolated render (alpha 0-1)
  onError?: (error: Error) => void;
}

export class GameLoop {
  private running = false;
  private lastTime = 0;
  private accumulator = 0;
  private frameId = 0;
  private callbacks: GameLoopCallbacks;
  private tickCount = 0;
  private fps = 60;
  private fpsSamples: number[] = [];
  private readonly maxFpsSamples = 60;

  constructor(callbacks: GameLoopCallbacks) {
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.tickCount = 0;
    this.frameId = requestAnimationFrame(this.frame.bind(this));
    emit('game:start');
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.frameId);
    emit('game:pause');
  }

  pause(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
  }

  resume(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.frame.bind(this));
  }

  private frame(now: number): void {
    if (!this.running) return;

    const delta = Math.min(now - this.lastTime, 250); // Cap at 250ms (4 FPS minimum)
    this.lastTime = now;
    this.accumulator += delta;

    // Spiral of death protection
    if (this.accumulator > MAX_ACCUMULATOR) {
      this.accumulator = MAX_ACCUMULATOR;
    }

    // Fixed timestep updates
    while (this.accumulator >= TICK_MS) {
      try {
        this.callbacks.update(TICK_MS / 1000); // dt in seconds
      } catch (e) {
        this.callbacks.onError?.(e as Error);
        console.error('[GameLoop] Update error:', e);
      }
      this.accumulator -= TICK_MS;
      this.tickCount++;
    }

    // Interpolated render
    const alpha = this.accumulator / TICK_MS;
    try {
      this.callbacks.render(alpha);
    } catch (e) {
      this.callbacks.onError?.(e as Error);
      console.error('[GameLoop] Render error:', e);
    }

    // FPS calculation
    this.fpsSamples.push(1000 / delta);
    if (this.fpsSamples.length > this.maxFpsSamples) {
      this.fpsSamples.shift();
    }
    this.fps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;

    this.frameId = requestAnimationFrame(this.frame.bind(this));
  }

  /** Get current FPS (smoothed over last 60 frames) */
  getFPS(): number {
    return this.fps;
  }

  /** Get total tick count */
  getTickCount(): number {
    return this.tickCount;
  }

  /** Get current accumulator (for debugging) */
  getAccumulator(): number {
    return this.accumulator;
  }

  /** Manually step one tick (for testing/debug) */
  step(): void {
    this.callbacks.update(TICK_MS / 1000);
    this.tickCount++;
  }

  /** Set time scale (for slow motion, pause, etc.) - affects accumulation */
  setTimeScale(scale: number): void {
    // This would require modifying how delta is calculated
    // For now, implement via callbacks if needed
  }

  /** Check if running */
  isRunning(): boolean {
    return this.running;
  }
}

/** High-resolution timer utility */
export class Timer {
  private startTime = 0;
  private elapsed = 0;
  private running = false;

  start(): void {
    if (this.running) return;
    this.startTime = performance.now();
    this.running = true;
  }

  stop(): number {
    if (!this.running) return this.elapsed;
    this.elapsed += performance.now() - this.startTime;
    this.running = false;
    return this.elapsed;
  }

  reset(): void {
    this.elapsed = 0;
    this.startTime = performance.now();
  }

  getElapsed(): number {
    if (this.running) {
      return this.elapsed + (performance.now() - this.startTime);
    }
    return this.elapsed;
  }

  isRunning(): boolean {
    return this.running;
  }
}

/** Frame-based timer for animations, cooldowns, etc. */
export class FrameTimer {
  private duration: number;
  private elapsed = 0;
  private running = false;
  private loops = false;
  private onComplete: (() => void) | null = null;

  constructor(durationMs: number, loops = false) {
    this.duration = durationMs;
    this.loops = loops;
  }

  start(onComplete?: () => void): void {
    this.elapsed = 0;
    this.running = true;
    this.onComplete = onComplete ?? null;
  }

  stop(): void {
    this.running = false;
  }

  update(dt: number): boolean {
    if (!this.running) return false;

    this.elapsed += dt * 1000; // dt in seconds, convert to ms

    if (this.elapsed >= this.duration) {
      if (this.loops) {
        this.elapsed %= this.duration;
        this.onComplete?.();
        return true; // Loop completed
      } else {
        this.running = false;
        this.onComplete?.();
        return true; // Completed
      }
    }
    return false;
  }

  getProgress(): number {
    return Math.min(this.elapsed / this.duration, 1);
  }

  getRemaining(): number {
    return Math.max(this.duration - this.elapsed, 0);
  }

  setDuration(ms: number): void {
    this.duration = ms;
  }

  isRunning(): boolean {
    return this.running;
  }
}

