/**
 * A PERFECT WORLD - Main Entry Point
 * Initializes all core systems and starts the game
 */

import { eventBus, emit, on, EventUnsubscribe } from './core/eventBus.js';
import { createRenderer, getRenderer, RenderLayer } from './render/renderer.js';
import { createSceneManager, getSceneManager, SceneType, Scene, Transitions, SceneManager } from './core/sceneManager.js';
import { initSave, getSaveManager, AUTOSAVE_SLOT } from './core/save.js';
import { InputManager, getInputManager } from './core/input.js';
import { GameLoop, Timer, GameLoopCallbacks } from './core/gameLoop.js';
import { RNG, createRNG } from './core/rng.js';

// Import scenes
import { createBootScene } from './scenes/boot.js';
import { createMainMenuScene } from './scenes/mainMenu.js';
import { createPlayingScene } from './scenes/playing.js';
import { createPauseScene } from './scenes/pause.js';
import { createDialogueScene } from './scenes/dialogue.js';
import { createMapScene } from './scenes/map.js';
import { createJournalScene } from './scenes/journal.js';
import { createSettingsScene } from './scenes/settings.js';
import { createLoadGameScene } from './scenes/loadGame.js';
import { createNewGameScene } from './scenes/newGame.js';
import { createEndingScene } from './scenes/ending.js';
import { createCreditsScene } from './scenes/credits.js';

// Global game state
export interface GameState {
  rng: RNG;
  saveManager: ReturnType<typeof getSaveManager>;
  input: InputManager;
  renderer: ReturnType<typeof getRenderer>;
  sceneManager: SceneManager;
  gameLoop: GameLoop;

  // Game data
  player: PlayerState;
  world: WorldState;
  quests: QuestState;
  inventory: InventoryState;
  relationships: RelationshipState;
  abilities: AbilityState;
  signatureMechanic: SignatureMechanicState;

  // Runtime
  isRunning: boolean;
  isPaused: boolean;
  debugMode: boolean;
  stats: GameStats;
  flags: Record<string, boolean>;
  worldState: WorldGameState;
}

export interface GameStats {
  playtime: number;
  timesDied: number;
  loreEntriesFound: number;
  npcsSaved: number;
  endingsSeen: string[];
  achievements: string[];
}

export interface WorldGameState {
  regionProgress: Record<string, { discovered: boolean; completed: boolean }>;
  threadsCollected: string[];
}

export interface PlayerState {
  position: { x: number; y: number };
  velocity: { x: number; y: number };
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  direction: 'up' | 'down' | 'left' | 'right';
  state: 'idle' | 'walk' | 'run' | 'interact' | 'unravel' | 'dead';
  facing: number; // radians
}

export interface WorldState {
  currentRegion: string;
  timeOfDay: 'dawn' | 'day' | 'dusk' | 'night';
  weather: 'clear' | 'rain' | 'storm' | 'fog' | 'snow';
  worldTime: number; // 0-24000 (ticks per day)
  discoveredRegions: string[];
  activeEvents: string[];
}

export interface QuestState {
  active: Quest[];
  completed: string[];
  failed: string[];
  discovered: string[];
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  stage: number;
  objectives: QuestObjective[];
  region: string;
  giver: string;
  rewards: QuestReward[];
  hidden?: boolean;
}

export interface QuestObjective {
  id: string;
  description: string;
  completed: boolean;
  type: 'goto' | 'talk' | 'collect' | 'unravel' | 'reweave' | 'discover';
  target: string;
  count?: number;
  current?: number;
}

export interface QuestReward {
  type: 'item' | 'ability' | 'relationship' | 'flag' | 'song' | 'lore';
  id: string;
  amount?: number;
}

export interface InventoryState {
  items: InventoryItem[];
  capacity: number;
  gold: number;
}

export interface InventoryItem {
  id: string;
  type: 'consumable' | 'tool' | 'key' | 'material' | 'song' | 'lore';
  name: string;
  description: string;
  quantity: number;
  maxStack: number;
  data?: any;
}

export interface RelationshipState {
  npcs: Record<string, NPCRelationship>;
  factions: Record<string, number>; // -100 to 100
}

export interface NPCRelationship {
  id: string;
  disposition: number; // -100 to 100
  trust: number; // 0-100
  romance: number; // 0-100
  fear: number; // 0-100
  respect: number; // 0-100
  knownFacts: string[];
  flags: Record<string, boolean>;
  lastInteraction: number;
}

export interface AbilityState {
  unlocked: string[];
  equipped: string[]; // max 4
  threadPoints: number; // For upgrading abilities
}

export interface SignatureMechanicState {
  // Unravel/Reweave
  threadLevel: number; // 0-3
  patternMemory: string[]; // Learned patterns
  threadEnergy: number; // 0-100
  maxThreadEnergy: number;
  activeThread: ThreadInstance | null;
  discoveredThreads: string[]; // Thread IDs discovered in world
}

export interface ThreadInstance {
  id: string;
  type: 'memory' | 'object' | 'creature' | 'place' | 'event';
  position: { x: number; y: number };
  region: string;
  data: any;
  revealed: boolean;
  reweaveOptions: ReweaveOption[];
}

export interface ReweaveOption {
  id: string;
  name: string;
  description: string;
  cost: number;
  effect: 'restore' | 'change' | 'destroy' | 'create' | 'reveal' | 'link';
  result: any;
  requirements?: string[];
}

// Global state instance
let gameState: GameState = null as unknown as GameState;

export function getGameState(): GameState {
  if (!gameState) throw new Error('Game not initialized');
  return gameState;
}

/** Initialize all core systems */
export async function initGame(): Promise<GameState> {
  console.log('[Game] Initializing A PERFECT WORLD...');

  // Initialize RNG with seed from URL or random
  const urlParams = new URLSearchParams(window.location.search);
  const seedParam = urlParams.get('seed');
  const seed = seedParam ? parseInt(seedParam, 10) : Date.now();
  const rng = createRNG(seed);

  // Initialize save system
  const saveManager = initSave();
  saveManager.initAutosave();

  // Initialize input
  const input = getInputManager();
  input.loadBindings();

  // Initialize renderer
  const renderer = createRenderer();
  const camera = renderer.camera;

  // Initialize scene manager
  const sceneManager = createSceneManager();
  sceneManager.init(renderer, camera);

  // Initialize game loop
  const gameLoop = new GameLoop({
    update: (dt) => update(dt),
    render: (alpha) => render(alpha),
    onError: (error) => console.error('[GameLoop] Error:', error),
  } as unknown as GameLoopCallbacks);

  // Create game state
  gameState = {
    rng,
    saveManager,
    input,
    renderer,
    sceneManager,
    gameLoop,
    isRunning: false,
    isPaused: false,
    debugMode: false,
    player: {
      position: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      health: 100,
      maxHealth: 100,
      stamina: 100,
      maxStamina: 100,
      direction: 'down',
      state: 'idle',
      facing: Math.PI / 2,
    },
    world: {
      currentRegion: 'lumina',
      timeOfDay: 'day',
      weather: 'clear',
      worldTime: 6000, // Mid-morning
      discoveredRegions: ['lumina'],
      activeEvents: [],
    },
    quests: {
      active: [],
      completed: [],
      failed: [],
      discovered: [],
    },
    inventory: {
      items: [],
      capacity: 50,
      gold: 0,
    },
    relationships: {
      npcs: {},
      factions: {},
    },
    abilities: {
      unlocked: [],
      equipped: [],
      threadPoints: 0,
    },
    signatureMechanic: {
      threadLevel: 0,
      patternMemory: [],
      threadEnergy: 100,
      maxThreadEnergy: 100,
      activeThread: null,
      discoveredThreads: [],
      unravel: {
        totalThreadsUnraveled: 0,
        totalTimeUnraveled: 0,
      },
      reweave: {
        totalThreadsRewoven: 0,
        successfulReweaves: 0,
        failedReweaves: 0,
      },
      resonance: {
        maxReached: 0,
        current: 0,
      },
    },
    stats: {
      playtime: 0,
      timesDied: 0,
      loreEntriesFound: 0,
      npcsSaved: 0,
      endingsSeen: [],
      achievements: [],
    },
    flags: {
      healedLoom: false,
      destroyedLoom: false,
      becameWeaver: false,
      preservedThreads: false,
      consumedThreads: false,
      architectMode: false,
    },
    worldState: {
      regionProgress: {
        lumina: { discovered: true, completed: false },
      },
      threadsCollected: [],
    },
  };

  // Register all scenes
  registerScenes(sceneManager);

  // Setup global event handlers
  setupGlobalEvents();

  // Start with boot scene
  await sceneManager.push(SceneType.BOOT);

  // Start game loop
  gameLoop.start();
  gameState.isRunning = true;

  console.log('[Game] Initialization complete');
  emit('game:ready', { state: gameState });

  return gameState;
}

function registerScenes(sceneManager: SceneManager): void {
  if (!sceneManager) throw new Error('SceneManager not initialized');
  sceneManager.register(createBootScene());
  sceneManager.register(createMainMenuScene());
  sceneManager.register(createNewGameScene());
  sceneManager.register(createLoadGameScene());
  sceneManager.register(createSettingsScene());
  sceneManager.register(createPlayingScene());
  sceneManager.register(createPauseScene());
  sceneManager.register(createDialogueScene());
  sceneManager.register(createMapScene());
  sceneManager.register(createJournalScene());
  sceneManager.register(createEndingScene());
  sceneManager.register(createCreditsScene());
}

function setupGlobalEvents(): void {
  // Pause/resume
  on('input:action:pause', () => {
    if (!gameState) return;
    if (gameState.isPaused) {
      resumeGame();
    } else {
      pauseGame();
    }
  });

  // Debug toggle
  on('input:action:debug', () => {
    if (!gameState) return;
    gameState.debugMode = !gameState.debugMode;
    emit('debug:toggle', { enabled: gameState.debugMode });
  });

  // Quicksave/quickload
  on('input:action:quicksave', () => {
    if (!gameState) return;
    if (gameState.sceneManager.getCurrentScene()?.type === SceneType.PLAYING) {
      gameState.saveManager.save('quicksave', 'auto', serializeGameState(gameState));
    }
  });

  on('input:action:quickload', () => {
    if (!gameState) return;
    const save = gameState.saveManager.load('quicksave');
    if (save) {
      deserializeGameState(gameState, save);
      emit('ui:notification', { message: 'Quickload successful', type: 'success' });
    }
  });

  // Fullscreen toggle
  on('input:action:fullscreen', () => {
    if (!document.fullscreenElement) {
      document.body.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen().catch(console.error);
    }
  });

  // Screenshot
  on('input:action:screenshot', async () => {
    if (!gameState) return;
    const dataUrl = await gameState.renderer.screenshot();
    const link = document.createElement('a');
    link.download = `apw_screenshot_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    emit('ui:notification', { message: 'Screenshot saved', type: 'success' });
  });

  // Window focus/blur
  window.addEventListener('focus', () => {
    if (gameState) gameState.saveManager.startPlaytime();
  });
  window.addEventListener('blur', () => {
    if (gameState) gameState.saveManager.pausePlaytime();
  });

  // Before unload
  window.addEventListener('beforeunload', () => {
    if (gameState) {
      gameState.saveManager.pausePlaytime();
      if (gameState.sceneManager.getCurrentScene()?.type === SceneType.PLAYING) {
        gameState.saveManager.save(AUTOSAVE_SLOT, 'auto', serializeGameState(gameState));
      }
    }
  });
}

/** Serialize game state for saving */
function serializeGameState(state: GameState): any {
  return {
    player: state.player,
    world: state.world,
    quests: state.quests,
    inventory: state.inventory,
    relationships: state.relationships,
    abilities: state.abilities,
    signatureMechanic: state.signatureMechanic,
    stats: state.stats,
    flags: state.flags,
    worldState: state.worldState,
    rng: { seed: state.rng.seed, state: state.rng.serialize() },
    camera: {
      x: state.renderer.camera.x,
      y: state.renderer.camera.y,
      zoom: state.renderer.camera.zoom,
      rotation: state.renderer.camera.rotation,
    },
    settings: {
      debugMode: state.debugMode,
    },
    discovered: {
      regions: state.world.discoveredRegions,
      secrets: [],
      recipes: [],
      songs: [],
      lore: [],
    },
  };
}

/** Deserialize game state from save */
function deserializeGameState(state: GameState, save: any): void {
  // Restore RNG
  if (save.rng) {
    state.rng.deserialize(save.rng.state);
  }

  // Restore all systems
  state.player = { ...state.player, ...save.player };
  state.world = { ...state.world, ...save.world };
  state.quests = { ...state.quests, ...save.quests };
  state.inventory = { ...state.inventory, ...save.inventory };
  state.relationships = { ...state.relationships, ...save.relationships };
  state.abilities = { ...state.abilities, ...save.abilities };
  state.signatureMechanic = { ...state.signatureMechanic, ...save.signatureMechanic };

  // Restore new optional fields with defaults
  if (save.stats) state.stats = { ...state.stats, ...save.stats };
  if (save.flags) state.flags = { ...state.flags, ...save.flags };
  if (save.worldState) state.worldState = { ...state.worldState, ...save.worldState };

  // Restore camera
  if (save.camera) {
    state.renderer.camera.setPosition(save.camera.x, save.camera.y);
    state.renderer.camera.setZoom(save.camera.zoom);
    state.renderer.camera.rotation = save.camera.rotation || 0;
  }

  state.debugMode = save.settings?.debugMode || false;

  emit('game:stateRestored', { state });
}

function pauseGame(): void {
  if (!gameState) return;
  if (gameState.isPaused) return;

  gameState.isPaused = true;
  gameState.gameLoop.pause();
  gameState.saveManager.pausePlaytime();
  gameState.sceneManager.push(SceneType.PAUSED, {}, Transitions.fade(200));
  emit('game:paused');
}

function resumeGame(): void {
  if (!gameState) return;
  if (!gameState.isPaused) return;

  gameState.isPaused = false;
  gameState.gameLoop.resume();
  gameState.saveManager.startPlaytime();
  gameState.sceneManager.pop(Transitions.fade(200));
  emit('game:resumed');
}

function update(dt: number): void {
  if (!gameState) return;
  if (gameState.isPaused) return;

  // Update current scene
  gameState.sceneManager.update(dt);

  // Update camera to follow player
  if (gameState.sceneManager.getCurrentScene()?.type === SceneType.PLAYING) {
    gameState.renderer.camera.follow(
      gameState.player.position.x,
      gameState.player.position.y,
      dt
    );
  }

  // Update world time
  gameState.world.worldTime = (gameState.world.worldTime + dt * 1000) % 24000;
  updateTimeOfDay(gameState);

  // Regenerate thread energy
  const sm = gameState.signatureMechanic;
  if (sm.threadEnergy < sm.maxThreadEnergy) {
    sm.threadEnergy = Math.min(sm.maxThreadEnergy, sm.threadEnergy + dt * 10);
  }
}

function updateTimeOfDay(state: GameState): void {
  const time = state.world.worldTime;
  let newTimeOfDay: WorldState['timeOfDay'];

  if (time >= 5000 && time < 7000) newTimeOfDay = 'dawn';
  else if (time >= 7000 && time < 17000) newTimeOfDay = 'day';
  else if (time >= 17000 && time < 19000) newTimeOfDay = 'dusk';
  else newTimeOfDay = 'night';

  if (newTimeOfDay !== state.world.timeOfDay) {
    state.world.timeOfDay = newTimeOfDay;
    emit('world:timeOfDayChanged', { timeOfDay: newTimeOfDay });
    updateRegionMood(state);
  }
}

function updateRegionMood(state: GameState): void {
  const moods: Record<string, Record<WorldState['timeOfDay'], 'peaceful' | 'tense' | 'mysterious' | 'corrupted' | 'hopeful'>> = {
    lumina: { dawn: 'hopeful', day: 'peaceful', dusk: 'peaceful', night: 'mysterious' },
    umbra: { dawn: 'mysterious', day: 'tense', dusk: 'tense', night: 'corrupted' },
    verdant: { dawn: 'peaceful', day: 'peaceful', dusk: 'hopeful', night: 'mysterious' },
    cinder: { dawn: 'tense', day: 'corrupted', dusk: 'corrupted', night: 'corrupted' },
    aether: { dawn: 'hopeful', day: 'mysterious', dusk: 'hopeful', night: 'peaceful' },
  };

  const regionMoods = moods[state.world.currentRegion];
  if (regionMoods) {
    state.renderer.setRegionMood(regionMoods[state.world.timeOfDay]);
  }
}

function render(dt: number): void {
  if (!gameState) return;
  gameState.sceneManager.render(dt);
}

// Export for debugging
declare global {
  interface Window {
    gameState: GameState;
    APW: {
      getState: () => GameState;
      pause: () => void;
      resume: () => void;
      save: (slot?: string) => void;
      load: (slot?: string) => void;
      screenshot: () => Promise<string>;
    };
  }
}

// Initialize on load
if (typeof window !== 'undefined') {
  window.addEventListener('load', async () => {
    await initGame();

    // Expose debug API
    window.APW = {
      getState: () => gameState!,
      pause: pauseGame,
      resume: resumeGame,
      save: (slot = 'slot1') => gameState?.saveManager.save(slot, 'manual', serializeGameState(gameState!)),
      load: (slot = 'slot1') => {
        const save = gameState?.saveManager.load(slot);
        if (save) deserializeGameState(gameState!, save);
      },
      screenshot: () => gameState!.renderer.screenshot(),
    };
    window.gameState = gameState!;
  });
}

export { initGame, pauseGame, resumeGame, serializeGameState, deserializeGameState };