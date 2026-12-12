/**
 * Event Bus - Central communication system for decoupled game systems
 * Typed events with priority, one-time listeners, and debug logging
 */

type EventCallback<T = unknown> = (data: T) => void;
export type EventUnsubscribe = () => void;

interface Listener<T> {
  callback: EventCallback<T>;
  priority: number;
  once: boolean;
  id: number;
}

export class EventBus {
  private listeners: Map<string, Listener<unknown>[]> = new Map();
  private listenerId = 0;
  private debug = false;
  private eventLog: { event: string; data: unknown; timestamp: number }[] = [];
  private maxLogSize = 1000;

  /** Enable/disable debug logging */
  setDebug(enabled: boolean): void {
    this.debug = enabled;
  }

  /** Subscribe to an event */
  on<T>(event: string, callback: EventCallback<T>, priority = 0): EventUnsubscribe {
    const id = this.listenerId++;
    const listener: Listener<T> = { callback, priority, once: false, id };

    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }

    const arr = this.listeners.get(event)!;
    arr.push(listener as Listener<unknown>);
    // Sort by priority (higher first)
    arr.sort((a, b) => b.priority - a.priority);

    if (this.debug) {
      console.log(`[EventBus] Subscribed: ${event} (id: ${id}, priority: ${priority})`);
    }

    return () => this.off(event, id);
  }

  /** Subscribe once */
  once<T>(event: string, callback: EventCallback<T>, priority = 0): EventUnsubscribe {
    const id = this.listenerId++;
    const listener: Listener<T> = { callback, priority, once: true, id };

    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }

    const arr = this.listeners.get(event)!;
    arr.push(listener as Listener<unknown>);
    arr.sort((a, b) => b.priority - a.priority);

    return () => this.off(event, id);
  }

  /** Unsubscribe by event and listener ID */
  off(event: string, id: number): boolean {
    const arr = this.listeners.get(event);
    if (!arr) return false;

    const idx = arr.findIndex(l => l.id === id);
    if (idx === -1) return false;

    arr.splice(idx, 1);
    if (arr.length === 0) {
      this.listeners.delete(event);
    }

    if (this.debug) {
      console.log(`[EventBus] Unsubscribed: ${event} (id: ${id})`);
    }
    return true;
  }

  /** Emit an event to all listeners */
  emit<T>(event: string, data: T): void {
    const arr = this.listeners.get(event);
    if (!arr || arr.length === 0) {
      if (this.debug) {
        console.log(`[EventBus] Emitted (no listeners): ${event}`, data);
      }
      return;
    }

    if (this.debug) {
      console.log(`[EventBus] Emitted: ${event}`, data);
      this.eventLog.push({ event, data, timestamp: performance.now() });
      if (this.eventLog.length > this.maxLogSize) {
        this.eventLog.shift();
      }
    }

    // Copy array in case listeners modify it during iteration
    const listeners = [...arr];

    for (const listener of listeners) {
      try {
        const callback = listener.callback as EventCallback<T>;
        const result = callback(data);
        if (result instanceof Promise) {
          result.catch(e => console.error(`[EventBus] Async error in listener for ${event}:`, e));
        }
      } catch (e) {
        console.error(`[EventBus] Error in listener for ${event}:`, e);
      }

      if (listener.once) {
        this.off(event, listener.id);
      }
    }
  }

  /** Emit and wait for all async listeners */
  async emitAsync<T>(event: string, data: T): Promise<void> {
    const arr = this.listeners.get(event);
    if (!arr || arr.length === 0) return;

    const listeners = [...arr];
    await Promise.all(listeners.map(l => {
      try {
        const result = (l.callback as EventCallback<T>)(data);
        if (result instanceof Promise) {
          return result;
        }
        return Promise.resolve();
      } catch (e) {
        console.error(`[EventBus] Async error in listener for ${event}:`, e);
        return Promise.resolve();
      }
    }));

    // Remove once listeners
    for (const listener of listeners) {
      if (listener.once) {
        this.off(event, listener.id);
      }
    }
  }

  /** Check if event has listeners */
  hasListeners(event: string): boolean {
    const arr = this.listeners.get(event);
    return arr !== undefined && arr.length > 0;
  }

  /** Get listener count for event */
  listenerCount(event: string): number {
    return this.listeners.get(event)?.length ?? 0;
  }

  /** Clear all listeners for event */
  clear(event: string): void {
    this.listeners.delete(event);
  }

  /** Clear all listeners */
  clearAll(): void {
    this.listeners.clear();
  }

  /** Get recent event log (for debugging) */
  getLog(): readonly { event: string; data: unknown; timestamp: number }[] {
    return this.eventLog;
  }
}

// Global event bus instance
export const eventBus = new EventBus();

// Core game events (type-safe usage)
export const GameEvents = {
  // Game state
  'game:init': undefined,
  'game:start': undefined,
  'game:pause': undefined,
  'game:resume': undefined,
  'game:save': { slot: 0, type: 'manual' as const },
  'game:load': { slot: 0 },
  'game:quit': undefined,

  // Scene/region
  'scene:change': { from: '', to: '' },
  'scene:loaded': { scene: '' },
  'region:enter': { regionId: '' },
  'region:exit': { regionId: '' },

  // Player
  'player:move': { x: 0, y: 0 },
  'player:dash': { direction: { x: 0, y: 0 } },
  'player:interact': { targetId: '' },
  'player:ability': { abilityId: '' },
  'player:damage': { amount: 0, source: '' },
  'player:heal': { amount: 0 },
  'player:death': undefined,
  'player:levelup': { level: 0 },

  // Signature mechanic
  'loom:sight': { active: false },
  'loom:unravel': { threadId: '', cost: 0 },
  'loom:reweave': { threadId: '', cost: 0 },
  'loom:threadChanged': { threadId: '', type: 'unravel' as const | 'reweave' },
  'loom:balanceChanged': { unravel: 0, reweave: 0 },

  // Resources
  'resource:gain': { type: '', amount: 0, source: '' },
  'resource:spend': { type: '', amount: 0 },

  // NPCs
  'npc:interact': { npcId: '' },
  'npc:dialogueStart': { npcId: '', dialogueId: '' },
  'npc:dialogueEnd': { npcId: '' },
  'npc:relationshipChange': { npcId: '', delta: 0 },
  'npc:scheduleChange': { npcId: '', activity: '' },

  // Quests
  'quest:start': { questId: '' },
  'quest:update': { questId: '', objectiveId: '', progress: 0 },
  'quest:complete': { questId: '' },
  'quest:fail': { questId: '' },

  // World
  'world:timeChange': { hour: 0, minute: 0, phase: '' },
  'world:weatherChange': { weather: '', intensity: 0 },
  'world:seasonChange': { season: '' },

  // UI
  'ui:menuOpen': { menu: '' },
  'ui:menuClose': { menu: '' },
  'ui:notification': { message: '', type: 'info' as const, duration: 3000 },
  'ui:dialogueChoice': { choiceId: '', dialogueId: '' },

  // Audio
  'audio:playSfx': { id: '', volume: 1, pitch: 1 },
  'audio:musicTransition': { targetState: '' },
  'audio:ambienceChange': { ambience: '' },

  // Settings
  'settings:changed': { key: '', value: 'unknown' as unknown as string },
  'accessibility:changed': { feature: '', enabled: false as boolean },

  // Debug
  'debug:teleport': { x: 0, y: 0, region: '' },
  'debug:flag': { flag: '', value: false as boolean },
  'debug:grantAbility': { abilityId: '' },
  'debug:grantResource': { type: '', amount: 0 },

} as const;

// Type-safe emit helpers - use type inference from GameEvents
export function emit(event: string, data: unknown): void {
  eventBus.emit(event, data);
}

export function on<T>(event: string, callback: (data: T) => void, priority?: number): EventUnsubscribe {
  return eventBus.on(event, callback, priority);
}

export function once<T>(event: string, callback: (data: T) => void, priority?: number): EventUnsubscribe {
  return eventBus.once(event, callback, priority);
}

export function off(event: string, listenerId: number): boolean {
  // This is a helper - the actual unsubscribe is done via the function returned by on/once
  // But we expose this for direct use if needed
  return eventBus.off(event, listenerId);
}