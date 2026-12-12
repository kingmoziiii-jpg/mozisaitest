/**
 * Input Manager - Keyboard, Mouse, Gamepad, Touch
 * Remappable bindings, input buffering, coyote time support
 */

import { eventBus, emit, on } from './eventBus.js';
import { RNG } from './rng.js';

// Action names (game actions, not raw inputs)
export type ActionName =
  | 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight'
  | 'dash' | 'interact' | 'loomSight'
  | 'ability1' | 'ability2' | 'ability3' | 'ability4'
  | 'menu' | 'journal' | 'map' | 'inventory'
  | 'quickSave' | 'quickLoad'
  | 'debug1' | 'debug2' | 'debug3' | 'debug4';

export type InputDevice = 'keyboard' | 'mouse' | 'gamepad' | 'touch';

// Raw input identifiers
export type KeyBinding = {
  device: InputDevice;
  code: string;        // Keyboard: 'KeyW', Mouse: 'Mouse0', Gamepad: 'Gamepad0Button0', Touch: 'Touch0'
  modifier?: 'shift' | 'ctrl' | 'alt' | 'meta';
};

export type ActionBinding = {
  action: ActionName;
  bindings: KeyBinding[];
  // Gamepad-specific
  gamepadIndex?: number;
  // Touch-specific
  touchZone?: string;  // Zone identifier for virtual controls
};

// Input state
export interface InputState {
  // Digital (pressed/released)
  actions: Record<ActionName, boolean>;
  // Analog (for movement, -1 to 1)
  axes: {
    moveX: number;
    moveY: number;
    lookX: number;
    lookY: number;
  };
  // Timing
  pressedTime: Record<ActionName, number>;
  releasedTime: Record<ActionName, number>;
  // Buffering
  buffer: Array<{ action: ActionName; time: number }>;
  // Coyote time (for jump/dash)
  coyoteTimers: Record<string, number>;
}

// Default bindings (US keyboard layout)
const DEFAULT_BINDINGS: ActionBinding[] = [
  // Movement
  { action: 'moveUp', bindings: [{ device: 'keyboard', code: 'KeyW' }, { device: 'keyboard', code: 'ArrowUp' }] },
  { action: 'moveDown', bindings: [{ device: 'keyboard', code: 'KeyS' }, { device: 'keyboard', code: 'ArrowDown' }] },
  { action: 'moveLeft', bindings: [{ device: 'keyboard', code: 'KeyA' }, { device: 'keyboard', code: 'ArrowLeft' }] },
  { action: 'moveRight', bindings: [{ device: 'keyboard', code: 'KeyD' }, { device: 'keyboard', code: 'ArrowRight' }] },

  // Actions
  { action: 'dash', bindings: [{ device: 'keyboard', code: 'ShiftLeft' }, { device: 'keyboard', code: 'ShiftRight' }, { device: 'mouse', code: 'Mouse2' }] },
  { action: 'interact', bindings: [{ device: 'keyboard', code: 'KeyE' }, { device: 'mouse', code: 'Mouse0' }] },
  { action: 'loomSight', bindings: [{ device: 'keyboard', code: 'KeyQ' }, { device: 'mouse', code: 'Mouse1' }] },

  // Abilities
  { action: 'ability1', bindings: [{ device: 'keyboard', code: 'Digit1' }] },
  { action: 'ability2', bindings: [{ device: 'keyboard', code: 'Digit2' }] },
  { action: 'ability3', bindings: [{ device: 'keyboard', code: 'Digit3' }] },
  { action: 'ability4', bindings: [{ device: 'keyboard', code: 'Digit4' }] },

  // Menus
  { action: 'menu', bindings: [{ device: 'keyboard', code: 'Escape' }] },
  { action: 'journal', bindings: [{ device: 'keyboard', code: 'KeyJ' }] },
  { action: 'map', bindings: [{ device: 'keyboard', code: 'KeyM' }] },
  { action: 'inventory', bindings: [{ device: 'keyboard', code: 'KeyI' }] },

  // Debug
  { action: 'quickSave', bindings: [{ device: 'keyboard', code: 'F5' }] },
  { action: 'quickLoad', bindings: [{ device: 'keyboard', code: 'F9' }] },
  { action: 'debug1', bindings: [{ device: 'keyboard', code: 'F1' }] },
  { action: 'debug2', bindings: [{ device: 'keyboard', code: 'F2' }] },
  { action: 'debug3', bindings: [{ device: 'keyboard', code: 'F3' }] },
  { action: 'debug4', bindings: [{ device: 'keyboard', code: 'F4' }] },
];

// Gamepad button mapping (standard layout)
const GAMEPAD_BUTTONS: Record<string, ActionName> = {
  // Face buttons
  '0': 'interact',      // A / Cross
  '1': 'dash',          // B / Circle
  '2': 'loomSight',     // X / Square
  '3': 'ability1',      // Y / Triangle
  // Shoulders
  '4': 'ability2',      // LB / L1
  '5': 'ability3',      // RB / R1
  '6': 'ability4',      // LT / L2
  '7': 'menu',          // RT / R2
  // D-pad
  '12': 'moveUp',       // D-pad Up
  '13': 'moveDown',     // D-pad Down
  '14': 'moveLeft',     // D-pad Left
  '15': 'moveRight',    // D-pad Right
  // Sticks (pressed)
  '10': 'journal',      // L3
  '11': 'map',          // R3
  // Menu
  '9': 'menu',          // Start / Options
  '8': 'inventory',     // Select / Share
};

// Gamepad axis mapping
const GAMEPAD_AXES = {
  leftStickX: 0,
  leftStickY: 1,
  rightStickX: 2,
  rightStickY: 3,
};

const DEADZONE = 0.15;

export class InputManager {
  private bindings: Map<ActionName, ActionBinding> = new Map();
  private state: InputState;
  private gamepads: Map<number, Gamepad> = new Map();
  private gamepadPolling = false;
  private touchZones: Map<string, { x: number; y: number; radius: number; action: ActionName }> = new Map();
  private canvas: HTMLCanvasElement | null = null;
  private bufferTime = 150; // ms
  private coyoteTime = 100; // ms

  constructor() {
    this.state = this.createInitialState();
    DEFAULT_BINDINGS.forEach(b => this.bindings.set(b.action, b));
    this.setupKeyboard();
    this.setupMouse();
    this.setupGamepad();
    this.setupTouch();
    this.setupVisibility();
  }

  private createInitialState(): InputState {
    const actions: Record<ActionName, boolean> = {} as Record<ActionName, boolean>;
    const pressedTime: Record<ActionName, number> = {} as Record<ActionName, number>;
    const releasedTime: Record<ActionName, number> = {} as Record<ActionName, number>;

    DEFAULT_BINDINGS.forEach(b => {
      actions[b.action] = false;
      pressedTime[b.action] = 0;
      releasedTime[b.action] = 0;
    });

    return {
      actions,
      axes: { moveX: 0, moveY: 0, lookX: 0, lookY: 0 },
      pressedTime,
      releasedTime,
      buffer: [],
      coyoteTimers: {},
    };
  }

  // ===== Keyboard =====
  private setupKeyboard(): void {
    window.addEventListener('keydown', (e) => this.handleKey(e, true));
    window.addEventListener('keyup', (e) => this.handleKey(e, false));
  }

  private handleKey(e: KeyboardEvent, pressed: boolean): void {
    // Ignore if typing in input field
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

    const code = e.code;
    const modifier = e.shiftKey ? 'shift' : e.ctrlKey ? 'ctrl' : e.altKey ? 'alt' : e.metaKey ? 'meta' : undefined;

    for (const [action, binding] of this.bindings) {
      for (const kb of binding.bindings) {
        if (kb.device === 'keyboard' && kb.code === code && kb.modifier === modifier) {
          this.setAction(action, pressed, 'keyboard');
          if (pressed) {
            this.bufferAction(action);
          }
          return;
        }
      }
    }
  }

  // ===== Mouse =====
  private setupMouse(): void {
    window.addEventListener('mousedown', (e) => this.handleMouse(e, true));
    window.addEventListener('mouseup', (e) => this.handleMouse(e, false));
    window.addEventListener('mousemove', (e) => this.handleMouseMove(e));
    window.addEventListener('contextmenu', (e) => e.preventDefault()); // Prevent right-click menu
  }

  private handleMouse(e: MouseEvent, pressed: boolean): void {
    const code = `Mouse${e.button}`;
    for (const [action, binding] of this.bindings) {
      for (const kb of binding.bindings) {
        if (kb.device === 'mouse' && kb.code === code) {
          this.setAction(action, pressed, 'mouse');
          if (pressed) this.bufferAction(action);
          return;
        }
      }
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * 2 - 1;
    const y = (e.clientY - rect.top) / rect.height * 2 - 1;
    this.state.axes.lookX = x;
    this.state.axes.lookY = y;
  }

  // ===== Gamepad =====
  private setupGamepad(): void {
    window.addEventListener('gamepadconnected', (e) => {
      console.log('[Input] Gamepad connected:', e.gamepad.id, 'index:', e.gamepad.index);
      this.gamepads.set(e.gamepad.index, e.gamepad);
      if (!this.gamepadPolling) this.startGamepadPolling();
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      console.log('[Input] Gamepad disconnected:', e.gamepad.index);
      this.gamepads.delete(e.gamepad.index);
      if (this.gamepads.size === 0) this.stopGamepadPolling();
    });
  }

  private startGamepadPolling(): void {
    this.gamepadPolling = true;
    this.pollGamepads();
  }

  private stopGamepadPolling(): void {
    this.gamepadPolling = false;
  }

  private pollGamepads(): void {
    if (!this.gamepadPolling) return;

    navigator.getGamepads?.().forEach(gp => {
      if (gp) {
        this.gamepads.set(gp.index, gp);
        this.processGamepad(gp);
      }
    });

    requestAnimationFrame(() => this.pollGamepads());
  }

  private processGamepad(gp: Gamepad): void {
    // Buttons
    gp.buttons.forEach((btn, i) => {
      const action = GAMEPAD_BUTTONS[String(i)];
      if (action) {
        this.setAction(action, btn.pressed, 'gamepad');
        if (btn.pressed) this.bufferAction(action);
      }
    });

    // Axes (left stick for movement)
    const lx = gp.axes[GAMEPAD_AXES.leftStickX] ?? 0;
    const ly = gp.axes[GAMEPAD_AXES.leftStickY] ?? 0;
    if (Math.abs(lx) > DEADZONE || Math.abs(ly) > DEADZONE) {
      this.state.axes.moveX = lx;
      this.state.axes.moveY = ly;
    } else {
      this.state.axes.moveX = 0;
      this.state.axes.moveY = 0;
    }

    // Right stick for look (if used)
    const rx = gp.axes[GAMEPAD_AXES.rightStickX] ?? 0;
    const ry = gp.axes[GAMEPAD_AXES.rightStickY] ?? 0;
    if (Math.abs(rx) > DEADZONE || Math.abs(ry) > DEADZONE) {
      this.state.axes.lookX = rx;
      this.state.axes.lookY = ry;
    }
  }

  // ===== Touch =====
  private setupTouch(): void {
    if (!('ontouchstart' in window)) return;

    window.addEventListener('touchstart', (e) => this.handleTouch(e, true), { passive: false });
    window.addEventListener('touchend', (e) => this.handleTouch(e, false), { passive: false });
    window.addEventListener('touchmove', (e) => this.handleTouchMove(e), { passive: false });
    window.addEventListener('touchcancel', (e) => this.handleTouch(e, false), { passive: false });
  }

  private handleTouch(e: TouchEvent, pressed: boolean): void {
    e.preventDefault();
    for (const touch of e.changedTouches) {
      // Check virtual zones first
      for (const [zoneId, zone] of this.touchZones) {
        const dx = touch.clientX - zone.x;
        const dy = touch.clientY - zone.y;
        if (dx * dx + dy * dy <= zone.radius * zone.radius) {
          this.setAction(zone.action, pressed, 'touch');
          if (pressed) this.bufferAction(zone.action);
          return;
        }
      }
    }
  }

  private handleTouchMove(e: TouchEvent): void {
    e.preventDefault();
    // Virtual joystick handling would go here
    // For now, just track first touch for look
    if (e.touches.length > 0) {
      const touch = e.touches[0];
      if (this.canvas) {
        const rect = this.canvas.getBoundingClientRect();
        this.state.axes.lookX = (touch.clientX - rect.left) / rect.width * 2 - 1;
        this.state.axes.lookY = (touch.clientY - rect.top) / rect.height * 2 - 1;
      }
    }
  }

  /** Add a virtual touch zone (for mobile on-screen controls) */
  addTouchZone(id: string, x: number, y: number, radius: number, action: ActionName): void {
    this.touchZones.set(id, { x, y, radius, action });
  }

  /** Remove a virtual touch zone */
  removeTouchZone(id: string): void {
    this.touchZones.delete(id);
  }

  /** Set canvas reference for coordinate conversion */
  setCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
  }

  // ===== Visibility =====
  private setupVisibility(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        // Release all held keys on tab blur
        for (const action of Object.keys(this.state.actions) as ActionName[]) {
          if (this.state.actions[action]) {
            this.setAction(action, false, 'keyboard');
          }
        }
      }
    });

    window.addEventListener('blur', () => {
      // Same as visibility change
      for (const action of Object.keys(this.state.actions) as ActionName[]) {
        if (this.state.actions[action]) {
          this.setAction(action, false, 'keyboard');
        }
      }
    });
  }

  // ===== Core State Management =====
  private setAction(action: ActionName, pressed: boolean, device: InputDevice): void {
    const wasPressed = this.state.actions[action];
    const now = performance.now();

    if (pressed && !wasPressed) {
      this.state.actions[action] = true;
      this.state.pressedTime[action] = now;
      // Start coyote timer for movement actions
      if (this.isMovementAction(action)) {
        this.state.coyoteTimers[action] = now;
      }
    } else if (!pressed && wasPressed) {
      this.state.actions[action] = false;
      this.state.releasedTime[action] = now;
      // Keep coyote timer for grace period
      if (this.isMovementAction(action)) {
        // Don't clear immediately - let update() handle coyote expiration
      }
    }
  }

  private isMovementAction(action: ActionName): boolean {
    return ['moveUp', 'moveDown', 'moveLeft', 'moveRight', 'dash'].includes(action);
  }

  private bufferAction(action: ActionName): void {
    const now = performance.now();
    this.state.buffer.push({ action, time: now });
    // Clean old buffer entries
    this.state.buffer = this.state.buffer.filter(b => now - b.time <= this.bufferTime);
  }

  // ===== Public API =====
  update(dt: number): void {
    const now = performance.now();

    // Update coyote timers
    for (const [action, timer] of Object.entries(this.state.coyoteTimers)) {
      if (now - timer > this.coyoteTime) {
        delete this.state.coyoteTimers[action];
      }
    }

    // Clean buffer
    this.state.buffer = this.state.buffer.filter(b => now - b.time <= this.bufferTime);

    // Reset analog axes if no gamepad (keyboard movement handled separately)
    if (this.gamepads.size === 0) {
      this.updateKeyboardAxes();
    }
  }

  private updateKeyboardAxes(): void {
    let x = 0, y = 0;
    if (this.state.actions.moveRight) x += 1;
    if (this.state.actions.moveLeft) x -= 1;
    if (this.state.actions.moveDown) y += 1;
    if (this.state.actions.moveUp) y -= 1;

    // Normalize diagonal
    if (x !== 0 && y !== 0) {
      const len = Math.sqrt(x * x + y * y);
      x /= len;
      y /= len;
    }

    this.state.axes.moveX = x;
    this.state.axes.moveY = y;
  }

  /** Check if action is currently pressed */
  isPressed(action: ActionName): boolean {
    return this.state.actions[action] ?? false;
  }

  /** Check if action was just pressed this frame (with buffer) */
  wasJustPressed(action: ActionName, consume = true): boolean {
    const now = performance.now();
    const idx = this.state.buffer.findIndex(b => b.action === action && now - b.time <= this.bufferTime);
    if (idx !== -1) {
      if (consume) this.state.buffer.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** Check if action was just released */
  wasJustReleased(action: ActionName): boolean {
    // Simple implementation - would need frame tracking for precision
    return !this.state.actions[action] && this.state.releasedTime[action] > performance.now() - 100;
  }

  /** Get analog axis value (-1 to 1) */
  getAxis(axis: 'moveX' | 'moveY' | 'lookX' | 'lookY'): number {
    return this.state.axes[axis] ?? 0;
  }

  /** Get movement vector (normalized) */
  getMovementVector(): { x: number; y: number } {
    return { x: this.state.axes.moveX, y: this.state.axes.moveY };
  }

  /** Check if coyote time is active for action */
  hasCoyoteTime(action: ActionName): boolean {
    return this.state.coyoteTimers[action] !== undefined;
  }

  /** Consume coyote time */
  consumeCoyoteTime(action: ActionName): boolean {
    if (this.state.coyoteTimers[action] !== undefined) {
      delete this.state.coyoteTimers[action];
      return true;
    }
    return false;
  }

  // ===== Binding Management =====
  /** Get current binding for action */
  getBinding(action: ActionName): ActionBinding | undefined {
    return this.bindings.get(action);
  }

  /** Rebind action (replace all bindings) */
  rebind(action: ActionName, bindings: KeyBinding[]): void {
    const existing = this.bindings.get(action);
    if (existing) {
      existing.bindings = bindings;
      this.saveBindings();
    }
  }

  /** Add alternative binding for action */
  addBinding(action: ActionName, binding: KeyBinding): void {
    const existing = this.bindings.get(action);
    if (existing) {
      existing.bindings.push(binding);
      this.saveBindings();
    }
  }

  /** Remove specific binding */
  removeBinding(action: ActionName, binding: KeyBinding): void {
    const existing = this.bindings.get(action);
    if (existing) {
      existing.bindings = existing.bindings.filter(b =>
        !(b.device === binding.device && b.code === binding.code && b.modifier === binding.modifier)
      );
      this.saveBindings();
    }
  }

  /** Reset to defaults */
  resetBindings(): void {
    this.bindings.clear();
    DEFAULT_BINDINGS.forEach(b => this.bindings.set(b.action, { ...b, bindings: [...b.bindings] }));
    this.saveBindings();
  }

  /** Get all bindings (for settings UI) */
  getAllBindings(): ActionBinding[] {
    return Array.from(this.bindings.values());
  }

  private saveBindings(): void {
    try {
      const data = Array.from(this.bindings.entries()).map(([action, binding]) => ({
        action,
        bindings: binding.bindings,
        gamepadIndex: binding.gamepadIndex,
        touchZone: binding.touchZone,
      }));
      localStorage.setItem('apw_bindings', JSON.stringify(data));
    } catch (e) {
      console.warn('[Input] Failed to save bindings:', e);
    }
  }

  loadBindings(): void {
    try {
      const data = JSON.parse(localStorage.getItem('apw_bindings') || '[]');
      this.bindings.clear();
      for (const item of data) {
        this.bindings.set(item.action, {
          action: item.action,
          bindings: item.bindings,
          gamepadIndex: item.gamepadIndex,
          touchZone: item.touchZone,
        });
      }
    } catch (e) {
      console.warn('[Input] Failed to load bindings, using defaults:', e);
      this.resetBindings();
    }
  }
}

// Singleton instance
let inputManager: InputManager | null = null;

export function getInputManager(): InputManager {
  if (!inputManager) {
    inputManager = new InputManager();
  }
  return inputManager;
}

export function initInput(canvas: HTMLCanvasElement): InputManager {
  const mgr = getInputManager();
  mgr.setCanvas(canvas);
  mgr.loadBindings();
  return mgr;
}