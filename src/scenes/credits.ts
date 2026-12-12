/**
 * Credits Scene - Rolling credits with ending-specific content
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { emit, on, EventUnsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createCreditsScene(endingId?: string): Scene {
  // Store ending ID via closure - this is the key pattern
  const _id: string | undefined = endingId;

  let creditsContainer: PIXI.Container | null = null;
  let scrollY = 0;
  let scrollSpeed = 30;
  let creditsContent: PIXI.Container | null = null;
  let isScrolling = true;
  let showReturnHint = false;
  let particleSystem: ParticleSystemImpl | null = null;
  let inputUnsubscribers: Unsubscribe[] = [];

  const renderer = () => getRenderer();

  // Get ending-specific colors
  const getEndingColor = (): number => {
    const colors: Record<string, number> = {
      ending_architect: 0xc84aff,
      ending_harmony: 0x4aff4a,
      ending_discord: 0xff6b6b,
      ending_seeker: 0x4a9eff,
      ending_sacrifice: 0xffd74a,
      ending_wanderer: 0x8a7a9a,
      ending_permadeath: 0xff3333,
    };
    return colors[_id || 'ending_wanderer'] || 0x8a7a9a;
  };

  const getEndingSymbol = (): string => {
    const symbols: Record<string, string> = {
      ending_architect: '⟡',
      ending_harmony: '✦',
      ending_discord: '✧',
      ending_seeker: '◆',
      ending_sacrifice: '♥',
      ending_wanderer: '⌂',
      ending_permadeath: '✝',
    };
    return symbols[_id || 'ending_wanderer'] || '⌂';
  };

  const getEndingName = (): string => {
    const names: Record<string, string> = {
      ending_architect: 'TRUE ENDING: The Architect\'s Dawn',
      ending_harmony: 'Ending: The Restored World',
      ending_discord: 'Ending: The Unraveled Truth',
      ending_seeker: 'Ending: The Infinite Library',
      ending_sacrifice: 'Ending: The Guardian\'s Vow',
      ending_wanderer: 'Ending: The Wanderer\'s Path',
      ending_permadeath: 'Ending: The Architect\'s Fall',
    };
    return names[_id || 'ending_wanderer'] || 'Ending: The Wanderer\'s Path';
  };

  const getEndingDisplayTitle = (): string => {
    const titles: Record<string, string> = {
      ending_architect: 'FOR THE ARCHITECT',
      ending_harmony: 'FOR THE HEALER',
      ending_discord: 'FOR THE UNRAISER',
      ending_seeker: 'FOR THE SEEKER',
      ending_sacrifice: 'FOR THE GUARDIAN',
      ending_wanderer: 'FOR THE JOURNEY',
      ending_permadeath: 'FOR THE FALLEN',
    };
    return titles[_id || 'ending_wanderer'] || 'FOR THE JOURNEY';
  };

  const scene: Scene = {
    type: SceneType.CREDITS,
    blocksLower: true,
    rendersOverLower: false,
    transparent: false,
    inputUnsubscribers: [],

    async init() {
      const r = renderer();
      if (!r) return;

      creditsContainer = new PIXI.Container();
      r.addToLayer(RenderLayer.WORLD, creditsContainer);
      r.clearLayer(RenderLayer.WORLD);

      // Background
      drawBackground();

      // Particle system
      particleSystem = new ParticleSystemImpl(r.app.screen.width, r.app.screen.height, getEndingColor());
      creditsContainer.addChild(particleSystem.container);

      // Build credits content
      creditsContent = buildCreditsContent();
      creditsContent.y = r.app.screen.height + 50;
      creditsContainer.addChild(creditsContent);

      scrollY = creditsContent.y;

      // Start scroll after delay
      setTimeout(() => {
        isScrolling = true;
      }, 1500);

      setupInput();
    },

    update(dt: number) {
      if (particleSystem) particleSystem.update(dt);

      if (isScrolling && creditsContent) {
        scrollY -= scrollSpeed * dt;
        creditsContent.y = scrollY;

        // Check if credits have finished scrolling
        if (scrollY < -creditsContent.height - 100) {
          isScrolling = false;
          showReturnHint = true;
          showReturnPrompt();
        }
      }
    },

    destroy() {
      const r = renderer();
      if (r) r.clearLayer(RenderLayer.WORLD);
      if (particleSystem) particleSystem.destroy();
      cleanupInput();
    },
  };

  // All functions defined here have access to closure variables
  function drawBackground(): void {
    const r = getRenderer();
    if (!creditsContainer || !r) return;

    const color = getEndingColor();

    const bg = new PIXI.Graphics();
    bg.rect(0, 0, r.app.screen.width, r.app.screen.height);
    bg.fill({ color: 0x030305, alpha: 1 });
    creditsContainer.addChild(bg);

    // Subtle color tint at top and bottom
    const topGrad = new PIXI.Graphics();
    topGrad.rect(0, 0, r.app.screen.width, 300);
    topGrad.fill({ color, alpha: 0.03 });
    creditsContainer.addChild(topGrad);

    const bottomGrad = new PIXI.Graphics();
    bottomGrad.rect(0, 0, r.app.screen.width, 300);
    bottomGrad.y = r.app.screen.height - 300;
    bottomGrad.fill({ color, alpha: 0.03 });
    creditsContainer.addChild(bottomGrad);

    // Central symbol
    const symbol = new PIXI.Text({
      text: getEndingSymbol(),
      style: { fontSize: 120, fill: color, alpha: 0.05 },
    });
    symbol.anchor.set(0.5);
    symbol.x = r.app.screen.width / 2;
    symbol.y = r.app.screen.height / 2;
    creditsContainer.addChild(symbol);
  }

  function buildCreditsContent(): PIXI.Container {
    const container = new PIXI.Container();
    const color = getEndingColor();
    let y = 0;

    // Helper to add text
    const addText = (text: string, style: Partial<PIXI.TextStyle> = {}, spacing: number = 10): void => {
      const t = new PIXI.Text({
        text,
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 20,
          fill: 0xe8dcc8,
          align: 'center',
          wordWrap: true,
          wordWrapWidth: 800,
          ...style,
        },
      });
      t.anchor.set(0.5, 0);
      t.x = 0;
      t.y = y;
      container.addChild(t);
      y += t.height + spacing;
    };

    const addHeading = (text: string, spacing: number = 20): void => {
      addText(text, { fontSize: 28, fontWeight: 'bold', fill: color, letterSpacing: 2 }, spacing);
    };

    const addSection = (text: string, spacing: number = 8): void => {
      addText(text, { fontSize: 16, fill: 0xa898b8 }, spacing);
    };

    const addDivider = (spacing: number = 30): void => {
      y += spacing;
      const line = new PIXI.Graphics();
      line.moveTo(-100, 0);
      line.lineTo(100, 0);
      line.stroke({ color, width: 1, alpha: 0.3 });
      line.x = 0;
      line.y = y;
      container.addChild(line);
      y += spacing;
    };

    // Game title
    addText('A PERFECT WORLD', { fontSize: 42, fontWeight: 'bold', fill: color, letterSpacing: 4 }, 5);
    addText('A journey through threads and choices', { fontSize: 16, fill: 0x8a7a9a, fontStyle: 'italic' }, 40);

    // Ending achieved
    addText(getEndingName(), { fontSize: 22, fill: color, fontWeight: 'bold' }, 40);

    addDivider();

    // Core Team
    addHeading('CORE TEAM');
    addSection('Game Design, Programming, Writing');
    addSection('Art Direction, Systems Design');
    addSection('Audio Design, Procedural Generation');
    addSection('QA, Playtesting, Accessibility Consulting');

    addDivider();

    // Thanks
    addHeading('SPECIAL THANKS');
    addSection('To every player who pulls a thread');
    addSection('And wonders what it might become');
    addSection('');
    addSection('To the weavers who came before');
    addSection('And those who will come after');
    addSection('');
    addSection('The Loom remembers all hands');

    addDivider();

    // Technologies
    addHeading('BUILT WITH');
    addSection('TypeScript • Vite • PixiJS v8');
    addSection('Tone.js • Mulberry32 RNG');
    addSection('Playwright • Vitest • ESLint');
    addSection('');
    addSection('Made with patience, coffee, and');
    addSection('an unhealthy obsession with threads');

    addDivider();

    // Ending-specific content
    addHeading(getEndingDisplayTitle(), 20);

    addEndingSpecificContent(container, y);

    addDivider(40);

    // Final message
    addText('Thank you for playing.', { fontSize: 24, fill: color, fontWeight: 'bold' }, 20);
    addText('The threads never truly end.', { fontSize: 16, fill: 0xa898b8, fontStyle: 'italic' }, 10);
    addText('—', { fontSize: 16, fill: 0x6a5a7a }, 10);
    addText('See you in the next weave.', { fontSize: 16, fill: 0x8a7a9a }, 60);

    // Secret message for Architect ending
    if (_id === 'ending_architect') {
      addDivider(20);
      addLine('[REDACTED]', container, y + 20);
    }

    // Set container dimensions
    container.width = 800;
    container.height = y + 200;

    return container;
  }

  function addLine(text: string, container: PIXI.Container, currentY: number): number {
    const color = getEndingColor();
    const t = new PIXI.Text({
      text,
      style: { fontFamily: 'monospace', fontSize: 14, fill: color, alpha: 0.3, letterSpacing: 4 },
    });
    t.anchor.set(0.5, 0);
    t.x = 0;
    t.y = currentY;
    container.addChild(t);
    return currentY + 30;
  }

  function addEndingSpecificContent(container: PIXI.Container, currentY: number): number {
    const color = getEndingColor();
    let y = currentY;

    const addEndingLine = (text: string, style: Partial<PIXI.TextStyle> = {}, offsetY: number = 0): number => {
      const t = new PIXI.Text({
        text,
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xc8b8e8, align: 'center', wordWrap: true, wordWrapWidth: 800, ...style },
      });
      t.anchor.set(0.5, 0);
      t.x = 0;
      t.y = y + offsetY;
      container.addChild(t);
      return y + t.height + 8;
    };

    switch (_id) {
      case 'ending_architect':
        y = addEndingLine('You have earned the title: FIRST WEAVER', { fontWeight: 'bold', fill: color });
        y = addEndingLine('');
        y = addEndingLine('New Game+ unlocked with Architect difficulty.');
        y = addEndingLine('All thread skills available from start.');
        y = addEndingLine('Concept art gallery unlocked in Extras.');
        y = addEndingLine('Developer commentary mode available.');
        y = addEndingLine('');
        y = addEndingLine('The Loom awaits your return, Architect.');
        break;
      case 'ending_harmony':
        y = addEndingLine('You chose to mend. The world thanks you.');
        y = addEndingLine('');
        y = addEndingLine('Restoration gallery unlocked.');
        y = addEndingLine('Harmony title available on profile.');
        y = addEndingLine('New Game+ with retained relationships.');
        break;
      case 'ending_discord':
        y = addEndingLine('You chose to unravel. The truth is bare.');
        y = addEndingLine('');
        y = addEndingLine('Unraveler gallery unlocked.');
        y = addEndingLine('Hidden lore entries revealed in Journal.');
        y = addEndingLine('Discord title available on profile.');
        y = addEndingLine('New Game+ with Thread Sense from start.');
        break;
      case 'ending_seeker':
        y = addEndingLine('You chose to read. The burden is yours.');
        y = addEndingLine('');
        y = addEndingLine('Lore Master gallery unlocked.');
        y = addEndingLine('Developer commentary mode available.');
        y = addEndingLine('Seeker title available on profile.');
        y = addEndingLine('New Game+ with max Resonance start.');
        break;
      case 'ending_sacrifice':
        y = addEndingLine('You gave yourself. The threads remember.');
        y = addEndingLine('');
        y = addEndingLine('Guardian gallery unlocked.');
        y = addEndingLine('Golden Thread cosmetic unlocked.');
        y = addEndingLine('Sacrifice title available on profile.');
        y = addEndingLine('New Game+ with one golden thread.');
        break;
      case 'ending_wanderer':
        y = addEndingLine('You chose to walk. The path continues.');
        y = addEndingLine('');
        y = addEndingLine('Wanderer gallery unlocked.');
        y = addEndingLine('Journey title available on profile.');
        y = addEndingLine('New Game+ with all map locations revealed.');
        break;
      case 'ending_permadeath':
        y = addEndingLine('You fell. But the attempt was recorded.');
        y = addEndingLine('');
        y = addEndingLine('Fallen Weaver title unlocked (irony).');
        y = addEndingLine('Architect difficulty now available.');
        y = addEndingLine('Your save file remains as a monument.');
        y = addEndingLine('');
        y = addEndingLine('The threads are patient. Try again?');
        break;
    }

    return y;
  }

  function showReturnPrompt(): void {
    if (!creditsContainer || !creditsContent) return;

    const hint = new PIXI.Text({
      text: 'Press any key to return to menu',
      style: { fontFamily: 'monospace', fontSize: 14, fill: 0x6a5a7a, align: 'center' },
    });
    hint.anchor.set(0.5);
    hint.x = 400; // half of 800 width
    hint.y = creditsContent.height - 80;
    hint.alpha = 0;
    hint.name = 'returnHint';
    creditsContainer.addChild(hint);

    // Fade in and pulse
    let pulseTimer = 0;
    const animate = () => {
      if (!hint || hint.destroyed) return;
      pulseTimer += 0.05;
      const targetAlpha = 0.5 + Math.sin(pulseTimer) * 0.5;
      hint.alpha += (targetAlpha - hint.alpha) * 0.1;
      if (showReturnHint) requestAnimationFrame(animate);
    };
    animate();
  }

  function setupInput(): void {
    inputUnsubscribers.push(on('input:action:confirm', onReturn) as EventUnsubscribe);
    inputUnsubscribers.push(on('input:action:back', onReturn) as EventUnsubscribe);
    inputUnsubscribers.push(on('input:keydown', onAnyKey) as EventUnsubscribe);
    scene.inputUnsubscribers = inputUnsubscribers;
  }

  function cleanupInput(): void {
    inputUnsubscribers.forEach(unsub => unsub());
    inputUnsubscribers = [];
    scene.inputUnsubscribers = [];
  }

  function onReturn(): void {
    if (showReturnHint) {
      returnToMenu();
    } else {
      // Speed up scrolling
      scrollSpeed = 200;
    }
  }

  function onAnyKey(): void {
    if (showReturnHint) {
      returnToMenu();
    } else {
      scrollSpeed = 200;
    }
  }

  function returnToMenu(): void {
    isScrolling = false;
    showReturnHint = false;
    cleanupInput();

    // Clear save if permadeath
    if (_id === 'ending_permadeath') {
      const state = getGameState();
      if (state.flags.architectMode && state.stats.timesDied > 0) {
        // Save is already cleared on death, but ensure
        emit('save:clear', { slot: 'autosave' });
      }
    }

    emit('scene:switch', { scene: SceneType.MAIN_MENU, transition: Transitions.fade(1000) });
    emit('ui:sfx', { id: 'menu_confirm' });
  }

  return scene;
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

class ParticleSystemImpl {
  container: PIXI.Container;
  particles: Particle[];
  width: number;
  height: number;
  color: number;

  constructor(width: number, height: number, color: number) {
    this.container = new PIXI.Container();
    this.particles = [];
    this.width = width;
    this.height = height;
    this.color = color;
    this.init();
  }

  init(): void {
    for (let i = 0; i < 40; i++) {
      const gfx = new PIXI.Graphics();
      const size = 1.5 + Math.random() * 2.5;
      gfx.circle(0, 0, size);
      gfx.fill({ color: this.color, alpha: 0.2 + Math.random() * 0.3 });
      this.container.addChild(gfx);

      this.particles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -0.1 - Math.random() * 0.3,
        life: Math.random() * 15000,
        maxLife: 15000 + Math.random() * 30000,
        size,
        color: this.color,
        graphic: gfx,
      });
    }
  }

  update(dt: number): void {
    this.particles.forEach(p => {
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.life -= dt * 1000;

      if (p.life <= 0 || p.y < -10) {
        p.x = Math.random() * this.width;
        p.y = this.height + 10;
        p.life = p.maxLife;
        p.vx = (Math.random() - 0.5) * 0.3;
        p.vy = -0.1 - Math.random() * 0.3;
      }

      const alpha = Math.max(0, p.life / p.maxLife) * 0.4;
      p.graphic.x = p.x;
      p.graphic.y = p.y;
      p.graphic.alpha = alpha;
    });
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}