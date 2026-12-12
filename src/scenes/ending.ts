/**
 * Ending Scene - Shows the ending based on player choices
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createEndingScene(endingId?: string): Scene {
  let endingContainer: PIXI.Container | null = null;
  let currentEnding: string | null = null;
  let gameState: ReturnType<typeof getGameState> | null = null;
  let endingData: EndingData | null = null;
  let phase = 0; // 0: fade in, 1: text reveal, 2: choices/stats, 3: credits transition
  let textProgress = 0;
  let currentLine = 0;
  let inputUnsubscribers: Unsubscribe[] = [];

  const scene: Scene = {
    type: SceneType.ENDING,
    blocksLower: true,
    rendersOverLower: false,
    transparent: false,
    inputUnsubscribers: [],

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      gameState = getGameState();
      currentEnding = endingId || determineEnding(gameState!);
      endingData = getEndingData(currentEnding);

      endingContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.WORLD, endingContainer);

      // Clear world layer first
      renderer.clearLayer(RenderLayer.WORLD);

      // Background
      drawBackground(renderer);

      // Ending content
      drawEndingContent(renderer);

      // Start phase 0 - fade in
      phase = 0;
      animatePhase0();
    },

    update(dt: number) {
      // Animate text reveal
      if (phase === 1) {
        textProgress += dt * 30; // chars per second
        updateTextReveal();
      }

      // Auto-advance phases
      if (phase === 1 && currentLine >= (endingData?.lines?.length || 0) && textProgress >= (endingData?.lines?.[currentLine - 1]?.length || 0)) {
        setTimeout(() => {
          phase = 2;
          drawPhase2();
        }, 1000);
      }
    },

    destroy() {
      cleanupInput();
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.WORLD);
    },
  };

  return scene;
}

interface EndingData {
  title: string;
  subtitle: string;
  lines: string[];
  color: number;
  particleColor: number;
  stats: EndingStat[];
  unlocks: string[];
}

interface EndingStat {
  label: string;
  value: string | number;
  color?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  graphic: PIXI.Graphics;
}

interface ParticleSystem {
  container: PIXI.Container;
  particles: Particle[];
  update: (dt: number) => void;
  destroy: () => void;
}

function determineEnding(state: ReturnType<typeof getGameState>): string {
  // Determine ending based on choices, relationships, thread usage, etc.
  const flags = state.flags;
  const relationships = state.relationships.npcs;
  const signatureMechanic = state.signatureMechanic;
  const stats = state.stats;
  const worldState = state.worldState;

  // Count major choices
  let harmony = 0;
  let discord = 0;
  let sacrifice = 0;
  let knowledge = 0;

  // Relationship influence
  Object.values(relationships).forEach(rel => {
    if (rel.disposition > 50) harmony += rel.trust;
    else if (rel.disposition < -50) discord += Math.abs(rel.trust);
  });

  // Thread usage patterns
  if (signatureMechanic.unravel.totalThreadsUnraveled > 100) knowledge += 20;
  if (signatureMechanic.reweave.totalThreadsRewoven > 50) harmony += 15;
  if (stats.timesDied > 0) sacrifice += stats.timesDied * 5;

  // World state flags
  if (flags.healedLoom) harmony += 30;
  if (flags.destroyedLoom) discord += 30;
  if (flags.becameWeaver) knowledge += 25;
  if (flags.preservedThreads) harmony += 20;
  if (flags.consumedThreads) discord += 20;

  // Determine ending
  if (flags.architectMode && stats.timesDied > 0) return 'ending_permadeath';
  if (harmony >= 80 && knowledge >= 40) return 'ending_architect'; // True ending
  if (harmony >= 60) return 'ending_harmony'; // Restore ending
  if (discord >= 60) return 'ending_discord'; // Unravel ending
  if (knowledge >= 50) return 'ending_seeker'; // Knowledge ending
  if (sacrifice >= 30) return 'ending_sacrifice'; // Sacrifice ending
  return 'ending_wanderer'; // Neutral/wanderer ending
}

function getEndingData(endingId: string): EndingData {
  const endings: Record<string, EndingData> = {
    ending_architect: {
      title: 'THE ARCHITECT\'S DAWN',
      subtitle: 'You have become the Loom itself',
      color: 0xc84aff,
      particleColor: 0xc84aff,
      lines: [
        'The final thread slips through your fingers—not broken, but woven.',
        '',
        'Every choice, every unraveling, every reweaving led to this moment.',
        'The Loom does not judge. It remembers.',
        '',
        'You stand at the heart of reality, threads of countless lives glowing around you.',
        'The Wanderer\'s path. The Seeker\'s truth. The Guardian\'s sacrifice.',
        'All are yours now. All are one.',
        '',
        'The world breathes. Changed. Healed. Whole—yet bearing every scar.',
        'You are the Architect. The First Weaver. The Keeper of Threads.',
        '',
        'And when the next fracture comes... you will be ready.',
      ],
      stats: [
        { label: 'Ending', value: 'TRUE ENDING: Architect', color: 0xc84aff },
        { label: 'Harmony', value: 'Maximum', color: 0x4aff4a },
        { label: 'Knowledge', value: 'Maximum', color: 0x4a9eff },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Architect Difficulty', 'Thread Master Title', 'Concept Art Gallery'],
    },
    ending_harmony: {
      title: 'THE RESTORED WORLD',
      subtitle: 'Threads mended, hearts healed',
      color: 0x4aff4a,
      particleColor: 0x4aff4a,
      lines: [
        'The Loom pulses with gentle light. The fractures seal.',
        '',
        'You chose to mend what was broken. To see the threads between people,',
        'between moments, between choices and consequences—and to pull them taut.',
        '',
        'The regions stabilize. The Threadstorm calms. NPCs you helped rebuild their lives.',
        'Old wounds close. New growth sprouts from ancient roots.',
        '',
        'But the Loom still trembles at the edges. Some threads remain frayed.',
        'You cannot fix everything. Perhaps no one can.',
        '',
        'You rest, weary but fulfilled. The world turns on, a little brighter for your touch.',
        'And somewhere, a child pulls a loose thread from their sleeve...',
        '...and wonders what it might become.',
      ],
      stats: [
        { label: 'Ending', value: 'Restored World', color: 0x4aff4a },
        { label: 'Relationships Healed', value: '', color: 0xe8dcc8 },
        { label: 'Threads Rewoven', value: '', color: 0xc84aff },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Harmony Gallery', 'Restoration Title'],
    },
    ending_discord: {
      title: 'THE UNRAVELED TRUTH',
      subtitle: 'Some things must come apart to be understood',
      color: 0xff6b6b,
      particleColor: 0xff6b6b,
      lines: [
        'The Loom screams as you pull. Thread by thread, the world unwinds.',
        '',
        'You saw the lies woven into reality. The false histories. The manufactured destinies.',
        'You chose truth over comfort. Unraveling over preservation.',
        '',
        'Cities fall. Memories dissolve. The NPCs you knew become strangers',
        'in a story that never happened. Or perhaps... they become who they truly are.',
        '',
        'In the silence between threads, you hear it: the sound of reality breathing.',
        'Raw. Unfiltered. Terrifying. Beautiful.',
        '',
        'The world is not saved. It is revealed.',
        'And you walk forward into the white, carrying the scissors.',
      ],
      stats: [
        { label: 'Ending', value: 'Unraveled Truth', color: 0xff6b6b },
        { label: 'Threads Unraveled', value: '', color: 0xc84aff },
        { label: 'Truths Revealed', value: '', color: 0xffd74a },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Discord Gallery', 'Unraveler Title', 'Hidden Lore Entries'],
    },
    ending_seeker: {
      title: 'THE INFINITE LIBRARY',
      subtitle: 'Every thread a story. Every story a thread.',
      color: 0x4a9eff,
      particleColor: 0x4a9eff,
      lines: [
        'You did not mend the Loom. You did not break it.',
        '',
        'You READ it.',
        '',
        'Every thread a life. Every knot a choice. Every fray a consequence.',
        'You traced them all—back to the First Weave, forward to the Last Unraveling.',
        'The secrets of the regions. The hearts of the NPCs. The nature of Thread itself.',
        '',
        'Knowledge is not power. Knowledge is BURDEN.',
        'You carry the weight of every story ever woven.',
        'The Loom offers you its seat. You decline.',
        '',
        'There are other Looms. Other worlds. Other threads to follow.',
        'You step through the veil, notebook in hand,',
        'seeking the pattern behind the pattern.',
      ],
      stats: [
        { label: 'Ending', value: 'Seeker of Truth', color: 0x4a9eff },
        { label: 'Lore Entries Found', value: '', color: 0xe8dcc8 },
        { label: 'Resonance Peak', value: '', color: 0xc84aff },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Seeker Gallery', 'Lore Master Title', 'Developer Commentary'],
    },
    ending_sacrifice: {
      title: 'THE GUARDIAN\'S VOW',
      subtitle: 'Given so others may remain',
      color: 0xffd74a,
      particleColor: 0xffd74a,
      lines: [
        'The Loom demanded a thread. You gave your own.',
        '',
        'Not because you had to. Because you chose to.',
        '',
        'The fracture seals. The storm breaks. The world holds.',
        'Your friends—Mara, Old Thom, the Weaver\'s children—they live.',
        'They remember you in fragments. A kindness. A warning. A song half-heard.',
        '',
        'Your name is not in the histories. The Loom does not record sacrifices.',
        'But the threads you protected... they shimmer with a golden hue.',
        '',
        'Somewhere, a child pulls a golden thread from the air.',
        'It hums with warmth. With memory. With love.',
        '',
        'You are gone. But you are not forgotten.',
        'The Loom keeps one thread, just for you.',
      ],
      stats: [
        { label: 'Ending', value: 'Guardian\'s Sacrifice', color: 0xffd74a },
        { label: 'Lives Saved', value: '', color: 0x4aff4a },
        { label: 'Self Given', value: 'Yes', color: 0xc84aff },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Sacrifice Gallery', 'Guardian Title', 'Golden Thread Skin'],
    },
    ending_wanderer: {
      title: 'THE WANDERER\'S PATH',
      subtitle: 'The journey continues...',
      color: 0x8a7a9a,
      particleColor: 0x8a7a9a,
      lines: [
        'The Loom waits. The threads wait. You... move on.',
        '',
        'Perhaps you weren\'t ready. Perhaps there is no ready.',
        'Perhaps the world doesn\'t need saving—just witnessing.',
        '',
        'You walk the regions one last time. The Whispering Woods.',
        'The Crystal Caves. The Sunken City. The Ember Wastes.',
        'The Celestial Spire. Each changed. Each the same.',
        '',
        'Mara waves from her workshop. Old Thom nods from his bench.',
        'The Seer watches from her tower. The Guardian stands at the gate.',
        '',
        'You pull your cloak tight. Adjust your pack.',
        'There are other worlds. Other threads. Other stories.',
        '',
        'The Loom fades behind you. Ahead, the path unwinds.',
        'You walk.',
      ],
      stats: [
        { label: 'Ending', value: 'Wanderer\'s Path', color: 0x8a7a9a },
        { label: 'Regions Explored', value: '', color: 0xe8dcc8 },
        { label: 'Threads Touched', value: '', color: 0xc84aff },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['New Game+', 'Wanderer Gallery', 'Journey Title'],
    },
    ending_permadeath: {
      title: 'THE ARCHITECT\'S FALL',
      subtitle: 'Even masters can unravel',
      color: 0xff3333,
      particleColor: 0xff3333,
      lines: [
        'The thread snapped. The Loom shuddered. You fell.',
        '',
        'Permadeath. No second chances. No reweaving this mistake.',
        '',
        'Your journey ends here. In the Whispering Woods / Crystal Caves / Sunken City...',
        'The thread you pulled was one too many. The pattern collapsed.',
        '',
        'But look—your save file remains. A monument to the attempt.',
        'The regions you touched remember. The NPCs you met still speak your name.',
        '',
        'The Loom does not forget its weavers. Even the fallen ones.',
        '',
        'Will you begin again? The path is waiting.',
        'The threads are patient. They have all the time in the world.',
      ],
      stats: [
        { label: 'Ending', value: 'Permadeath', color: 0xff3333 },
        { label: 'Progress Lost', value: 'All', color: 0xff6b6b },
        { label: 'Furthest Region', value: '', color: 0xe8dcc8 },
        { label: 'Playtime', value: '', color: 0xe8dcc8 },
      ],
      unlocks: ['Architect Difficulty Unlocked (irony)', 'Fallen Weaver Title'],
    },
  };

  return endings[endingId] || endings.ending_wanderer;
}

function drawBackground(renderer: ReturnType<typeof getRenderer>): void {
  if (!endingContainer) return;

  const bg = new PIXI.Graphics();
  bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
  bg.fill({ color: 0x030305, alpha: 1 });
  endingContainer.addChild(bg);

  // Subtle gradient overlay
  const grad = new PIXI.Graphics();
  grad.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
  grad.fill({ color: endingData?.color || 0x8a7a9a, alpha: 0.02 });
  endingContainer.addChild(grad);
}

function drawEndingContent(renderer: ReturnType<typeof getRenderer>): void {
  if (!endingContainer || !endingData) return;

  const contentContainer = new PIXI.Container();
  contentContainer.name = 'endingContent';
  endingContainer.addChild(contentContainer);

  // Title
  const title = new PIXI.Text({
    text: endingData.title,
    style: { fontFamily: 'Georgia, serif', fontSize: 48, fontWeight: 'bold', fill: endingData.color, letterSpacing: 3, align: 'center' },
  });
  title.anchor.set(0.5);
  title.x = renderer.app.screen.width / 2;
  title.y = 100;
  title.alpha = 0;
  title.name = 'title';
  contentContainer.addChild(title);

  // Subtitle
  const subtitle = new PIXI.Text({
    text: endingData.subtitle,
    style: { fontFamily: 'Georgia, serif', fontSize: 20, fill: 0xc8b8e8, fontStyle: 'italic', align: 'center' },
  });
  subtitle.anchor.set(0.5);
  subtitle.x = renderer.app.screen.width / 2;
  subtitle.y = 165;
  subtitle.alpha = 0;
  subtitle.name = 'subtitle';
  contentContainer.addChild(subtitle);

  // Fade in title and subtitle
  animateFadeIn(title, 0, 1000);
  animateFadeIn(subtitle, 500, 1000);

  // Text lines container
  const linesContainer = new PIXI.Container();
  linesContainer.name = 'linesContainer';
  linesContainer.y = 240;
  contentContainer.addChild(linesContainer);

  // Continue hint (initially hidden)
  const continueHint = new PIXI.Text({
    text: 'Press any key to continue...',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x5a4a6a, align: 'center' },
  });
  continueHint.anchor.set(0.5);
  continueHint.x = renderer.app.screen.width / 2;
  continueHint.y = renderer.app.screen.height - 60;
  continueHint.alpha = 0;
  continueHint.name = 'continueHint';
  contentContainer.addChild(continueHint);
}

function animateFadeIn(obj: PIXI.DisplayObject, delay: number, duration: number): void {
  const startTime = Date.now() + delay;
  const animate = () => {
    const elapsed = Date.now() - startTime;
    if (elapsed < 0) {
      requestAnimationFrame(animate);
      return;
    }
    const progress = Math.min(elapsed / duration, 1);
    obj.alpha = progress;
    if (progress < 1) requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

function animatePhase0(): void {
  const content = endingContainer?.getChildByName('endingContent');
  if (!content) return;

  const title = content.getChildByName('title') as PIXI.Text;
  const subtitle = content.getChildByName('subtitle') as PIXI.Text;

  // Wait for fade in, then start text reveal
  setTimeout(() => {
    phase = 1;
    currentLine = 0;
    textProgress = 0;
    revealNextLine();
  }, 2000);
}

function revealNextLine(): void {
  if (!endingData || !endingContainer || !gameState) return;

  const linesContainer = endingContainer.getChildByName('endingContent')?.getChildByName('linesContainer') as PIXI.Container;
  if (!linesContainer) return;

  if (currentLine >= endingData.lines.length) return;

  const lineText = endingData.lines[currentLine];
  const text = new PIXI.Text({
    text: '',
    style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: 0xe8dcc8, lineHeight: 30, align: 'center', wordWrap: true, wordWrapWidth: (endingContainer as PIXI.Container).width * 0.8 },
  });
  text.anchor.set(0.5, 0);
  (text as PIXI.DisplayObject).x = (endingContainer as PIXI.Container).width / 2;
  text.y = currentLine * 36;
  text.name = `line_${currentLine}`;
  linesContainer.addChild(text);

  // Add spacing for empty lines
  if (lineText === '') {
    currentLine++;
    textProgress = 0;
    setTimeout(revealNextLine, 300);
    return;
  }
}

function updateTextReveal(): void {
  if (!endingData || !endingContainer || !gameState) return;

  const linesContainer = endingContainer.getChildByName('endingContent')?.getChildByName('linesContainer') as PIXI.Container;
  if (!linesContainer) return;

  const text = linesContainer.getChildByName(`line_${currentLine}`) as PIXI.Text;
  if (!text) return;

  const lineText = endingData.lines[currentLine];
  const visibleLength = Math.floor(textProgress);
  text.text = lineText.substring(0, visibleLength);

  if (visibleLength >= lineText.length) {
    currentLine++;
    textProgress = 0;
    setTimeout(revealNextLine, lineText === '' ? 100 : 500);
  }
}

function drawPhase2(): void {
  if (!endingContainer || !endingData || !gameState) return;

  const content = endingContainer.getChildByName('endingContent');
  if (!content) return;

  // Show continue hint
  const hint = content.getChildByName('continueHint') as PIXI.Text;
  if (hint) {
    hint.alpha = 1;
    // Pulse animation
    let pulseTime = 0;
    const animate = () => {
      pulseTime += 0.05;
      hint.alpha = 0.5 + Math.sin(pulseTime) * 0.5;
      if (phase === 2) requestAnimationFrame(animate);
    };
    animate();
  }

  // Stats panel
  const statsContainer = new PIXI.Container();
  statsContainer.name = 'statsContainer';
  statsContainer.y = endingContainer.height - 280;
  content.addChild(statsContainer);

  const panelWidth = 600;
  const panelX = (endingContainer.width - panelWidth) / 2;

  const bg = new PIXI.Graphics();
  bg.roundRect(panelX, 0, panelWidth, 220, 12);
  bg.fill({ color: 0x0a080f, alpha: 0.95 });
  bg.stroke({ color: endingData.color, width: 2, alpha: 0.5 });
  statsContainer.addChild(bg);

  // Fill stats with actual values
  const stats = endingData.stats.map(s => ({
    ...s,
    value: s.value || getStatValue(s.label),
  }));

  stats.forEach((stat, index) => {
    const y = 20 + index * 48;
    const label = new PIXI.Text({
      text: stat.label,
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, letterSpacing: 1 },
    });
    label.x = panelX + 40;
    label.y = y;
    statsContainer.addChild(label);

    const value = new PIXI.Text({
      text: stat.value.toString(),
      style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: stat.color || 0xe8dcc8, fontWeight: 'bold' },
    });
    value.x = panelX + 40;
    value.y = y + 20;
    statsContainer.addChild(value);
  });

  // Unlocks
  if (endingData.unlocks.length > 0) {
    const unlockY = 20 + stats.length * 48 + 10;
    const unlockLabel = new PIXI.Text({
      text: 'UNLOCKED:',
      style: { fontFamily: 'monospace', fontSize: 10, fill: 0xffd74a, letterSpacing: 2 },
    });
    unlockLabel.x = panelX + 40;
    unlockLabel.y = unlockY;
    statsContainer.addChild(unlockLabel);

    endingData.unlocks.forEach((unlock, i) => {
      const unlockText = new PIXI.Text({
        text: `• ${unlock}`,
        style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0xc8b8e8 },
      });
      unlockText.x = panelX + 60;
      unlockText.y = unlockY + 22 + i * 20;
      statsContainer.addChild(unlockText);
    });
  }

  // Setup input for continue
  setupContinueInput();
}

function getStatValue(label: string): string | number {
  if (!gameState) return '—';

  switch (label) {
    case 'Playtime': return formatPlaytime(gameState.stats.playtime);
    case 'Relationships Healed': return Object.values(gameState.relationships.npcs).filter(r => r.disposition > 50).length;
    case 'Threads Rewoven': return gameState.signatureMechanic.reweave.totalThreadsRewoven;
    case 'Threads Unraveled': return gameState.signatureMechanic.unravel.totalThreadsUnraveled;
    case 'Truths Revealed': return gameState.stats.loreEntriesFound;
    case 'Lore Entries Found': return gameState.stats.loreEntriesFound;
    case 'Resonance Peak': return gameState.signatureMechanic.resonance.maxReached;
    case 'Lives Saved': return gameState.stats.npcsSaved || 0;
    case 'Regions Explored': return Object.keys(gameState.worldState.regionProgress).length;
    case 'Threads Touched': return gameState.signatureMechanic.unravel.totalThreadsUnraveled + gameState.signatureMechanic.reweave.totalThreadsRewoven;
    case 'Furthest Region': return getFurthestRegion();
    default: return '—';
  }
}

function getFurthestRegion(): string {
  if (!gameState) return '—';
  const regions = ['whispering_woods', 'crystal_caves', 'sunken_city', 'ember_wastes', 'celestial_spire'];
  for (let i = regions.length - 1; i >= 0; i--) {
    if (gameState.worldState.regionProgress[regions[i]]?.completed) {
      return regions[i].replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    if (gameState.worldState.regionProgress[regions[i]]?.discovered) {
      return regions[i].replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
  }
  return 'Whispering Woods';
}

function formatPlaytime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function setupContinueInput(): void {
  inputUnsubscribers.push(on('input:action:confirm', onContinue));
  inputUnsubscribers.push(on('input:action:back', onContinue));
  inputUnsubscribers.push(on('input:keydown', onAnyKey));
  scene.inputUnsubscribers = inputUnsubscribers;
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onContinue(): void {
  if (phase !== 2) return;
  phase = 3;
  cleanupInput();
  transitionToCredits();
}

function onAnyKey(e: KeyboardEvent): void {
  if (phase === 2) {
    onContinue();
  }
}

function transitionToCredits(): void {
  // Fade out
  const content = endingContainer?.getChildByName('endingContent');
  if (content) {
    let alpha = 1;
    const fade = () => {
      alpha -= 0.02;
      content.alpha = alpha;
      if (alpha > 0) requestAnimationFrame(fade);
      else {
        emit('scene:switch', { scene: SceneType.CREDITS, data: { ending: currentEnding }, transition: Transitions.fade(1000) });
      }
    };
    fade();
  } else {
    emit('scene:switch', { scene: SceneType.CREDITS, data: { ending: currentEnding }, transition: Transitions.fade(1000) });
  }
}

function createParticleSystem(width: number, height: number, color: number): ParticleSystem {
  const container = new PIXI.Container();
  const particles: Particle[] = [];

  for (let i = 0; i < 50; i++) {
    const gfx = new PIXI.Graphics();
    gfx.circle(0, 0, 2 + Math.random() * 3);
    gfx.fill({ color, alpha: 0.3 + Math.random() * 0.4 });
    container.addChild(gfx);

    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.5,
      vy: -0.2 - Math.random() * 0.5,
      life: Math.random() * 10000,
      maxLife: 10000 + Math.random() * 20000,
      size: 2 + Math.random() * 3,
      color,
      graphic: gfx,
    });
  }

  return {
    container,
    particles,
    update(dt: number) {
      particles.forEach(p => {
        p.x += p.vx * dt * 60;
        p.y += p.vy * dt * 60;
        p.life -= dt * 1000;

        if (p.life <= 0 || p.y < -10) {
          p.x = Math.random() * width;
          p.y = height + 10;
          p.life = p.maxLife;
          p.vx = (Math.random() - 0.5) * 0.5;
          p.vy = -0.2 - Math.random() * 0.5;
        }

        const alpha = Math.max(0, p.life / p.maxLife) * 0.5;
        p.graphic.x = p.x;
        p.graphic.y = p.y;
        p.graphic.alpha = alpha;
      });
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}