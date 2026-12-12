/**
 * Scene Manager - Handles game states: boot, menu, playing, paused, dialogue, map, journal, ending
 * Manages transitions, stacking, and lifecycle of scenes
 */

import { eventBus, emit, on } from './eventBus.js';
import { Renderer, getRenderer, RenderLayer } from '../render/renderer.js';
import { Camera } from './camera.js';

export enum SceneType {
  BOOT = 'boot',
  MAIN_MENU = 'mainMenu',
  NEW_GAME = 'newGame',
  LOAD_GAME = 'loadGame',
  SETTINGS = 'settings',
  PLAYING = 'playing',
  PAUSED = 'paused',
  DIALOGUE = 'dialogue',
  MAP = 'map',
  JOURNAL = 'journal',
  INVENTORY = 'inventory',
  ABILITIES = 'abilities',
  ENDING = 'ending',
  CREDITS = 'credits',
}

export interface Scene {
  type: SceneType;
  init?: (data?: any) => Promise<void> | void;
  enter?: (data?: any) => Promise<void> | void;
  update?: (dt: number) => void;
  render?: (dt: number) => void;
  exit?: () => Promise<void> | void;
  destroy?: () => void;
  // Scene stacking
  blocksLower?: boolean;      // Prevents lower scenes from updating
  rendersOverLower?: boolean; // Renders on top of lower scenes
  transparent?: boolean;      // Has transparent background
  // Input management
  inputUnsubscribers?: (() => void)[];
}

export interface SceneTransition {
  type: 'fade' | 'slide' | 'instant' | 'crossfade';
  duration: number;
  color?: number;
  easing?: (t: number) => number;
}

export class SceneManager {
  private scenes: Map<SceneType, Scene> = new Map();
  private stack: Scene[] = [];
  private transitioning = false;
  private transitionData: {
    from: Scene | null;
    to: Scene;
    transition: SceneTransition;
    progress: number;
    callback?: () => void;
  } | null = null;

  private renderer: Renderer | null = null;
  private camera: Camera | null = null;

  constructor() {
    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    on('scene:push', (data: { scene: SceneType; data?: any; transition?: SceneTransition }) => {
      this.push(data.scene, data.data, data.transition);
    });

    on('scene:pop', (data: { transition?: SceneTransition; count?: number }) => {
      this.pop(data.transition, data.count);
    });

    on('scene:replace', (data: { scene: SceneType; data?: any; transition?: SceneTransition }) => {
      this.replace(data.scene, data.data, data.transition);
    });

    on('scene:clear', (data: { transition?: SceneTransition }) => {
      this.clear(data.transition);
    });
  }

  /** Initialize with renderer and camera */
  init(renderer: Renderer, camera: Camera): void {
    this.renderer = renderer;
    this.camera = camera;
  }

  /** Register a scene */
  register(scene: Scene): void {
    this.scenes.set(scene.type, scene);
    console.log(`[SceneManager] Registered scene: ${scene.type}`);
  }

  /** Get registered scene */
  getScene(type: SceneType): Scene | undefined {
    return this.scenes.get(type);
  }

  /** Push scene onto stack */
  async push(type: SceneType, data?: any, transition?: SceneTransition): Promise<void> {
    const scene = this.scenes.get(type);
    if (!scene) {
      console.error(`[SceneManager] Scene not found: ${type}`);
      return;
    }

    // Handle blocking
    if (this.stack.length > 0) {
      const top = this.stack[this.stack.length - 1];
      if (top.blocksLower) {
        console.log(`[SceneManager] Top scene blocks, replacing instead`);
        await this.replace(type, data, transition);
        return;
      }
    }

    // Exit current top scene if it doesn't render over
    if (this.stack.length > 0) {
      const top = this.stack[this.stack.length - 1];
      if (!top.rendersOverLower) {
        await this.exitScene(top);
      }
    }

    // Enter new scene
    this.stack.push(scene);
    await this.enterScene(scene, data);

    emit('scene:changed', { stack: [...this.stack].map(s => s.type) });
  }

  /** Replace top scene */
  async replace(type: SceneType, data?: any, transition?: SceneTransition): Promise<void> {
    const scene = this.scenes.get(type);
    if (!scene) {
      console.error(`[SceneManager] Scene not found: ${type}`);
      return;
    }

    if (this.stack.length > 0) {
      await this.exitScene(this.stack[this.stack.length - 1]);
      this.stack.pop();
    }

    this.stack.push(scene);
    await this.enterScene(scene, data);

    emit('scene:changed', { stack: [...this.stack].map(s => s.type) });
  }

  /** Pop scene(s) from stack */
  async pop(transition?: SceneTransition, count = 1): Promise<void> {
    for (let i = 0; i < count && this.stack.length > 0; i++) {
      const scene = this.stack.pop()!;
      await this.exitScene(scene);
    }

    // Re-enter new top scene if it was blocked
    if (this.stack.length > 0) {
      const top = this.stack[this.stack.length - 1];
      if (top.enter) await top.enter();
    }

    emit('scene:changed', { stack: [...this.stack].map(s => s.type) });
  }

  /** Clear all scenes */
  async clear(transition?: SceneTransition): Promise<void> {
    while (this.stack.length > 0) {
      const scene = this.stack.pop()!;
      await this.exitScene(scene);
    }
    emit('scene:changed', { stack: [] });
  }

  /** Get current top scene */
  getCurrentScene(): Scene | null {
    return this.stack[this.stack.length - 1] || null;
  }

  /** Get scene stack */
  getStack(): Scene[] {
    return [...this.stack];
  }

  /** Check if scene is in stack */
  hasScene(type: SceneType): boolean {
    return this.stack.some(s => s.type === type);
  }

  /** Update current scene(s) */
  update(dt: number): void {
    if (this.transitioning) {
      this.updateTransition(dt);
      return;
    }

    // Find first non-blocking scene from top
    let updateFrom = this.stack.length - 1;
    while (updateFrom >= 0 && this.stack[updateFrom].blocksLower) {
      updateFrom--;
    }

    // Update all scenes from that point up
    for (let i = updateFrom; i < this.stack.length; i++) {
      const scene = this.stack[i];
      if (scene.update) scene.update(dt);
    }
  }

  /** Render current scene(s) */
  render(dt: number): void {
    if (!this.renderer) return;

    if (this.transitioning) {
      this.renderTransition(dt);
      return;
    }

    // Find first scene that doesn't render over lower
    let renderFrom = this.stack.length - 1;
    while (renderFrom >= 0 && this.stack[renderFrom].rendersOverLower) {
      renderFrom--;
    }

    // Render from bottom up
    for (let i = renderFrom; i < this.stack.length; i++) {
      const scene = this.stack[i];
      if (scene.render) scene.render(dt);
    }
  }

  private async enterScene(scene: Scene, data?: any): Promise<void> {
    if (scene.init) {
      await scene.init(data);
    }
    if (scene.enter) {
      await scene.enter(data);
    }
    emit('scene:enter', { scene: scene.type, data });
  }

  private async exitScene(scene: Scene): Promise<void> {
    if (scene.exit) {
      await scene.exit();
    }
    emit('scene:exit', { scene: scene.type });
  }

  private updateTransition(dt: number): void {
    if (!this.transitionData) return;

    this.transitionData.progress += dt / this.transitionData.transition.duration;

    if (this.transitionData.progress >= 1) {
      this.transitionData.progress = 1;
      this.transitioning = false;
      if (this.transitionData.callback) this.transitionData.callback();
      this.transitionData = null;
    }
  }

  private renderTransition(dt: number): void {
    // Transition rendering handled by transition scene
  }

  /** Start a custom transition */
  startTransition(from: Scene | null, to: Scene, transition: SceneTransition, callback?: () => void): void {
    this.transitioning = true;
    this.transitionData = { from, to, transition, progress: 0, callback };
  }

  /** Get transition progress (0-1) */
  getTransitionProgress(): number {
    return this.transitionData?.progress || 0;
  }

  /** Check if transitioning */
  isTransitioning(): boolean {
    return this.transitioning;
  }
}

// Singleton
let sceneManagerInstance: SceneManager | null = null;

export function createSceneManager(): SceneManager {
  if (sceneManagerInstance) return sceneManagerInstance;
  sceneManagerInstance = new SceneManager();
  return sceneManagerInstance;
}

export function getSceneManager(): SceneManager | null {
  return sceneManagerInstance;
}

/** Built-in transition presets */
export const Transitions = {
  instant: { type: 'instant' as const, duration: 0 },
  fade: (duration = 300, color = 0x000000) => ({ type: 'fade' as const, duration, color }),
  slide: (duration = 400) => ({ type: 'slide' as const, duration }),
  crossfade: (duration = 500) => ({ type: 'crossfade' as const, duration }),
};

/** Easing functions */
export const Easing = {
  linear: (t: number) => t,
  easeIn: (t: number) => t * t,
  easeOut: (t: number) => 1 - (1 - t) * (1 - t),
  easeInOut: (t: number) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  easeInCubic: (t: number) => t * t * t,
  easeOutCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
};