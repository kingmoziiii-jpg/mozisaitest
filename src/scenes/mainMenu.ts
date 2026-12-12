/**
 * Main Menu Scene - Beautiful atmospheric menu with save slots, settings, credits
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getSaveManager } from '../core/save.js';
import { getInputManager } from '../core/input.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createMainMenuScene(): Scene {
  let menuIndex = 0;
  const menuItems = [
    { id: 'continue', label: 'Continue', action: () => continueGame() },
    { id: 'newGame', label: 'New Game', action: () => newGame() },
    { id: 'loadGame', label: 'Load Game', action: () => loadGame() },
    { id: 'settings', label: 'Settings', action: () => settings() },
    { id: 'credits', label: 'Credits', action: () => credits() },
    { id: 'quit', label: 'Quit', action: () => quit() },
  ];
  let particles: Particle[] = [];
  let time = 0;

  const scene: Scene = {
    type: SceneType.MAIN_MENU,
    blocksLower: true,
    rendersOverLower: false,
    transparent: false,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      const container = new PIXI.Container();
      renderer.addToLayer(RenderLayer.UI, container);

      // Create background
      createBackground(renderer, container);

      // Create menu UI
      createMenuUI(renderer, container);

      // Create particles
      createParticles(renderer, container);

      // Setup input
      setupInput();

      // Check for continue availability
      updateContinueAvailability();
    },

    update(dt: number) {
      time += dt;
      updateParticles(dt);
      updateBackground(dt);
    },

    render(dt: number) {
      // Render handled by PixiJS
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) {
        renderer.clearLayer(RenderLayer.UI);
      }
      cleanupInput();
    },
  };

  return scene;
}

function createBackground(renderer: ReturnType<typeof getRenderer>, container: PIXI.Container): void {
  // Dark atmospheric background
  const bg = new PIXI.Graphics();
  bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);

  // Create gradient-like effect with multiple rects
  const colors = [0x0a0a12, 0x120a1a, 0x0a121a, 0x1a0a12];
  const steps = 20;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const nextT = (i + 1) / steps;
    const color = colors[Math.floor(t * colors.length)];
    bg.rect(0, renderer.app.screen.height * t, renderer.app.screen.width, renderer.app.screen.height * (nextT - t) + 2);
    bg.fill(color);
  }
  container.addChild(bg);

  // Add subtle animated glow orbs
  for (let i = 0; i < 5; i++) {
    const orb = new PIXI.Graphics();
    orb.circle(0, 0, 200 + Math.random() * 300);
    orb.fill({ color: [0x4a9eff, 0xff6b4a, 0x4aff6b, 0xffd74a, 0xc84aff][i], alpha: 0.03 });
    orb.x = Math.random() * renderer.app.screen.width;
    orb.y = Math.random() * renderer.app.screen.height;
    orb.name = `orb_${i}`;
    container.addChild(orb);
  }

  // Title text
  const title = new PIXI.Text({
    text: 'A PERFECT WORLD',
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 64,
      fontWeight: 'bold',
      fill: 0xe8dcc8,
      align: 'center',
      stroke: { color: 0x0a0a12, width: 4 },
    },
  });
  title.anchor.set(0.5);
  title.x = renderer.app.screen.width / 2;
  title.y = 120;
  title.name = 'title';
  container.addChild(title);

  // Subtitle
  const subtitle = new PIXI.Text({
    text: '"Every thread tells a story. Every choice weaves the world."',
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 18,
      fill: 0x8a7a6a,
      align: 'center',
      fontStyle: 'italic',
    },
  });
  subtitle.anchor.set(0.5);
  subtitle.x = renderer.app.screen.width / 2;
  subtitle.y = title.y + 70;
  subtitle.name = 'subtitle';
  container.addChild(subtitle);

  // Version
  const version = new PIXI.Text({
    text: `Version ${import.meta.env.GAME_VERSION || '1.0.0'}`,
    style: {
      fontFamily: 'monospace',
      fontSize: 12,
      fill: 0x4a3a2a,
    },
  });
  version.anchor.set(1, 0);
  version.x = renderer.app.screen.width - 20;
  version.y = 20;
  version.name = 'version';
  container.addChild(version);
}

function createMenuUI(renderer: ReturnType<typeof getRenderer>, container: PIXI.Container): void {
  const menuContainer = new PIXI.Container();
  menuContainer.name = 'menuContainer';
  menuContainer.x = renderer.app.screen.width / 2;
  menuContainer.y = renderer.app.screen.height / 2 + 20;
  container.addChild(menuContainer);

  const itemHeight = 56;
  const startY = -(menuItems.length - 1) * itemHeight / 2;

  menuItems.forEach((item, index) => {
    const y = startY + index * itemHeight;

    // Item background (for hover)
    const bg = new PIXI.Graphics();
    bg.roundRect(-180, y - 20, 360, 44, 8);
    bg.fill({ color: 0x1a1a2e, alpha: 0 });
    bg.name = `bg_${item.id}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    menuContainer.addChild(bg);

    // Item text
    const text = new PIXI.Text({
      text: item.label,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 24,
        fill: 0xc8b8a8,
        align: 'center',
      },
    });
    text.anchor.set(0.5);
    text.x = 0;
    text.y = y;
    text.name = `text_${item.id}`;
    menuContainer.addChild(text);

    // Selection indicator
    const indicator = new PIXI.Graphics();
    indicator.circle(-200, y, 6);
    indicator.fill(0x4a9eff);
    indicator.alpha = 0;
    indicator.name = `indicator_${item.id}`;
    menuContainer.addChild(indicator);

    // Hover handlers
    bg.on('pointerover', () => {
      menuIndex = index;
      updateSelection(menuContainer);
    });
    bg.on('pointerdown', () => {
      item.action();
    });
  });

  // Keyboard hint
  const hint = new PIXI.Text({
    text: '↑↓ Navigate  •  Enter Select  •  Esc Back',
    style: {
      fontFamily: 'monospace',
      fontSize: 12,
      fill: 0x5a4a3a,
      align: 'center',
    },
  });
  hint.anchor.set(0.5);
  hint.x = 0;
  hint.y = startY + menuItems.length * itemHeight + 40;
  hint.name = 'hint';
  menuContainer.addChild(hint);

  updateSelection(menuContainer);
}

function updateSelection(menuContainer: PIXI.Container): void {
  menuItems.forEach((item, index) => {
    const bg = menuContainer.getChildByName(`bg_${item.id}`) as PIXI.Graphics;
    const text = menuContainer.getChildByName(`text_${item.id}`) as PIXI.Text;
    const indicator = menuContainer.getChildByName(`indicator_${item.id}`) as PIXI.Graphics;

    if (index === menuIndex) {
      if (bg) {
        bg.clear();
        bg.roundRect(-180, (index * 56) - 200, 360, 44, 8);
        bg.fill({ color: 0x4a9eff, alpha: 0.2 });
      }
      if (text) text.style.fill = 0x4a9eff;
      if (indicator) indicator.alpha = 1;
    } else {
      if (bg) {
        bg.clear();
        bg.roundRect(-180, (index * 56) - 200, 360, 44, 8);
        bg.fill({ color: 0x1a1a2e, alpha: 0 });
      }
      if (text) text.style.fill = 0xc8b8a8;
      if (indicator) indicator.alpha = 0;
    }
  });

  // Check continue availability
  const continueText = menuContainer.getChildByName('text_continue') as PIXI.Text;
  const continueBg = menuContainer.getChildByName('bg_continue') as PIXI.Graphics;
  if (continueText) {
    const hasSave = getSaveManager().hasSave('slot1') || getSaveManager().hasSave(AUTOSAVE_SLOT);
    continueText.style.fill = hasSave ? (menuIndex === 0 ? 0x4a9eff : 0xc8b8a8) : 0x5a4a3a;
    if (continueBg) continueBg.eventMode = hasSave ? 'static' : 'none';
  }
}

function createParticles(renderer: ReturnType<typeof getRenderer>, container: PIXI.Container): void {
  for (let i = 0; i < 50; i++) {
    particles.push({
      x: Math.random() * renderer.app.screen.width,
      y: Math.random() * renderer.app.screen.height,
      vx: (Math.random() - 0.5) * 10,
      vy: (Math.random() - 0.5) * 10 - 5,
      size: Math.random() * 2 + 1,
      alpha: Math.random() * 0.5 + 0.1,
      color: [0x4a9eff, 0xff6b4a, 0x4aff6b, 0xffd74a, 0xc84aff][Math.floor(Math.random() * 5)],
      life: Math.random() * 100,
    });
  }
}

function updateParticles(dt: number): void {
  const renderer = getRenderer();
  if (!renderer) return;

  const container = renderer.getLayer(RenderLayer.UI)?.getChildByName('menuContainer');
  if (!container) return;

  // Particles are rendered as graphics - simplified for now
}

function updateBackground(dt: number): void {
  const renderer = getRenderer();
  if (!renderer) return;

  const container = renderer.getLayer(RenderLayer.UI);
  if (!container) return;

  // Animate orbs
  for (let i = 0; i < 5; i++) {
    const orb = container.getChildByName(`orb_${i}`);
    if (orb) {
      orb.x += Math.sin(time * 0.5 + i) * 0.3;
      orb.y += Math.cos(time * 0.3 + i) * 0.2;
    }
  }

  // Subtle title animation
  const title = container.getChildByName('title') as PIXI.Text;
  if (title) {
    title.y = 120 + Math.sin(time * 0.5) * 3;
  }
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  const input = getInputManager();
  if (!input) return;

  inputUnsubscribers = [
    on('input:action:menuUp', onMenuUp),
    on('input:action:menuDown', onMenuDown),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onMenuUp(): void {
  menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length;
  updateSelection(getRenderer()!.getLayer(RenderLayer.UI)!.getChildByName('menuContainer') as PIXI.Container);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onMenuDown(): void {
  menuIndex = (menuIndex + 1) % menuItems.length;
  updateSelection(getRenderer()!.getLayer(RenderLayer.UI)!.getChildByName('menuContainer') as PIXI.Container);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onConfirm(): void {
  const item = menuItems[menuIndex];
  if (item.action) item.action();
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onBack(): void {
  // On main menu, back does nothing (or could quit)
}

function updateContinueAvailability(): void {
  // Handled in updateSelection
}

function continueGame(): void {
  const saveManager = getSaveManager();
  let save = saveManager.load('slot1');
  if (!save) save = saveManager.load(AUTOSAVE_SLOT);
  if (save) {
    emit('game:loadSave', { save });
  }
}

function newGame(): void {
  emit('scene:push', { scene: SceneType.NEW_GAME, transition: Transitions.fade(300) });
}

function loadGame(): void {
  emit('scene:push', { scene: SceneType.LOAD_GAME, transition: Transitions.fade(300) });
}

function settings(): void {
  emit('scene:push', { scene: SceneType.SETTINGS, transition: Transitions.fade(300) });
}

function credits(): void {
  emit('scene:push', { scene: SceneType.CREDITS, transition: Transitions.fade(300) });
}

function quit(): void {
  if (confirm('Quit A Perfect World?')) {
    window.close();
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: number;
  life: number;
}