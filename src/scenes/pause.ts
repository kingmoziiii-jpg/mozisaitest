/**
 * Pause Scene - Overlay menu during gameplay
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getSaveManager } from '../core/save.js';
import { getInputManager } from '../core/input.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createPauseScene(): Scene {
  let menuIndex = 0;
  const menuItems = [
    { id: 'resume', label: 'Resume', action: () => resume() },
    { id: 'save', label: 'Save Game', action: () => saveGame() },
    { id: 'load', label: 'Load Game', action: () => loadGame() },
    { id: 'settings', label: 'Settings', action: () => settings() },
    { id: 'mainMenu', label: 'Main Menu', action: () => mainMenu() },
    { id: 'quit', label: 'Quit to Desktop', action: () => quit() },
  ];

  const scene: Scene = {
    type: SceneType.PAUSED,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      const container = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, container);

      // Semi-transparent background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x000000, alpha: 0.7 });
      bg.name = 'pauseBg';
      bg.eventMode = 'static';
      container.addChild(bg);

      // Paused title
      const title = new PIXI.Text({
        text: 'PAUSED',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 48,
          fontWeight: 'bold',
          fill: 0xe8dcc8,
          align: 'center',
          stroke: { color: 0x0a0a12, width: 4 },
        },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = 150;
      title.name = 'title';
      container.addChild(title);

      // Playtime
      const state = getGameState();
      const playtime = state.saveManager.getPlaytime();
      const hours = Math.floor(playtime / 3600000);
      const minutes = Math.floor((playtime % 3600000) / 60000);

      const timeText = new PIXI.Text({
        text: `Playtime: ${hours}h ${minutes}m`,
        style: {
          fontFamily: 'monospace',
          fontSize: 14,
          fill: 0x8a7a6a,
          align: 'center',
        },
      });
      timeText.anchor.set(0.5);
      timeText.x = renderer.app.screen.width / 2;
      timeText.y = title.y + 60;
      timeText.name = 'timeText';
      container.addChild(timeText);

      // Region
      const regionText = new PIXI.Text({
        text: `Region: ${state.world.currentRegion}`,
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 16,
          fill: 0xc8b8a8,
          align: 'center',
        },
      });
      regionText.anchor.set(0.5);
      regionText.x = renderer.app.screen.width / 2;
      regionText.y = timeText.y + 30;
      regionText.name = 'regionText';
      container.addChild(regionText);

      // Menu container
      const menuContainer = new PIXI.Container();
      menuContainer.name = 'menuContainer';
      menuContainer.x = renderer.app.screen.width / 2;
      menuContainer.y = renderer.app.screen.height / 2 + 50;
      container.addChild(menuContainer);

      const itemHeight = 56;
      const startY = -(menuItems.length - 1) * itemHeight / 2;

      menuItems.forEach((item, index) => {
        const y = startY + index * itemHeight;

        const bg = new PIXI.Graphics();
        bg.roundRect(-180, y - 20, 360, 44, 8);
        bg.fill({ color: 0x1a1a2e, alpha: 0 });
        bg.name = `bg_${item.id}`;
        bg.eventMode = 'static';
        bg.cursor = 'pointer';
        menuContainer.addChild(bg);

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

        const indicator = new PIXI.Graphics();
        indicator.circle(-200, y, 6);
        indicator.fill(0x4a9eff);
        indicator.alpha = 0;
        indicator.name = `indicator_${item.id}`;
        menuContainer.addChild(indicator);

        bg.on('pointerover', () => {
          menuIndex = index;
          updateSelection(menuContainer);
        });
        bg.on('pointerdown', () => {
          item.action();
        });
      });

      // Hint
      const hint = new PIXI.Text({
        text: '↑↓ Navigate  •  Enter Select  •  Esc Resume',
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
      setupInput();
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) {
        renderer.clearLayer(RenderLayer.OVERLAY);
      }
      cleanupInput();
    },
  };

  return scene;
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
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  inputUnsubscribers = [
    on('input:action:menuUp', onMenuUp),
    on('input:action:menuDown', onMenuDown),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
    on('input:action:pause', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onMenuUp(): void {
  menuIndex = (menuIndex - 1 + menuItems.length) % menuItems.length;
  updateSelection(getRenderer()!.getLayer(RenderLayer.OVERLAY)!.getChildByName('menuContainer') as PIXI.Container);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onMenuDown(): void {
  menuIndex = (menuIndex + 1) % menuItems.length;
  updateSelection(getRenderer()!.getLayer(RenderLayer.OVERLAY)!.getChildByName('menuContainer') as PIXI.Container);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onConfirm(): void {
  const item = menuItems[menuIndex];
  if (item.action) item.action();
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onBack(): void {
  resume();
}

function resume(): void {
  emit('game:resume');
}

function saveGame(): void {
  const state = getGameState();
  // Quick save to slot 1
  const saveManager = getSaveManager();
  saveManager.save('slot1', 'manual', serializeGameState(state));
  emit('ui:notification', { message: 'Game saved to Slot 1', type: 'success' });
}

function loadGame(): void {
  emit('scene:push', { scene: SceneType.LOAD_GAME, transition: Transitions.fade(200) });
}

function settings(): void {
  emit('scene:push', { scene: SceneType.SETTINGS, transition: Transitions.fade(200) });
}

function mainMenu(): void {
  if (confirm('Return to main menu? Unsaved progress will be lost.')) {
    const state = getGameState();
    state.saveManager.stopAutosave();
    state.saveManager.pausePlaytime();
    emit('scene:clear', { transition: Transitions.fade(500) });
    emit('scene:push', { scene: SceneType.MAIN_MENU, transition: Transitions.fade(500) });
    emit('audio:stopMusic', { fadeOut: 1000 });
  }
}

function quit(): void {
  if (confirm('Quit to desktop?')) {
    const state = getGameState();
    state.saveManager.stopAutosave();
    state.saveManager.pausePlaytime();
    state.saveManager.save(AUTOSAVE_SLOT, 'auto', serializeGameState(state));
    window.close();
  }
}

function serializeGameState(state: any): any {
  return {
    player: state.player,
    world: state.world,
    quests: state.quests,
    inventory: state.inventory,
    relationships: state.relationships,
    abilities: state.abilities,
    signatureMechanic: state.signatureMechanic,
    rng: { seed: state.rng.seed, state: state.rng.serialize() },
    camera: {
      x: state.renderer.camera.x,
      y: state.renderer.camera.y,
      zoom: state.renderer.camera.zoom,
      rotation: state.renderer.camera.rotation,
    },
    settings: { debugMode: state.debugMode },
    flags: {},
    variables: {},
    discovered: {
      regions: state.world.discoveredRegions,
      secrets: [],
      recipes: [],
      songs: [],
      lore: [],
    },
  };
}