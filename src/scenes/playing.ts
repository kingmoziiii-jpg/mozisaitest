/**
 * Playing Scene - Main gameplay scene
 * Handles player movement, world interaction, unravel/reweave, NPCs, quests
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer, LayerContainer } from '../render/renderer.js';
import { getInputManager } from '../core/input.js';
import { getGameState, PlayerState, WorldState } from '../main.js';
import { RNG } from '../core/rng.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createPlayingScene(): Scene {
  let worldContainer: LayerContainer | null = null;
  let playerSprite: PIXI.Container | null = null;
  let npcSprites: Map<string, PIXI.Container> = new Map();
  let threadSprites: Map<string, PIXI.Container> = new Map();
  let lastInteractionTime = 0;

  const scene: Scene = {
    type: SceneType.PLAYING,
    blocksLower: true,
    rendersOverLower: false,

    async init() {
      const renderer = getRenderer();
      const state = getGameState();

      // Create world layer container
      worldContainer = renderer.getLayer(RenderLayer.WORLD) as LayerContainer;
      if (!worldContainer) return;

      // Generate current region
      await generateRegion(state.world.currentRegion);

      // Create player sprite
      createPlayerSprite();

      // Create NPCs
      createNPCs();

      // Create threads (unravel targets)
      createThreads();

      // Setup input
      setupInput();

      // Setup camera
      renderer.camera.setPosition(state.player.position.x, state.player.position.y);
      renderer.camera.setZoom(1);
    },

    async enter() {
      const state = getGameState();
      state.isPaused = false;

      // Resume music for region
      emit('audio:playMusic', { region: state.world.currentRegion, fadeIn: 2000 });

      // Emit region enter event
      emit('world:regionEnter', { region: state.world.currentRegion });
    },

    update(dt: number) {
      const state = getGameState();
      const input = getInputManager();

      // Update player movement
      updatePlayerMovement(dt, input);

      // Update NPCs
      updateNPCs(dt);

      // Update threads
      updateThreads(dt);

      // Check interactions
      checkInteractions();

      // Update unravel effect
      updateUnravelEffect();

      // Update camera follow
      if (playerSprite) {
        renderer.camera.follow(playerSprite.x, playerSprite.y, dt);
      }
    },

    render(dt: number) {
      // Rendering handled by PixiJS through renderer
    },

    async exit() {
      // Cleanup
      cleanupInput();
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer && worldContainer) {
        worldContainer.removeChildren();
      }
      npcSprites.clear();
      threadSprites.clear();
      playerSprite = null;
      worldContainer = null;
    },
  };

  return scene;
}

async function generateRegion(regionId: string): Promise<void> {
  const renderer = getRenderer();
  const state = getGameState();
  const rng = state.rng.fork(`region_${regionId}`);

  if (!worldContainer) return;

  // Clear existing
  worldContainer.removeChildren();

  // Region configurations
  const regions: Record<string, RegionConfig> = {
    lumina: {
      name: 'Lumina - The Dawn Coast',
      palette: { primary: 0xfff8e7, secondary: 0xe8dcc8, accent: 0xffd74a, dark: 0x3a3020 },
      background: 'coastal',
      music: 'lumina_theme',
      size: { width: 8000, height: 6000 },
    },
    umbra: {
      name: 'Umbra - The Shadowed Vale',
      palette: { primary: 0x1a1020, secondary: 0x2a1a3a, accent: 0x8a4aff, dark: 0x0a0510 },
      background: 'cave',
      music: 'umbra_theme',
      size: { width: 6000, height: 8000 },
    },
    verdant: {
      name: 'Verdant - The Living Forest',
      palette: { primary: 0xd4f8d4, secondary: 0x8ae88a, accent: 0x2aff2a, dark: 0x1a301a },
      background: 'forest',
      music: 'verdant_theme',
      size: { width: 7000, height: 7000 },
    },
    cinder: {
      name: 'Cinder - The Ash Wastes',
      palette: { primary: 0x3a2a20, secondary: 0x4a3a2a, accent: 0xff4a1a, dark: 0x1a100a },
      background: 'volcanic',
      music: 'cinder_theme',
      size: { width: 8000, height: 6000 },
    },
    aether: {
      name: 'Aether - The Sky Islands',
      palette: { primary: 0xe8f0ff, secondary: 0xc8d8f0, accent: 0x8aaaff, dark: 0x2a2a4a },
      background: 'sky',
      music: 'aether_theme',
      size: { width: 10000, height: 5000 },
    },
  };

  const config = regions[regionId] || regions.lumina;

  // Set world bounds for camera
  renderer.camera.setBounds(0, 0, config.size.width, config.size.height);

  // Generate background
  generateBackground(config, rng);

  // Generate terrain/structures
  generateTerrain(config, rng);

  // Generate props/decoration
  generateProps(config, rng);

  // Set region mood
  renderer.setRegionMood('peaceful');

  emit('world:regionGenerated', { region: regionId, config });
}

interface RegionConfig {
  name: string;
  palette: { primary: number; secondary: number; accent: number; dark: number };
  background: string;
  music: string;
  size: { width: number; height: number };
}

function generateBackground(config: RegionConfig, rng: RNG): void {
  const renderer = getRenderer();
  if (!worldContainer) return;

  const bgLayer = renderer.getLayer(RenderLayer.BACKGROUND) as LayerContainer;
  const farBgLayer = renderer.getLayer(RenderLayer.BACKGROUND_FAR) as LayerContainer;

  // Far background - sky/horizon
  if (farBgLayer) {
    const sky = new PIXI.Graphics();
    sky.rect(0, 0, config.size.width, config.size.height * 0.6);
    sky.fill(config.palette.primary);
    farBgLayer.addChild(sky);

    // Sun/moon
    const celestial = new PIXI.Graphics();
    celestial.circle(config.size.width * 0.8, config.size.height * 0.15, 80);
    celestial.fill({ color: config.palette.accent, alpha: 0.8 });
    farBgLayer.addChild(celestial);
  }

  // Background - distant terrain
  if (bgLayer) {
    const terrain = new PIXI.Graphics();
    // Simple silhouette hills
    for (let i = 0; i < 5; i++) {
      const x = (config.size.width / 5) * i + rng.range(-100, 100);
      const height = config.size.height * 0.3 + rng.range(0, 200);
      const y = config.size.height * 0.5;

      terrain.moveTo(x - 200, y);
      terrain.lineTo(x, y - height);
      terrain.lineTo(x + 200, y);
      terrain.closePath();
    }
    terrain.fill({ color: config.palette.secondary, alpha: 0.6 });
    bgLayer.addChild(terrain);
  }
}

function generateTerrain(config: RegionConfig, rng: RNG): void {
  if (!worldContainer) return;

  // Ground
  const ground = new PIXI.Graphics();
  ground.rect(0, config.size.height * 0.6, config.size.width, config.size.height * 0.4);
  ground.fill(config.palette.dark);
  worldContainer.addChild(ground);

  // Platforms/structures based on region
  const platformCount = rng.range(10, 20);
  for (let i = 0; i < platformCount; i++) {
    const x = rng.range(200, config.size.width - 200);
    const y = rng.range(config.size.height * 0.3, config.size.height * 0.8);
    const w = rng.range(100, 400);
    const h = rng.range(20, 40);

    const platform = new PIXI.Graphics();
    platform.roundRect(x - w/2, y - h/2, w, h, 8);
    platform.fill({ color: config.palette.secondary, alpha: 0.9 });
    platform.stroke({ color: config.palette.dark, width: 2 });
    platform.name = `platform_${i}`;
    worldContainer.addChild(platform);
  }
}

function generateProps(config: RegionConfig, rng: RNG): void {
  if (!worldContainer) return;

  // Decorative props
  const propCount = rng.range(30, 50);
  for (let i = 0; i < propCount; i++) {
    const x = rng.range(50, config.size.width - 50);
    const y = rng.range(config.size.height * 0.5, config.size.height - 50);
    const type = rng.choice(['tree', 'rock', 'flower', 'crystal', 'ruin'] as const);
    const size = rng.range(20, 60);

    const prop = new PIXI.Graphics();
    let color = config.palette.accent;

    switch (type) {
      case 'tree':
        // Trunk
        prop.rect(x - 5, y - size/2, 10, size/2);
        prop.fill(0x4a3020);
        // Leaves
        prop.circle(x, y - size/2, size/2);
        prop.fill({ color: 0x2a8a2a, alpha: 0.9 });
        break;
      case 'rock':
        prop.circle(x, y, size/2);
        prop.fill({ color: 0x5a5a5a, alpha: 0.9 });
        break;
      case 'flower':
        prop.circle(x, y, size/3);
        prop.fill({ color: config.palette.accent, alpha: 0.8 });
        break;
      case 'crystal':
        prop.moveTo(x, y - size/2);
        prop.lineTo(x + size/3, y);
        prop.lineTo(x, y + size/2);
        prop.lineTo(x - size/3, y);
        prop.closePath();
        prop.fill({ color: config.palette.accent, alpha: 0.7 });
        break;
      case 'ruin':
        prop.rect(x - size/2, y - size/2, size, size);
        prop.fill({ color: 0x3a3a3a, alpha: 0.8 });
        break;
    }

    prop.name = `prop_${type}_${i}`;
    worldContainer.addChild(prop);
  }
}

function createPlayerSprite(): void {
  if (!worldContainer) return;

  const state = getGameState();

  playerSprite = new PIXI.Container();
  playerSprite.x = state.player.position.x;
  playerSprite.y = state.player.position.y;
  playerSprite.name = 'player';

  // Body
  const body = new PIXI.Graphics();
  body.circle(0, -16, 12);
  body.fill(0xe8c8a8); // Skin tone
  body.stroke({ color: 0xc8a888, width: 1 });
  playerSprite.addChild(body);

  // Head
  const head = new PIXI.Graphics();
  head.circle(0, -36, 10);
  head.fill(0xe8c8a8);
  head.stroke({ color: 0xc8a888, width: 1 });
  playerSprite.addChild(head);

  // Hair
  const hair = new PIXI.Graphics();
  hair.circle(0, -42, 11);
  hair.fill(0x3a2a1a);
  playerSprite.addChild(hair);

  // Cloak
  const cloak = new PIXI.Graphics();
  cloak.moveTo(-14, -20);
  cloak.lineTo(14, -20);
  cloak.lineTo(18, 20);
  cloak.lineTo(-18, 20);
  cloak.closePath();
  cloak.fill(0x2a4a6a);
  cloak.stroke({ color: 0x1a3a5a, width: 1 });
  playerSprite.addChild(cloak);

  // Thread indicator (when unraveling)
  const threadIndicator = new PIXI.Graphics();
  threadIndicator.name = 'threadIndicator';
  threadIndicator.visible = false;
  playerSprite.addChild(threadIndicator);

  worldContainer.addChild(playerSprite);

  // Update position from state
  playerSprite.x = state.player.position.x;
  playerSprite.y = state.player.position.y;
}

function createNPCs(): void {
  if (!worldContainer) return;

  const state = getGameState();
  const rng = state.rng.fork('npcs');

  // Define NPCs for each region
  const regionNPCs: Record<string, NPCData[]> = {
    lumina: [
      { id: 'elara', name: 'Elara', role: 'Weaver', x: 1200, y: 3000, sprite: 'elder' },
      { id: 'finnegan', name: 'Finnegan', role: 'Fisher', x: 600, y: 3400, sprite: 'fisher' },
      { id: 'maris', name: 'Maris', role: 'Lorekeeper', x: 2000, y: 2800, sprite: 'scholar' },
    ],
    umbra: [
      { id: 'varyn', name: 'Varyn', role: 'Shadow Walker', x: 800, y: 1500, sprite: 'rogue' },
      { id: 'nyx', name: 'Nyx', role: 'Dream Weaver', x: 2200, y: 4000, sprite: 'mystic' },
    ],
    verdant: [
      { id: 'sylas', name: 'Sylas', role: 'Root Warden', x: 1500, y: 2000, sprite: 'guardian' },
      { id: 'lyra', name: 'Lyra', role: 'Song Weaver', x: 3000, y: 3500, sprite: 'bard' },
    ],
    cinder: [
      { id: 'kael', name: 'Kael', role: 'Ash Seeker', x: 1000, y: 2500, sprite: 'survivor' },
      { id: 'ember', name: 'Ember', role: 'Flame Keeper', x: 3500, y: 1800, sprite: 'firekeeper' },
    ],
    aether: [
      { id: 'astrid', name: 'Astrid', role: 'Star Reader', x: 2000, y: 1000, sprite: 'seer' },
      { id: 'orion', name: 'Orion', role: 'Sky Navigator', x: 4000, y: 2000, sprite: 'pilot' },
    ],
  };

  const npcs = regionNPCs[state.world.currentRegion] || [];

  npcs.forEach(npcData => {
    const npc = createNPCSprite(npcData, rng);
    npc.x = npcData.x;
    npc.y = npcData.y;
    npc.name = `npc_${npcData.id}`;
    worldContainer!.addChild(npc);
    npcSprites.set(npcData.id, npc);

    // Initialize relationship if not exists
    if (!state.relationships.npcs[npcData.id]) {
      state.relationships.npcs[npcData.id] = {
        id: npcData.id,
        disposition: rng.range(-10, 10),
        trust: rng.range(0, 20),
        romance: 0,
        fear: 0,
        respect: rng.range(0, 20),
        knownFacts: [],
        flags: {},
        lastInteraction: 0,
      };
    }
  });
}

interface NPCData {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  sprite: string;
}

function createNPCSprite(data: NPCData, rng: RNG): PIXI.Container {
  const npc = new PIXI.Container();

  // Body color based on role
  const colors: Record<string, number> = {
    elder: 0xc8b8a8,
    fisher: 0xa89878,
    scholar: 0x8898a8,
    rogue: 0x685878,
    mystic: 0x887898,
    guardian: 0x789868,
    bard: 0x988868,
    survivor: 0x887868,
    firekeeper: 0xa86848,
    seer: 0x8898b8,
    pilot: 0x7888a8,
  };

  const bodyColor = colors[data.sprite] || 0xa8a8a8;

  // Body
  const body = new PIXI.Graphics();
  body.circle(0, -16, 12);
  body.fill(bodyColor);
  body.stroke({ color: darkenColor(bodyColor), width: 1 });
  npc.addChild(body);

  // Head
  const head = new PIXI.Graphics();
  head.circle(0, -36, 10);
  head.fill(bodyColor);
  head.stroke({ color: darkenColor(bodyColor), width: 1 });
  npc.addChild(head);

  // Role indicator
  const roleText = new PIXI.Text({
    text: data.role,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 10,
      fill: 0xc8b8a8,
      align: 'center',
    },
  });
  roleText.anchor.set(0.5);
  roleText.y = -55;
  npc.addChild(roleText);

  // Name tag (shows on interaction)
  const nameTag = new PIXI.Text({
    text: data.name,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 12,
      fill: 0xffd74a,
      align: 'center',
      fontWeight: 'bold',
    },
  });
  nameTag.anchor.set(0.5);
  nameTag.y = -65;
  nameTag.visible = false;
  nameTag.name = 'nameTag';
  npc.addChild(nameTag);

  // Interaction indicator
  const interactIcon = new PIXI.Graphics();
  interactIcon.circle(0, -50, 8);
  interactIcon.fill(0x4a9eff);
  interactIcon.visible = false;
  interactIcon.name = 'interactIcon';
  npc.addChild(interactIcon);

  // Store data
  (npc as any).npcData = data;

  return npc;
}

function darkenColor(color: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return ((Math.max(0, r - 40) << 16) | (Math.max(0, g - 40) << 8) | Math.max(0, b - 40));
}

function createThreads(): void {
  if (!worldContainer) return;

  const state = getGameState();
  const rng = state.rng.fork('threads');

  // Thread locations per region
  const regionThreads: Record<string, ThreadData[]> = {
    lumina: [
      { id: 'thread_lumina_1', type: 'memory', x: 800, y: 3000, name: 'First Weaving', desc: 'The memory of the first thread spun.' },
      { id: 'thread_lumina_2', type: 'object', x: 1800, y: 2900, name: 'Broken Loom', desc: 'A loom shattered by the Unraveling.' },
      { id: 'thread_lumina_3', type: 'place', x: 3000, y: 3200, name: 'Tide Pools', desc: 'Where threads reflect like starlight.' },
    ],
    umbra: [
      { id: 'thread_umbra_1', type: 'memory', x: 1000, y: 2000, name: 'Forgotten Promise', desc: 'A vow made in darkness.' },
      { id: 'thread_umbra_2', type: 'creature', x: 2500, y: 4200, name: 'Shadow Beast', desc: 'A creature woven from fear.' },
    ],
    verdant: [
      { id: 'thread_verdant_1', type: 'memory', x: 1200, y: 1800, name: 'Root Memory', desc: 'The first seed planted.' },
      { id: 'thread_verdant_2', type: 'place', x: 3200, y: 3300, name: 'Singing Grove', desc: 'Where trees remember every song.' },
    ],
    cinder: [
      { id: 'thread_cinder_1', type: 'event', x: 800, y: 2200, name: 'The Great Burn', desc: 'When the sky fell as ash.' },
      { id: 'thread_cinder_2', type: 'object', x: 3800, y: 1600, name: 'Ember Core', desc: 'Heart of the volcano.' },
    ],
    aether: [
      { id: 'thread_aether_1', type: 'memory', x: 1500, y: 800, name: 'Starfall', desc: 'When stars walked the earth.' },
      { id: 'thread_aether_2', type: 'place', x: 4200, y: 2200, name: 'Cloud Anchor', desc: 'Where islands were tethered.' },
    ],
  };

  const threads = regionThreads[state.world.currentRegion] || [];

  threads.forEach(threadData => {
    const thread = createThreadSprite(threadData);
    thread.x = threadData.x;
    thread.y = threadData.y;
    thread.name = `thread_${threadData.id}`;
    worldContainer!.addChild(thread);
    threadSprites.set(threadData.id, thread);
  });
}

interface ThreadData {
  id: string;
  type: 'memory' | 'object' | 'creature' | 'place' | 'event';
  x: number;
  y: number;
  name: string;
  desc: string;
}

function createThreadSprite(data: ThreadData): PIXI.Container {
  const thread = new PIXI.Container();

  // Pulsing glow
  const glow = new PIXI.Graphics();
  glow.circle(0, 0, 30);
  glow.fill({ color: 0x4a9eff, alpha: 0 });
  glow.name = 'glow';
  thread.addChild(glow);

  // Core thread
  const core = new PIXI.Graphics();
  core.circle(0, 0, 8);
  core.fill({ color: 0x4a9eff, alpha: 0.8 });
  core.name = 'core';
  thread.addChild(core);

  // Orbiting particles
  for (let i = 0; i < 4; i++) {
    const particle = new PIXI.Graphics();
    particle.circle(0, 0, 3);
    particle.fill({ color: 0x8acfff, alpha: 0.6 });
    particle.name = `orbit_${i}`;
    particle.x = Math.cos(i * Math.PI / 2) * 20;
    particle.y = Math.sin(i * Math.PI / 2) * 20;
    thread.addChild(particle);
  }

  // Label
  const label = new PIXI.Text({
    text: data.name,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 11,
      fill: 0x4a9eff,
      align: 'center',
    },
  });
  label.anchor.set(0.5);
  label.y = -45;
  label.visible = false;
  label.name = 'label';
  thread.addChild(label);

  // Store data
  (thread as any).threadData = data;

  // Animation time offset
  (thread as any).animOffset = Math.random() * Math.PI * 2;

  return thread;
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  const input = getInputManager();
  if (!input) return;

  // Movement handled in update loop via input state
  inputUnsubscribers = [
    on('input:action:interact', onInteract),
    on('input:action:unravel', onUnravel),
    on('input:action:reweave', onReweave),
    on('input:action:map', () => emit('scene:push', { scene: SceneType.MAP, transition: Transitions.fade(200) })),
    on('input:action:journal', () => emit('scene:push', { scene: SceneType.JOURNAL, transition: Transitions.fade(200) })),
    on('input:action:inventory', () => emit('scene:push', { scene: SceneType.INVENTORY, transition: Transitions.fade(200) })),
    on('input:action:abilities', () => emit('scene:push', { scene: SceneType.ABILITIES, transition: Transitions.fade(200) })),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function updatePlayerMovement(dt: number, input: ReturnType<typeof getInputManager>): void {
  if (!playerSprite) return;

  const state = getGameState();
  const speed = state.player.state === 'run' ? 200 : 120;

  let dx = 0, dy = 0;

  if (input.isPressed('moveUp')) dy -= 1;
  if (input.isPressed('moveDown')) dy += 1;
  if (input.isPressed('moveLeft')) dx -= 1;
  if (input.isPressed('moveRight')) dx += 1;

  // Normalize diagonal
  if (dx !== 0 && dy !== 0) {
    const inv = 1 / Math.sqrt(2);
    dx *= inv;
    dy *= inv;
  }

  // Update velocity
  state.player.velocity.x = dx * speed;
  state.player.velocity.y = dy * speed;

  // Update position
  const newX = playerSprite.x + state.player.velocity.x * dt;
  const newY = playerSprite.y + state.player.velocity.y * dt;

  // Clamp to world bounds
  const renderer = getRenderer();
  const bounds = renderer.camera.bounds;
  playerSprite.x = Math.max(0, Math.min(bounds.width, newX));
  playerSprite.y = Math.max(0, Math.min(bounds.height, newY));

  // Update state position
  state.player.position.x = playerSprite.x;
  state.player.position.y = playerSprite.y;

  // Update direction/animation
  if (dx !== 0 || dy !== 0) {
    state.player.state = input.isPressed('run') ? 'run' : 'walk';
    if (Math.abs(dx) > Math.abs(dy)) {
      state.player.direction = dx > 0 ? 'right' : 'left';
    } else {
      state.player.direction = dy > 0 ? 'down' : 'up';
    }
    state.player.facing = Math.atan2(dy, dx);
  } else {
    state.player.state = 'idle';
  }

  // Run state
  if (input.isPressed('run') && (dx !== 0 || dy !== 0)) {
    state.player.state = 'run';
  }
}

function updateNPCs(dt: number): void {
  const state = getGameState();

  npcSprites.forEach((npc, id) => {
    const data = (npc as any).npcData as NPCData;
    const relationship = state.relationships.npcs[id];

    // Simple idle animation
    npc.y += Math.sin(Date.now() * 0.001 + (npc as any).animOffset) * 0.3;

    // Check proximity for interaction indicator
    if (playerSprite) {
      const dist = Math.hypot(npc.x - playerSprite.x, npc.y - playerSprite.y);
      const interactIcon = npc.getChildByName('interactIcon') as PIXI.Graphics;
      const nameTag = npc.getChildByName('nameTag') as PIXI.Text;

      if (dist < 80) {
        if (interactIcon) interactIcon.visible = true;
        if (nameTag) nameTag.visible = true;
      } else {
        if (interactIcon) interactIcon.visible = false;
        if (nameTag) nameTag.visible = false;
      }
    }
  });
}

function updateThreads(dt: number): void {
  threadSprites.forEach((thread, id) => {
    const offset = (thread as any).animOffset;
    const time = Date.now() * 0.002 + offset;

    // Pulse glow
    const glow = thread.getChildByName('glow') as PIXI.Graphics;
    if (glow) {
      const pulse = (Math.sin(time * 2) + 1) * 0.5;
      glow.clear();
      glow.circle(0, 0, 20 + pulse * 15);
      glow.fill({ color: 0x4a9eff, alpha: 0.1 + pulse * 0.15 });
    }

    // Rotate orbiting particles
    for (let i = 0; i < 4; i++) {
      const particle = thread.getChildByName(`orbit_${i}`) as PIXI.Graphics;
      if (particle) {
        const angle = time + i * Math.PI / 2;
        particle.x = Math.cos(angle) * 20;
        particle.y = Math.sin(angle) * 20;
      }
    }

    // Check proximity for label
    if (playerSprite) {
      const dist = Math.hypot(thread.x - playerSprite.x, thread.y - playerSprite.y);
      const label = thread.getChildByName('label') as PIXI.Text;
      if (label) label.visible = dist < 120;
    }
  });
}

function checkInteractions(): void {
  if (!playerSprite) return;

  const state = getGameState();
  const now = Date.now();

  // Check NPC interactions
  npcSprites.forEach((npc, id) => {
    const dist = Math.hypot(npc.x - playerSprite!.x, npc.y - playerSprite!.y);
    if (dist < 80) {
      const interactIcon = npc.getChildByName('interactIcon') as PIXI.Graphics;
      if (interactIcon) interactIcon.visible = true;
    }
  });

  // Check thread interactions
  threadSprites.forEach((thread, id) => {
    const dist = Math.hypot(thread.x - playerSprite!.x, thread.y - playerSprite!.y);
    if (dist < 60) {
      const label = thread.getChildByName('label') as PIXI.Text;
      if (label) label.visible = true;
    }
  });
}

function onInteract(): void {
  if (!playerSprite) return;

  const state = getGameState();
  const now = Date.now();

  // Check NPCs first
  npcSprites.forEach((npc, id) => {
    const dist = Math.hypot(npc.x - playerSprite!.x, npc.y - playerSprite!.y);
    if (dist < 80) {
      // Start dialogue
      const data = (npc as any).npcData as NPCData;
      emit('dialogue:start', {
        npcId: id,
        npcName: data.name,
        npcRole: data.role,
      });
      return;
    }
  });

  // Check threads
  threadSprites.forEach((thread, id) => {
    const dist = Math.hypot(thread.x - playerSprite!.x, thread.y - playerSprite!.y);
    if (dist < 60) {
      const data = (thread as any).threadData as ThreadData;
      if (!state.signatureMechanic.discoveredThreads.includes(id)) {
        state.signatureMechanic.discoveredThreads.push(id);
      }
      emit('thread:discover', { threadId: id, threadData: data });
      return;
    }
  });
}

function onUnravel(): void {
  const state = getGameState();

  if (state.signatureMechanic.threadEnergy < 10) {
    emit('ui:notification', { message: 'Not enough thread energy', type: 'warning' });
    return;
  }

  state.player.state = 'unravel';
  state.signatureMechanic.threadEnergy -= 10;

  // Activate unravel effect on renderer
  const renderer = getRenderer();
  if (playerSprite) {
    renderer.setRevealCenter(playerSprite.x, playerSprite.y);
    renderer.setRevealRadius(300);
  }
  renderer.setUnravelIntensity(1);

  emit('unravel:activate', { position: { x: state.player.position.x, y: state.player.position.y } });
}

function onReweave(): void {
  const state = getGameState();
  const sm = state.signatureMechanic;

  if (!sm.activeThread) {
    emit('ui:notification', { message: 'No thread selected to reweave', type: 'warning' });
    return;
  }

  if (sm.threadEnergy < sm.activeThread.reweaveOptions[0]?.cost || 0) {
    emit('ui:notification', { message: 'Not enough thread energy', type: 'warning' });
    return;
  }

  // Open reweave choices
  emit('reweave:open', { thread: sm.activeThread });
}

function updateUnravelEffect(): void {
  const state = getGameState();
  const renderer = getRenderer();

  if (state.player.state === 'unravel') {
    // Drain energy over time
    state.signatureMechanic.threadEnergy = Math.max(0, state.signatureMechanic.threadEnergy - 5 * (1/60));

    if (state.signatureMechanic.threadEnergy <= 0) {
      state.player.state = 'idle';
      renderer.setUnravelIntensity(0);
      emit('unravel:deactivate');
    }
  } else {
    // Fade out
    renderer.setUnravelIntensity(0);
  }
}