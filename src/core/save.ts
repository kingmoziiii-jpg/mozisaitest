/**
 * Save System - Versioned, checksummed, with migration and corruption recovery
 * 3 manual slots + autosave + backup, export/import as base64 string
 */

import { eventBus, emit, on } from './eventBus.js';

export const SAVE_VERSION = 1;
export const MAX_MANUAL_SLOTS = 3;
export const AUTOSAVE_SLOT = 'autosave';
export const BACKUP_SLOT = 'backup';

export interface SaveMetadata {
  version: number;
  timestamp: number;
  playtime: number;           // Total milliseconds
  region: string;             // Current region ID
  position: { x: number; y: number };
  checksum: string;           // Simple hash for corruption detection
  slotType: 'manual' | 'auto' | 'backup';
  gameVersion: string;        // Game version when saved
  achievements?: string[];    // Unlocked achievement IDs
}

export interface SaveData {
  metadata: SaveMetadata;
  // Game state (serialized by each system)
  player: any;
  world: any;
  quests: any;
  inventory: any;
  relationships: any;
  abilities: any;
  signatureMechanic: any;
  stats: any;
  flags: Record<string, boolean>;
  worldState: any;
  rng: any;                   // RNG state
  camera: any;
  settings: any;
  // Flags and variables
  variables: Record<string, number>;
  // Discovered content
  discovered: {
    regions: string[];
    secrets: string[];
    recipes: string[];
    songs: string[];
    lore: string[];
  };
}

const STORAGE_PREFIX = 'apw_save_';
const AUTOSAVE_INTERVAL = 5 * 60 * 1000; // 5 minutes

/** Simple hash for checksum */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash + char) & 0xffffffff;
  }
  return ('00000000' + (hash >>> 0).toString(16)).slice(-8);
}

export class SaveManager {
  private autosaveTimer: number | null = null;
  private playtimeStart = 0;
  private totalPlaytime = 0;
  private currentSlot: string | null = null;
  private dirty = false;

  constructor() {
    this.loadPlaytime();
  }

  /** Initialize autosave timer */
  initAutosave(): void {
    if (this.autosaveTimer) return;
    this.autosaveTimer = window.setInterval(() => {
      if (this.dirty) this.save(AUTOSAVE_SLOT, 'auto');
    }, AUTOSAVE_INTERVAL);
  }

  /** Stop autosave */
  stopAutosave(): void {
    if (this.autosaveTimer) {
      clearInterval(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  /** Mark state as dirty (needs saving) */
  markDirty(): void {
    this.dirty = true;
  }

  /** Get current playtime in milliseconds */
  getPlaytime(): number {
    return this.totalPlaytime + (this.playtimeStart ? Date.now() - this.playtimeStart : 0);
  }

  /** Start/resume playtime tracking */
  startPlaytime(): void {
    if (!this.playtimeStart) {
      this.playtimeStart = Date.now();
    }
  }

  /** Pause playtime tracking */
  pausePlaytime(): void {
    if (this.playtimeStart) {
      this.totalPlaytime += Date.now() - this.playtimeStart;
      this.playtimeStart = 0;
      this.savePlaytime();
    }
  }

  private loadPlaytime(): void {
    try {
      const stored = localStorage.getItem('apw_playtime');
      if (stored) this.totalPlaytime = parseInt(stored, 10);
    } catch (e) {
      this.totalPlaytime = 0;
    }
  }

  private savePlaytime(): void {
    try {
      localStorage.setItem('apw_playtime', String(this.totalPlaytime));
    } catch (e) {
      console.warn('[Save] Failed to save playtime:', e);
    }
  }

  /** Generate save metadata */
  private createMetadata(slotType: 'manual' | 'auto' | 'backup', region: string, position: { x: number; y: number }): SaveMetadata {
    return {
      version: SAVE_VERSION,
      timestamp: Date.now(),
      playtime: this.getPlaytime(),
      region,
      position,
      checksum: '', // Filled after serialization
      slotType,
      gameVersion: (typeof import.meta !== 'undefined' && (import.meta as any).env?.GAME_VERSION) || '1.0.0',
    };
  }

  /** Compute checksum for save data */
  private computeChecksum(data: Omit<SaveData, 'metadata'>): string {
    return hashString(JSON.stringify(data));
  }

  /** Save to slot */
  async save(slot: string | number, slotType: 'manual' | 'auto' | 'backup' = 'manual', gameState: Partial<SaveData> = {}): Promise<boolean> {
    const slotKey = typeof slot === 'number' ? `slot${slot}` : slot;

    // Ensure required fields
    const region = gameState.world?.currentRegion || 'lumina';
    const position = gameState.player?.position || { x: 0, y: 0 };

    const metadata = this.createMetadata(slotType, region, position);
    const data: Omit<SaveData, 'metadata'> = {
      player: gameState.player || {},
      world: gameState.world || {},
      quests: gameState.quests || {},
      inventory: gameState.inventory || {},
      relationships: gameState.relationships || {},
      abilities: gameState.abilities || {},
      signatureMechanic: gameState.signatureMechanic || {},
      stats: gameState.stats || { playtime: 0, timesDied: 0, loreEntriesFound: 0, npcsSaved: 0, endingsSeen: [], achievements: [] },
      worldState: gameState.worldState || { regionProgress: {}, threadsCollected: [] },
      flags: gameState.flags || {},
      rng: gameState.rng || {},
      camera: gameState.camera || {},
      settings: gameState.settings || {},
      variables: gameState.variables || {},
      discovered: gameState.discovered || { regions: [], secrets: [], recipes: [], songs: [], lore: [] },
    };

    metadata.checksum = this.computeChecksum(data);

    const fullSave: SaveData = { metadata, ...data };

    try {
      const json = JSON.stringify(fullSave);
      localStorage.setItem(STORAGE_PREFIX + slotKey, json);

      // Update slot index
      this.updateSlotIndex(slotKey, metadata);

      // Handle backup rotation for manual saves
      if (slotType === 'manual') {
        this.rotateBackup(slotKey, fullSave);
      }

      this.dirty = false;
      this.currentSlot = slotKey;

      emit('game:save', { slot: slotKey, type: slotType });
      console.log(`[Save] Saved to ${slotKey} (${slotType})`);
      return true;
    } catch (e) {
      console.error('[Save] Save failed:', e);
      emit('ui:notification', { message: 'Save failed!', type: 'error' });
      return false;
    }
  }

  /** Load from slot */
  load(slot: string | number): SaveData | null {
    const slotKey = typeof slot === 'number' ? `slot${slot}` : slot;

    try {
      const json = localStorage.getItem(STORAGE_PREFIX + slotKey);
      if (!json) {
        console.log(`[Save] No save found for ${slotKey}`);
        return null;
      }

      const save: SaveData = JSON.parse(json);

      // Verify checksum
      const { metadata, ...data } = save;
      const computedChecksum = this.computeChecksum(data);
      if (computedChecksum !== metadata.checksum) {
        console.warn(`[Save] Checksum mismatch for ${slotKey}, attempting recovery...`);
        return this.attemptRecovery(slotKey, save);
      }

      // Check version and migrate if needed
      if (metadata.version !== SAVE_VERSION) {
        console.log(`[Save] Migrating save from v${metadata.version} to v${SAVE_VERSION}`);
        return this.migrate(save);
      }

      console.log(`[Save] Loaded ${slotKey} (v${metadata.version}, ${this.formatPlaytime(metadata.playtime)})`);
      emit('game:load', { slot: slotKey });
      return save;
    } catch (e) {
      console.error('[Save] Load failed:', e);
      return this.attemptRecovery(slotKey, null);
    }
  }

  /** Attempt to recover corrupted save */
  private attemptRecovery(slotKey: string, save: SaveData | null): SaveData | null {
    // Try backup
    const backupKey = `${slotKey}_backup`;
    const backupJson = localStorage.getItem(STORAGE_PREFIX + backupKey);
    if (backupJson) {
      try {
        const backup: SaveData = JSON.parse(backupJson);
        const { metadata, ...data } = backup;
        if (this.computeChecksum(data) === metadata.checksum) {
          console.log(`[Save] Recovered ${slotKey} from backup`);
          emit('ui:notification', { message: 'Save recovered from backup', type: 'warning' });
          return backup;
        }
      } catch (e) {
        // Backup also corrupted
      }
    }

    // Try previous autosave
    const autoJson = localStorage.getItem(STORAGE_PREFIX + AUTOSAVE_SLOT);
    if (autoJson) {
      try {
        const auto: SaveData = JSON.parse(autoJson);
        const { metadata, ...data } = auto;
        if (this.computeChecksum(data) === metadata.checksum) {
          console.log(`[Save] Recovered ${slotKey} from autosave`);
          emit('ui:notification', { message: 'Loaded autosave (some progress lost)', type: 'warning' });
          return auto;
        }
      } catch (e) {
        // Autosave also corrupted
      }
    }

    // Total failure - return null (will trigger new game)
    emit('ui:notification', { message: 'Save corrupted, starting fresh', type: 'error' });
    return null;
  }

  /** Migrate save from older version */
  private migrate(save: SaveData): SaveData {
    let current = save;

    // Version 0 -> 1 (initial release)
    if (current.metadata.version === 0) {
      current = this.migrateV0toV1(current);
    }

    // Future migrations would go here
    // if (current.metadata.version === 1) { current = this.migrateV1toV2(current); }

    current.metadata.version = SAVE_VERSION;
    current.metadata.checksum = this.computeChecksum(current);

    // Save migrated version
    const slotKey = this.currentSlot || AUTOSAVE_SLOT;
    localStorage.setItem(STORAGE_PREFIX + slotKey, JSON.stringify(current));

    return current;
  }

  private migrateV0toV1(save: SaveData): SaveData {
    // Add any missing fields with defaults
    const defaults: SaveData = {
      metadata: save.metadata,
      player: save.player || { position: { x: 0, y: 0 }, health: 100, maxHealth: 100 },
      world: save.world || { currentRegion: 'lumina', timeOfDay: 'day', weather: 'clear' },
      quests: save.quests || { active: [], completed: [], failed: [] },
      inventory: save.inventory || { items: [], capacity: 50 },
      relationships: save.relationships || { npcs: {}, factions: {} },
      abilities: save.abilities || { unlocked: [], equipped: [] },
      signatureMechanic: save.signatureMechanic || { thread: 0, pattern: 0, balance: 0 },
      stats: save.stats || { playtime: 0, timesDied: 0, loreEntriesFound: 0, npcsSaved: 0, endingsSeen: [], achievements: [] },
      worldState: save.worldState || { regionProgress: {}, threadsCollected: [] },
      rng: save.rng || {},
      camera: save.camera || {},
      settings: save.settings || {},
      flags: save.flags || {},
      variables: save.variables || {},
      discovered: save.discovered || { regions: [], secrets: [], recipes: [], songs: [], lore: [] },
    };

    return defaults;
  }

  /** Rotate backup for manual slots */
  private rotateBackup(slotKey: string, save: SaveData): void {
    const backupKey = `${slotKey}_backup`;
    const existingBackup = localStorage.getItem(STORAGE_PREFIX + backupKey);

    if (existingBackup) {
      // Keep older backup as secondary
      const secondaryKey = `${slotKey}_backup2`;
      localStorage.setItem(STORAGE_PREFIX + secondaryKey, existingBackup);
    }

    localStorage.setItem(STORAGE_PREFIX + backupKey, JSON.stringify(save));
  }

  /** Update slot index (for save selection UI) */
  private updateSlotIndex(slotKey: string, metadata: SaveMetadata): void {
    try {
      const indexJson = localStorage.getItem(STORAGE_PREFIX + 'index');
      const index = indexJson ? JSON.parse(indexJson) : {};
      index[slotKey] = {
        timestamp: metadata.timestamp,
        playtime: metadata.playtime,
        region: metadata.region,
        slotType: metadata.slotType,
        version: metadata.version,
      };
      localStorage.setItem(STORAGE_PREFIX + 'index', JSON.stringify(index));
    } catch (e) {
      console.warn('[Save] Failed to update index:', e);
    }
  }

  /** Get all save slots info (for load menu) */
  getSlotInfo(): Record<string, { timestamp: number; playtime: number; region: string; slotType: string; version: number }> {
    try {
      const indexJson = localStorage.getItem(STORAGE_PREFIX + 'index');
      return indexJson ? JSON.parse(indexJson) : {};
    } catch (e) {
      return {};
    }
  }

  /** Delete a save slot */
  deleteSlot(slot: string | number): boolean {
    const slotKey = typeof slot === 'number' ? `slot${slot}` : slot;
    try {
      localStorage.removeItem(STORAGE_PREFIX + slotKey);
      localStorage.removeItem(STORAGE_PREFIX + `${slotKey}_backup`);
      localStorage.removeItem(STORAGE_PREFIX + `${slotKey}_backup2`);

      // Update index
      const indexJson = localStorage.getItem(STORAGE_PREFIX + 'index');
      if (indexJson) {
        const index = JSON.parse(indexJson);
        delete index[slotKey];
        localStorage.setItem(STORAGE_PREFIX + 'index', JSON.stringify(index));
      }

      return true;
    } catch (e) {
      console.error('[Save] Delete failed:', e);
      return false;
    }
  }

  /** Export save as base64 string (for sharing/backup) */
  exportSave(slot: string | number): string | null {
    const slotKey = typeof slot === 'number' ? `slot${slot}` : slot;
    const json = localStorage.getItem(STORAGE_PREFIX + slotKey);
    if (!json) return null;

    // Compress with simple base64
    return btoa(json);
  }

  /** Import save from base64 string */
  async importSave(base64: string, targetSlot?: string | number): Promise<boolean> {
    try {
      const json = atob(base64);
      const save: SaveData = JSON.parse(json);

      // Validate
      const { metadata, ...data } = save;
      if (this.computeChecksum(data) !== metadata.checksum) {
        throw new Error('Invalid save checksum');
      }

      const slotKey = targetSlot ? (typeof targetSlot === 'number' ? `slot${targetSlot}` : targetSlot) : `slot${Date.now()}`;
      localStorage.setItem(STORAGE_PREFIX + slotKey, json);
      this.updateSlotIndex(slotKey, metadata);

      emit('ui:notification', { message: 'Save imported successfully', type: 'success' });
      return true;
    } catch (e) {
      console.error('[Save] Import failed:', e);
      emit('ui:notification', { message: 'Import failed: invalid save data', type: 'error' });
      return false;
    }
  }

  /** Clear all saves (for testing/reset) */
  clearAll(): void {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(STORAGE_PREFIX));
    keys.forEach(k => localStorage.removeItem(k));
    this.totalPlaytime = 0;
    this.savePlaytime();
  }

  private formatPlaytime(ms: number): string {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${h}h ${m}m ${s}s`;
  }

  /** Get current slot */
  getCurrentSlot(): string | null {
    return this.currentSlot;
  }

  /** Check if slot exists */
  hasSave(slot: string | number): boolean {
    const slotKey = typeof slot === 'number' ? `slot${slot}` : slot;
    return localStorage.getItem(STORAGE_PREFIX + slotKey) !== null;
  }
}

// Singleton
let saveManager: SaveManager | null = null;

export function getSaveManager(): SaveManager {
  if (!saveManager) saveManager = new SaveManager();
  return saveManager;
}

export function initSave(): SaveManager {
  return getSaveManager();
}