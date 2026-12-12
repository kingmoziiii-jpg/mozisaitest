/**
 * Render System - PixiJS v8 Application with Layer Management and Custom Shaders
 * Handles: Application setup, layer management, custom shaders, post-processing, resolution scaling
 */

import * as PIXI from 'pixi.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { Camera } from '../core/camera.js';

export interface RenderConfig {
  width: number;
  height: number;
  backgroundColor: number;
  resolution: number;
  autoDensity: boolean;
  antialias: boolean;
  preserveDrawingBuffer: boolean;
  powerPreference: 'high-performance' | 'low-power';
}

export const DEFAULT_RENDER_CONFIG: RenderConfig = {
  width: 1280,
  height: 720,
  backgroundColor: 0x0a0a12,
  resolution: window.devicePixelRatio || 1,
  autoDensity: true,
  antialias: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
};

export enum RenderLayer {
  /** Far background - sky, distant mountains */
  BACKGROUND_FAR = 0,
  /** Background - terrain, large structures */
  BACKGROUND = 10,
  /** Main game world - tiles, entities */
  WORLD = 20,
  /** Foreground world - overlays, particles */
  WORLD_FOREGROUND = 30,
  /** Unravel effect layer */
  UNRAVEL = 40,
  /** UI elements */
  UI = 50,
  /** Dialogue, menus */
  OVERLAY = 60,
  /** Debug overlays */
  DEBUG = 100,
}

/** Layer container with sorting and effects */
export class LayerContainer extends PIXI.Container {
  public readonly layer: RenderLayer;
  public sortable = true;

  constructor(layer: RenderLayer) {
    super();
    this.layer = layer;
    this.sortableChildren = true;
    this.zIndex = layer;
  }
}

/** Custom shader vertex code for unravel effect */
export const UNRAVEL_VERTEX = `
  attribute vec2 aVertexPosition;
  attribute vec2 aTextureCoord;
  uniform mat3 projectionMatrix;
  varying vec2 vTextureCoord;
  void main(void) {
    gl_Position = vec4((projectionMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
    vTextureCoord = aTextureCoord;
  }
`;

/** Custom shader fragment code for unravel effect */
export const UNRAVEL_FRAGMENT = `
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec2 uResolution;
  uniform vec4 uThreadColor;
  uniform float uRevealRadius;
  uniform vec2 uRevealCenter;

  float noise(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amplitude * noise(p);
      p *= 2.0;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec4 baseColor = texture2D(uSampler, vTextureCoord);

    vec2 uv = vTextureCoord * uResolution * 0.01;
    float threadPattern = fbm(uv + uTime * 0.1);
    threadPattern = smoothstep(0.4, 0.6, threadPattern);

    float dist = distance(vTextureCoord * uResolution, uRevealCenter);
    float reveal = smoothstep(uRevealRadius, uRevealRadius - 50.0, dist);

    float alpha = threadPattern * uIntensity * (1.0 - reveal);
    vec3 color = mix(baseColor.rgb, uThreadColor.rgb, alpha * uThreadColor.a);

    gl_FragColor = vec4(color, baseColor.a);
  }
`;

/** Post-processing vertex shader */
export const POSTPROCESS_VERTEX = `
  attribute vec2 aVertexPosition;
  attribute vec2 aTextureCoord;
  uniform mat3 projectionMatrix;
  varying vec2 vTextureCoord;
  void main(void) {
    gl_Position = vec4((projectionMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
    vTextureCoord = aTextureCoord;
  }
`;

/** Post-processing fragment shader */
export const POSTPROCESS_FRAGMENT = `
  varying vec2 vTextureCoord;
  uniform sampler2D uSampler;
  uniform float uExposure;
  uniform float uGamma;
  uniform float uSaturation;
  uniform vec3 uTint;
  uniform float uVignette;
  uniform float uTime;

  float grain(vec2 uv, float time) {
    return fract(sin(dot(uv * 100.0 + time, vec2(12.9898, 78.233))) * 43758.5453) * 2.0 - 1.0;
  }

  void main() {
    vec4 color = texture2D(uSampler, vTextureCoord);

    color.rgb *= uExposure;
    color.rgb *= uTint;

    float luminance = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    color.rgb = mix(vec3(luminance), color.rgb, uSaturation);

    color.rgb = pow(color.rgb, vec3(1.0 / uGamma));

    vec2 center = vTextureCoord - 0.5;
    float dist = length(center) * 2.0;
    float vignette = smoothstep(0.5, 1.0, dist) * uVignette;
    color.rgb *= 1.0 - vignette;

    color.rgb += grain(vTextureCoord, uTime) * 0.01;

    gl_FragColor = color;
  }
`;

/** Main Renderer class */
export class Renderer {
  public app!: PIXI.Application;
  public layers: Map<RenderLayer, LayerContainer> = new Map();
  public camera: Camera;
  public config: RenderConfig;

  private unravelFilter: PIXI.Filter | null = null;
  private postProcessFilter: PIXI.Filter | null = null;
  private renderTexture: PIXI.RenderTexture | null = null;
  private unravelIntensity = 0;
  private unravelTargetIntensity = 0;
  private revealCenter = { x: 0, y: 0 };
  private revealRadius = 0;
  private time = 0;

  constructor(config: Partial<RenderConfig> = {}) {
    this.config = { ...DEFAULT_RENDER_CONFIG, ...config };
    this.camera = new Camera();
    this.init();
  }

  private async init(): Promise<void> {
    // Create PIXI Application - in v8, options go directly to the constructor
    this.app = new PIXI.Application({
      width: this.config.width,
      height: this.config.height,
      backgroundColor: this.config.backgroundColor,
      resolution: this.config.resolution,
      autoDensity: this.config.autoDensity,
      antialias: this.config.antialias,
      preserveDrawingBuffer: this.config.preserveDrawingBuffer,
      powerPreference: this.config.powerPreference,
    });

    // Add canvas to DOM
    document.body.appendChild(this.app.canvas);
    this.app.canvas.style.position = 'fixed';
    this.app.canvas.style.top = '0';
    this.app.canvas.style.left = '0';
    this.app.canvas.style.width = '100vw';
    this.app.canvas.style.height = '100vh';
    this.app.canvas.style.display = 'block';

    // Create layers
    this.createLayers();

    // Create custom shaders
    this.createShaders();

    // Setup resize handling
    this.setupResize();

    // Start render loop
    this.app.ticker.add((delta) => this.update(delta));

    emit('render:ready', { renderer: this });
  }

  private createLayers(): void {
    const layerOrder = [
      RenderLayer.BACKGROUND_FAR,
      RenderLayer.BACKGROUND,
      RenderLayer.WORLD,
      RenderLayer.WORLD_FOREGROUND,
      RenderLayer.UNRAVEL,
      RenderLayer.UI,
      RenderLayer.OVERLAY,
      RenderLayer.DEBUG,
    ];

    for (const layer of layerOrder) {
      const container = new LayerContainer(layer);
      this.layers.set(layer, container);
      this.app.stage.addChild(container);
    }

    // Sort children by zIndex
    this.app.stage.sortableChildren = true;
  }

  private createShaders(): void {
    // Create unravel filter using Filter.from()
    this.unravelFilter = PIXI.Filter.from({
      fragment: UNRAVEL_FRAGMENT,
      resources: {
        uTime: { value: 0, type: 'f32' },
        uIntensity: { value: 0.5, type: 'f32' },
        uResolution: { value: [1280, 720] as unknown as Float32Array, type: 'vec2<f32>' },
        uThreadColor: { value: [0.2, 0.8, 1.0, 0.8] as unknown as Float32Array, type: 'vec4<f32>' },
        uRevealRadius: { value: 0, type: 'f32' },
        uRevealCenter: { value: [0, 0] as unknown as Float32Array, type: 'vec2<f32>' },
      },
    });

    // Create post-process filter
    this.postProcessFilter = PIXI.Filter.from({
      fragment: POSTPROCESS_FRAGMENT,
      resources: {
        uExposure: { value: 1.0, type: 'f32' },
        uGamma: { value: 2.2, type: 'f32' },
        uSaturation: { value: 1.0, type: 'f32' },
        uTint: { value: [1.0, 1.0, 1.0] as unknown as Float32Array, type: 'vec3<f32>' },
        uVignette: { value: 0.3, type: 'f32' },
        uTime: { value: 0, type: 'f32' },
      },
    });

    // Create render texture for post-processing
    this.renderTexture = PIXI.RenderTexture.create({
      width: this.config.width,
      height: this.config.height,
      resolution: this.config.resolution,
    });
  }

  private setupResize(): void {
    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;

      this.app.renderer.resize(width, height);
      this.camera.setViewport(width, height);

      // Update render texture
      if (this.renderTexture) {
        this.renderTexture.resize(width, height);
      }

      // Update shader resources
      if (this.unravelFilter) {
        this.unravelFilter.resources.uResolution.value = [width, height] as unknown as Float32Array;
      }

      emit('render:resize', { width, height });
    };

    window.addEventListener('resize', resize);
    resize(); // Initial
  }

  /** Get layer container by enum */
  getLayer(layer: RenderLayer): LayerContainer | undefined {
    return this.layers.get(layer);
  }

  /** Add child to specific layer */
  addToLayer(layer: RenderLayer, child: PIXI.Container, zIndex?: number): void {
    const container = this.layers.get(layer);
    if (container) {
      if (zIndex !== undefined) child.zIndex = zIndex;
      container.addChild(child);
    }
  }

  /** Remove child from layer */
  removeFromLayer(layer: RenderLayer, child: PIXI.Container): void {
    const container = this.layers.get(layer);
    if (container) {
      container.removeChild(child);
    }
  }

  /** Clear layer */
  clearLayer(layer: RenderLayer): void {
    const container = this.layers.get(layer);
    if (container) {
      container.removeChildren();
    }
  }

  /** Set unravel effect intensity (0-1) */
  setUnravelIntensity(intensity: number): void {
    this.unravelTargetIntensity = Math.max(0, Math.min(1, intensity));
  }

  /** Set unravel reveal center (screen coordinates) */
  setRevealCenter(x: number, y: number): void {
    this.revealCenter = { x, y };
  }

  /** Set unravel reveal radius */
  setRevealRadius(radius: number): void {
    this.revealRadius = radius;
  }

  /** Update post-process uniforms */
  setPostProcessUniforms(uniforms: Partial<{
    exposure: number;
    gamma: number;
    saturation: number;
    tint: [number, number, number];
    vignette: number;
  }>): void {
    if (!this.postProcessFilter) return;

    const resources = this.postProcessFilter.resources;
    if (uniforms.exposure !== undefined) resources.uExposure.value = uniforms.exposure;
    if (uniforms.gamma !== undefined) resources.uGamma.value = uniforms.gamma;
    if (uniforms.saturation !== undefined) resources.uSaturation.value = uniforms.saturation;
    if (uniforms.tint !== undefined) resources.uTint.value = uniforms.tint as unknown as Float32Array;
    if (uniforms.vignette !== undefined) resources.uVignette.value = uniforms.vignette;
  }

  /** Set region-specific color grading */
  setRegionMood(mood: 'peaceful' | 'tense' | 'mysterious' | 'corrupted' | 'hopeful'): void {
    const moods = {
      peaceful: { exposure: 1.0, gamma: 2.2, saturation: 1.1, tint: [1.0, 1.02, 1.05] as [number, number, number], vignette: 0.2 },
      tense: { exposure: 0.9, gamma: 2.4, saturation: 0.8, tint: [1.05, 0.95, 0.9] as [number, number, number], vignette: 0.4 },
      mysterious: { exposure: 0.95, gamma: 2.2, saturation: 0.9, tint: [0.95, 1.0, 1.1] as [number, number, number], vignette: 0.35 },
      corrupted: { exposure: 1.1, gamma: 2.0, saturation: 1.3, tint: [1.2, 0.8, 1.1] as [number, number, number], vignette: 0.5 },
      hopeful: { exposure: 1.05, gamma: 2.1, saturation: 1.15, tint: [1.0, 1.1, 0.95] as [number, number, number], vignette: 0.15 },
    };
    this.setPostProcessUniforms(moods[mood]);
  }

  private update(delta: number): void {
    const dt = delta * (this.app.ticker.minFPS / 1000);
    this.time += dt;

    // Smooth unravel intensity
    this.unravelIntensity += (this.unravelTargetIntensity - this.unravelIntensity) * 0.1;

    // Update unravel filter resources
    if (this.unravelFilter) {
      const resources = this.unravelFilter.resources;
      resources.uTime.value = this.time;
      resources.uIntensity.value = this.unravelIntensity;
      resources.uRevealCenter.value = [this.revealCenter.x, this.revealCenter.y] as unknown as Float32Array;
      resources.uRevealRadius.value = this.revealRadius;
    }

    // Update post-process time
    if (this.postProcessFilter) {
      this.postProcessFilter.resources.uTime.value = this.time;
    }

    // Apply camera transform to world layers
    this.applyCamera();

    // Update world layers with filters
    const worldLayers = [
      RenderLayer.WORLD,
      RenderLayer.WORLD_FOREGROUND,
      RenderLayer.UNRAVEL,
    ];

    for (const layer of worldLayers) {
      const container = this.layers.get(layer);
      if (container) {
        if (this.unravelIntensity > 0.01 && this.unravelFilter) {
          container.filters = [this.unravelFilter];
        } else {
          container.filters = null;
        }
      }
    }
  }

  private applyCamera(): void {
    const cam = this.camera;
    const transform = cam.getTransform();

    // Apply to world layers
    const worldLayers = [
      RenderLayer.BACKGROUND_FAR,
      RenderLayer.BACKGROUND,
      RenderLayer.WORLD,
      RenderLayer.WORLD_FOREGROUND,
    ];

    for (const layer of worldLayers) {
      const container = this.layers.get(layer);
      if (container) {
        container.transform.position.set(-transform.x, -transform.y);
        container.transform.scale.set(transform.scale, transform.scale);
        container.transform.rotation = transform.rotation;
      }
    }

    // Parallax for far background
    const farBg = this.layers.get(RenderLayer.BACKGROUND_FAR);
    if (farBg) {
      farBg.transform.position.set(-transform.x * 0.1, -transform.y * 0.1);
      farBg.transform.scale.set(transform.scale * 1.2, transform.scale * 1.2);
    }
  }

  /** Take screenshot as base64 */
  async screenshot(): Promise<string> {
    return new Promise((resolve) => {
      const canvas = this.app.canvas;
      const dataUrl = canvas.toDataURL('image/png');
      resolve(dataUrl);
    });
  }

  /** Destroy renderer */
  destroy(): void {
    this.app.destroy(true, { children: true, texture: true });
    this.layers.clear();
    this.unravelFilter?.destroy();
    this.postProcessFilter?.destroy();
    this.renderTexture?.destroy();
  }
}

// Singleton
let rendererInstance: Renderer | null = null;

export function createRenderer(config?: Partial<RenderConfig>): Renderer {
  if (rendererInstance) rendererInstance.destroy();
  rendererInstance = new Renderer(config);
  return rendererInstance;
}

export function getRenderer(): Renderer {
  return rendererInstance!;
}