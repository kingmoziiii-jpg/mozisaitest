/**
 * Deterministic RNG - Mulberry32
 * Seedable, fast, serializable, good distribution
 * Used for all game randomness: world gen, combat, drops, particles, audio variation
 */

export class RNG {
  private _state: number;
  readonly seed: number;

  constructor(seed: number = Date.now()) {
    this.seed = seed;
    this._state = seed >>> 0;
  }

  /** Create a new RNG with a derived seed (for independent streams) */
  fork(label: string): RNG {
    // Combine current state with label hash for deterministic forking
    let hash = 0;
    for (let i = 0; i < label.length; i++) {
      hash = ((hash << 5) - hash + label.charCodeAt(i)) >>> 0;
    }
    return new RNG((this._state + hash) >>> 0);
  }

  /** Next random float [0, 1) */
  next(): number {
    this._state = (this._state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(this._state ^ (this._state >>> 15), 1 | this._state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Random integer [min, max] inclusive */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Random float [min, max) */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Random element from array */
  choice<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  /** Shuffle array in place (Fisher-Yates) */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /** Weighted choice: { weight, value }[] */
  weighted<T>(options: readonly { weight: number; value: T }[]): T {
    const total = options.reduce((sum, o) => sum + o.weight, 0);
    let r = this.next() * total;
    for (const o of options) {
      r -= o.weight;
      if (r <= 0) return o.value;
    }
    return options[options.length - 1].value;
  }

  /** Boolean with probability p */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Normal distribution (Box-Muller) */
  gaussian(mean: number = 0, stdDev: number = 1): number {
    const u1 = this.next();
    const u2 = this.next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdDev;
  }

  /** Serialize state for saving */
  serialize(): { state: number } {
    return { state: this._state };
  }

  /** Restore state from save */
  deserialize(data: { state: number }): void {
    this._state = data.state >>> 0;
  }

  /** Restore state from save */
  static fromSerialized(data: { state: number }): RNG {
    const rng = new RNG(0);
    (rng as any)._state = data.state >>> 0;
    return rng;
  }

  /** Get raw state (for debugging) */
  getState(): number {
    return this._state;
  }

  /** Set raw state */
  setState(state: number): void {
    this._state = state >>> 0;
  }
}

/** Global RNG instance (seeded at game start) */
export let globalRNG: RNG;

/** Initialize global RNG with seed */
export function initRNG(seed?: number): RNG {
  globalRNG = new RNG(seed ?? Date.now());
  return globalRNG;
}

/** Create a new RNG instance with a seed */
export function createRNG(seed?: number): RNG {
  return new RNG(seed ?? Date.now());
}

/** Create independent RNG streams for different systems */
export function createSystemRNGs(baseSeed: number): Record<string, RNG> {
  const base = new RNG(baseSeed);
  return {
    world: base.fork('world'),
    combat: base.fork('combat'),
    drops: base.fork('drops'),
    particles: base.fork('particles'),
    audio: base.fork('audio'),
    dialogue: base.fork('dialogue'),
    quest: base.fork('quest'),
    npc: base.fork('npc'),
  };
}