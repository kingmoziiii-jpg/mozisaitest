/**
 * Camera System - Smooth follow, look-ahead, zoom, shake, transitions
 */

import { eventBus, emit, on } from './eventBus.js';
import { GameEvents } from './eventBus.js';

export interface CameraConfig {
  /** World bounds (camera won't show beyond these) */
  bounds?: { x: number; y: number; width: number; height: number };
  /** Follow target smoothing (0-1, lower = smoother) */
  followLerp: number;
  /** Look-ahead distance when moving */
  lookAhead: number;
  /** Look-ahead smoothing */
  lookAheadLerp: number;
  /** Default zoom level */
  zoom: number;
  /** Min/max zoom */
  zoomMin: number;
  zoomMax: number;
  /** Zoom smoothing */
  zoomLerp: number;
  /** Screen shake intensity multiplier */
  shakeIntensity: number;
  /** Deadzone - camera doesn't follow if target within this radius */
  deadzone: number;
}

const DEFAULT_CONFIG: CameraConfig = {
  followLerp: 0.1,
  lookAhead: 120,
  lookAheadLerp: 0.05,
  zoom: 1,
  zoomMin: 0.5,
  zoomMax: 3,
  zoomLerp: 0.1,
  shakeIntensity: 1,
  deadzone: 32,
};

export class Camera {
  private config: CameraConfig;
  private position: { x: number; y: number } = { x: 0, y: 0 };
  private targetPosition: { x: number; y: number } = { x: 0, y: 0 };
  private lookAheadOffset: { x: number; y: number } = { x: 0, y: 0 };
  private targetZoom = 1;
  private currentZoom = 1;
  private shakeOffset: { x: number; y: number } = { x: 0, y: 0 };
  private shakeIntensity = 0;
  private shakeDecay = 0;
  private shakeDuration = 0;
  private shakeElapsed = 0;
  private followTarget: { x: number; y: number; vx: number; vy: number } | null = null;
  private viewportWidth = 800;
  private viewportHeight = 600;
  private transitioning = false;
  private transitionStart: { x: number; y: number; zoom: number } | null = null;
  private transitionEnd: { x: number; y: number; zoom: number } | null = null;
  private transitionDuration = 0;
  private transitionElapsed = 0;
  private transitionEasing: (t: number) => number = (t) => t;

  constructor(config: Partial<CameraConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.currentZoom = this.config.zoom;
    this.targetZoom = this.config.zoom;
  }

  /** Set viewport size (canvas size) */
  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  /** Get viewport size */
  getViewport(): { width: number; height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  /** Set entity to follow */
  follow(target: { x: number; y: number; vx: number; vy: number } | null): void {
    this.followTarget = target;
    if (target) {
      this.targetPosition = { x: target.x, y: target.y };
      this.position = { ...this.targetPosition };
    }
  }

  // Public accessors for serialization
  get x(): number { return this.position.x; }
  get y(): number { return this.position.y; }
  get zoom(): number { return this.currentZoom; }
  get rotation(): number { return 0; } // Camera rotation not tracked, always 0

  /** Set camera position directly (no lerp) */
  setPosition(x: number, y: number): void {
    this.position = { x, y };
    this.targetPosition = { x, y };
    this.lookAheadOffset = { x: 0, y: 0 };
  }

  /** Get current camera position (world coordinates) */
  getPosition(): { x: number; y: number } {
    return { ...this.position };
  }

  /** Set zoom level */
  setZoom(zoom: number): void {
    this.targetZoom = Math.max(this.config.zoomMin, Math.min(this.config.zoomMax, zoom));
  }

  /** Get current zoom */
  getZoom(): number {
    return this.currentZoom;
  }

  /** Get target zoom */
  getTargetZoom(): number {
    return this.targetZoom;
  }

  /** Set rotation */
  set rotation(val: number) {
    // Camera rotation not currently supported, but accept for compatibility
  }

  /** Screen shake */
  shake(intensity: number, durationMs: number, decay = 0.95): void {
    this.shakeIntensity = intensity * this.config.shakeIntensity;
    this.shakeDuration = durationMs;
    this.shakeDecay = decay;
    this.shakeElapsed = 0;
  }

  /** Stop current shake */
  stopShake(): void {
    this.shakeIntensity = 0;
    this.shakeDuration = 0;
    this.shakeOffset = { x: 0, y: 0 };
  }

  /** Smooth transition to position/zoom */
  transitionTo(x: number, y: number, zoom: number, durationMs: number, easing?: (t: number) => number): void {
    this.transitioning = true;
    this.transitionStart = {
      x: this.position.x,
      y: this.position.y,
      zoom: this.currentZoom,
    };
    this.transitionEnd = { x, y, zoom };
    this.transitionDuration = durationMs;
    this.transitionElapsed = 0;
    this.transitionEasing = easing ?? ((t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2); // easeInOutQuad
    this.followTarget = null; // Stop following during transition
  }

  /** Check if transitioning */
  isTransitioning(): boolean {
    return this.transitioning;
  }

  /** Update camera (call each frame with delta time in seconds) */
  update(dt: number): void {
    const dtMs = dt * 1000;

    // Handle transition
    if (this.transitioning && this.transitionStart && this.transitionEnd) {
      this.transitionElapsed += dtMs;
      const t = Math.min(this.transitionElapsed / this.transitionDuration, 1);
      const eased = this.transitionEasing(t);

      this.position.x = this.transitionStart.x + (this.transitionEnd!.x - this.transitionStart.x) * eased;
      this.position.y = this.transitionStart.y + (this.transitionEnd!.y - this.transitionStart.y) * eased;
      this.currentZoom = this.transitionStart.zoom + (this.transitionEnd!.zoom - this.transitionStart.zoom) * eased;

      if (t >= 1) {
        this.transitioning = false;
        this.transitionStart = null;
        this.transitionEnd = null;
      }
      return; // Skip normal follow during transition
    }

    // Follow target
    if (this.followTarget) {
      const target = this.followTarget;

      // Calculate desired position with look-ahead
      const desiredX = target.x + target.vx * this.config.lookAhead;
      const desiredY = target.y + target.vy * this.config.lookAhead;

      // Deadzone check
      const dx = desiredX - this.targetPosition.x;
      const dy = desiredY - this.targetPosition.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > this.config.deadzone) {
        this.targetPosition.x = desiredX;
        this.targetPosition.y = desiredY;
      }

      // Smooth look-ahead offset
      this.lookAheadOffset.x += (dx - this.lookAheadOffset.x) * this.config.lookAheadLerp;
      this.lookAheadOffset.y += (dy - this.lookAheadOffset.y) * this.config.lookAheadLerp;
    }

    // Lerp position to target
    this.position.x += (this.targetPosition.x - this.position.x) * this.config.followLerp;
    this.position.y += (this.targetPosition.y - this.position.y) * this.config.followLerp;

    // Lerp zoom
    this.currentZoom += (this.targetZoom - this.currentZoom) * this.config.zoomLerp;

    // Update screen shake
    if (this.shakeIntensity > 0 && this.shakeDuration > 0) {
      this.shakeElapsed += dtMs;
      const progress = this.shakeElapsed / this.shakeDuration;
      const currentIntensity = this.shakeIntensity * Math.pow(this.shakeDecay, this.shakeElapsed / 16.666);

      // Perlin-like noise for shake (using simple sin combination)
      const t = this.shakeElapsed * 0.05;
      this.shakeOffset.x = (Math.sin(t * 13.7) + Math.sin(t * 21.3) * 0.5) * currentIntensity;
      this.shakeOffset.y = (Math.sin(t * 17.1) + Math.cos(t * 29.8) * 0.5) * currentIntensity;

      if (progress >= 1) {
        this.shakeIntensity = 0;
        this.shakeOffset = { x: 0, y: 0 };
      }
    }

    // Clamp to bounds
    if (this.config.bounds) {
      const halfW = (this.viewportWidth / this.currentZoom) / 2;
      const halfH = (this.viewportHeight / this.currentZoom) / 2;

      this.position.x = Math.max(this.config.bounds.x + halfW, Math.min(this.config.bounds.x + this.config.bounds.width - halfW, this.position.x));
      this.position.y = Math.max(this.config.bounds.y + halfH, Math.min(this.config.bounds.y + this.config.bounds.height - halfH, this.position.y));
    }
  }

  /** Get render transform (for PixiJS/Canvas) */
  getTransform(): { x: number; y: number; scale: number } {
    return {
      x: -this.position.x + this.shakeOffset.x + this.lookAheadOffset.x + this.viewportWidth / 2,
      y: -this.position.y + this.shakeOffset.y + this.lookAheadOffset.y + this.viewportHeight / 2,
      scale: this.currentZoom,
    };
  }

  /** Get view matrix (for shaders) */
  getViewMatrix(): Float32Array {
    const t = this.getTransform();
    // Column-major 3x3 matrix for 2D transform
    // [ scale, 0, x ]
    // [ 0, scale, y ]
    // [ 0, 0, 1 ]
    return new Float32Array([
      t.scale, 0, 0,
      0, t.scale, 0,
      t.x, t.y, 1,
    ]);
  }

  /** Convert screen coordinates to world */
  screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    const t = this.getTransform();
    return {
      x: (screenX - t.x) / t.scale,
      y: (screenY - t.y) / t.scale,
    };
  }

  /** Convert world coordinates to screen */
  worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    const t = this.getTransform();
    return {
      x: worldX * t.scale + t.x,
      y: worldY * t.scale + t.y,
    };
  }

  /** Check if world rect is visible on screen */
  isVisible(x: number, y: number, width: number, height: number): boolean {
    const t = this.getTransform();
    const screenX = x * t.scale + t.x;
    const screenY = y * t.scale + t.y;
    const screenW = width * t.scale;
    const screenH = height * t.scale;

    return screenX + screenW > 0 &&
           screenX < this.viewportWidth &&
           screenY + screenH > 0 &&
           screenY < this.viewportHeight;
  }

  /** Set world bounds */
  setBounds(bounds: { x: number; y: number; width: number; height: number } | undefined): void {
    this.config.bounds = bounds;
  }

  /** Get config (for serialization) */
  getConfig(): CameraConfig {
    return { ...this.config };
  }

  /** Serialize for save */
  serialize(): object {
    return {
      position: this.position,
      targetPosition: this.targetPosition,
      lookAheadOffset: this.lookAheadOffset,
      currentZoom: this.currentZoom,
      targetZoom: this.targetZoom,
      config: this.config,
    };
  }

  /** Deserialize from save */
  static deserialize(data: any): Camera {
    const cam = new Camera(data.config);
    cam.position = data.position;
    cam.targetPosition = data.targetPosition;
    cam.lookAheadOffset = data.lookAheadOffset;
    cam.currentZoom = data.currentZoom;
    cam.targetZoom = data.targetZoom;
    return cam;
  }
}