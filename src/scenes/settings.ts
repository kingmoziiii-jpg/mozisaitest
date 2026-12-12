/**
 * Settings Scene - Video, audio, controls, accessibility, gameplay options
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

export function createSettingsScene(): Scene {
  let currentTab = 0;
  const tabs = ['Video', 'Audio', 'Controls', 'Accessibility', 'Gameplay', 'Language'];
  let selectedOption = 0;
  let settingsContainer: PIXI.Container | null = null;
  let optionsList: PIXI.Container | null = null;
  let settings: any = {};

  const scene: Scene = {
    type: SceneType.SETTINGS,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      // Load current settings
      settings = loadSettings();

      settingsContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, settingsContainer);

      // Background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x0a0a12, alpha: 0.95 });
      settingsContainer.addChild(bg);

      // Panel
      const panelWidth = 900;
      const panelHeight = 650;
      const panelX = (renderer.app.screen.width - panelWidth) / 2;
      const panelY = (renderer.app.screen.height - panelHeight) / 2;

      const panelBg = new PIXI.Graphics();
      panelBg.roundRect(panelX, panelY, panelWidth, panelHeight, 12);
      panelBg.fill({ color: 0x1a1510, alpha: 1 });
      panelBg.stroke({ color: 0x3a302a, width: 2 });
      settingsContainer.addChild(panelBg);

      // Title
      const title = new PIXI.Text({
        text: 'SETTINGS',
        style: { fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 'bold', fill: 0xe8dcc8 },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = panelY + 35;
      settingsContainer.addChild(title);

      // Tabs
      drawTabs(panelX, panelY + 80, panelWidth);

      // Options list
      optionsList = new PIXI.Container();
      optionsList.name = 'optionsList';
      optionsList.x = panelX + 40;
      optionsList.y = panelY + 140;
      settingsContainer.addChild(optionsList);

      const mask = new PIXI.Graphics();
      mask.rect(0, 0, panelWidth - 80, panelHeight - 200);
      optionsList.mask = mask;
      optionsList.addChild(mask);

      drawOptions();

      // Apply/Cancel buttons
      drawActionButtons(panelX, panelY + panelHeight - 80, panelWidth);

      // Hint
      const hint = new PIXI.Text({
        text: '←→ Tabs  •  ↑↓ Navigate  •  Enter/←→ Change  •  Esc Back',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x5a4a3a, align: 'center' },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = panelY + panelHeight - 20;
      hint.name = 'hint';
      settingsContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {},

    destroy() {
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.OVERLAY);
      cleanupInput();
    },
  };

  return scene;
}

function drawTabs(panelX: number, y: number, panelWidth: number): void {
  if (!settingsContainer) return;

  const tabContainer = new PIXI.Container();
  tabContainer.name = 'tabContainer';
  tabContainer.x = panelX + 30;
  tabContainer.y = y;
  settingsContainer.addChild(tabContainer);

  const tabWidth = 130;
  tabs.forEach((tab, index) => {
    const x = index * (tabWidth + 4);

    const bg = new PIXI.Graphics();
    bg.roundRect(x, 0, tabWidth, 32, 6);
    const active = index === currentTab;
    bg.fill({ color: active ? 0x2a3a2a : 0x1a1510, alpha: 1 });
    bg.stroke({ color: active ? 0x4a9eff : 0x3a302a, width: active ? 2 : 1 });
    bg.name = `tab_${index}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    tabContainer.addChild(bg);

    const text = new PIXI.Text({
      text: tab,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: active ? 0x4a9eff : 0x8a7a6a, fontWeight: active ? 'bold' : 'normal', align: 'center' },
    });
    text.anchor.set(0.5);
    text.x = x + tabWidth / 2;
    text.y = 16;
    text.name = `tab_text_${index}`;
    tabContainer.addChild(text);

    bg.on('pointerdown', () => {
      currentTab = index;
      selectedOption = 0;
      updateTabs();
      drawOptions();
      emit('ui:sfx', { id: 'menu_navigate' });
    });
  });
}

function updateTabs(): void {
  if (!settingsContainer) return;
  const tabContainer = settingsContainer.getChildByName('tabContainer') as PIXI.Container;
  if (!tabContainer) return;

  tabs.forEach((tab, index) => {
    const bg = tabContainer.getChildByName(`tab_${index}`) as PIXI.Graphics;
    const text = tabContainer.getChildByName(`tab_text_${index}`) as PIXI.Text;
    const active = index === currentTab;

    if (bg) {
      bg.clear();
      bg.roundRect(index * 134, 0, 130, 32, 6);
      bg.fill({ color: active ? 0x2a3a2a : 0x1a1510, alpha: 1 });
      bg.stroke({ color: active ? 0x4a9eff : 0x3a302a, width: active ? 2 : 1 });
    }
    if (text) {
      text.style.fill = active ? 0x4a9eff : 0x8a7a6a;
      text.style.fontWeight = active ? 'bold' : 'normal';
    }
  });
}

function drawOptions(): void {
  if (!optionsList) return;

  const children = [...optionsList.children].filter(c => c.name !== 'mask');
  children.forEach(c => optionsList!.removeChild(c));

  const options = getOptionsForTab(currentTab);
  const optionHeight = 56;

  options.forEach((option, index) => {
    const entry = new PIXI.Container();
    entry.y = index * (optionHeight + 8);
    entry.name = `option_${option.id}`;

    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, 820, optionHeight, 6);
    const isSelected = index === selectedOption;
    bg.fill({ color: isSelected ? 0x2a3a2a : 0x1a1510, alpha: 1 });
    bg.stroke({ color: isSelected ? 0x4a9eff : 0x3a302a, width: isSelected ? 2 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    // Label
    const label = new PIXI.Text({
      text: option.label,
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xe8dcc8 },
    });
    label.x = 20;
    label.y = 14;
    entry.addChild(label);

    // Value/Control
    drawOptionControl(entry, option, 400);

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerover', () => {
      selectedOption = index;
      updateSelection();
    });
    entry.on('pointerdown', () => {
      if (option.type === 'toggle') {
        toggleOption(option);
      } else if (option.type === 'choice') {
        cycleChoice(option, 1);
      } else if (option.type === 'slider') {
        // Click to set approximate value
        const rect = entry.getBounds();
        const mouseX = getRenderer()!.app.renderer.events.pointer.globalX - entry.x - 400;
        const pct = Math.max(0, Math.min(1, mouseX / 300));
        setSliderValue(option, pct);
      }
    });

    optionsList.addChild(entry);
  });

  updateSelection();
}

function drawOptionControl(entry: PIXI.Container, option: any, x: number): void {
  const y = 14;

  switch (option.type) {
    case 'toggle': {
      const toggleBg = new PIXI.Graphics();
      toggleBg.roundRect(x, y, 60, 28, 14);
      toggleBg.fill({ color: settings[option.id] ? 0x4aff4a : 0x3a302a, alpha: 1 });
      toggleBg.stroke({ color: 0x5a504a, width: 1 });
      toggleBg.name = 'toggleBg';
      entry.addChild(toggleBg);

      const toggleKnob = new PIXI.Graphics();
      toggleKnob.circle(x + (settings[option.id] ? 32 : 14), y + 14, 10);
      toggleKnob.fill(0xe8dcc8);
      toggleKnob.name = 'toggleKnob';
      entry.addChild(toggleKnob);

      const toggleText = new PIXI.Text({
        text: settings[option.id] ? 'ON' : 'OFF',
        style: { fontFamily: 'monospace', fontSize: 11, fill: settings[option.id] ? 0x4aff4a : 0x8a7a6a, fontWeight: 'bold' },
      });
      toggleText.anchor.set(1, 0);
      toggleText.x = x - 10;
      toggleText.y = y + 4;
      toggleText.name = 'toggleText';
      entry.addChild(toggleText);
      break;
    }

    case 'choice': {
      const value = settings[option.id] || option.default;
      const choiceText = new PIXI.Text({
        text: option.choices[value] || value,
        style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x4a9eff, fontWeight: 'bold' },
      });
      choiceText.anchor.set(1, 0);
      choiceText.x = x + 200;
      choiceText.y = y;
      choiceText.name = 'choiceText';
      entry.addChild(choiceText);

      // Arrows
      const leftArrow = new PIXI.Text({
        text: '←',
        style: { fontSize: 16, fill: 0x6a5a4a },
      });
      leftArrow.anchor.set(0.5);
      leftArrow.x = x + 220;
      leftArrow.y = y + 4;
      leftArrow.name = 'leftArrow';
      leftArrow.eventMode = 'static';
      leftArrow.cursor = 'pointer';
      leftArrow.on('pointerdown', (e) => {
        e.stopPropagation();
        cycleChoice(option, -1);
      });
      entry.addChild(leftArrow);

      const rightArrow = new PIXI.Text({
        text: '→',
        style: { fontSize: 16, fill: 0x6a5a4a },
      });
      rightArrow.anchor.set(0.5);
      rightArrow.x = x + 250;
      rightArrow.y = y + 4;
      rightArrow.name = 'rightArrow';
      rightArrow.eventMode = 'static';
      rightArrow.cursor = 'pointer';
      rightArrow.on('pointerdown', (e) => {
        e.stopPropagation();
        cycleChoice(option, 1);
      });
      entry.addChild(rightArrow);
      break;
    }

    case 'slider': {
      const value = settings[option.id] ?? option.default ?? 0.5;

      const sliderBg = new PIXI.Graphics();
      sliderBg.roundRect(x, y + 8, 300, 12, 6);
      sliderBg.fill({ color: 0x3a302a, alpha: 1 });
      entry.addChild(sliderBg);

      const sliderFill = new PIXI.Graphics();
      sliderFill.roundRect(x, y + 8, 300 * value, 12, 6);
      sliderFill.fill({ color: 0x4a9eff, alpha: 0.8 });
      sliderFill.name = 'sliderFill';
      entry.addChild(sliderFill);

      const sliderKnob = new PIXI.Graphics();
      sliderKnob.circle(x + 300 * value, y + 14, 10);
      sliderKnob.fill(0xe8dcc8);
      sliderKnob.stroke({ color: 0x4a9eff, width: 2 });
      sliderKnob.name = 'sliderKnob';
      entry.addChild(sliderKnob);

      const valueText = new PIXI.Text({
        text: `${Math.round(value * 100)}%`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x8a7a6a },
      });
      valueText.anchor.set(1, 0);
      valueText.x = x - 10;
      valueText.y = y;
      valueText.name = 'valueText';
      entry.addChild(valueText);
      break;
    }

    case 'keybind': {
      const value = settings[option.id] || option.default;
      const keyText = new PIXI.Text({
        text: value.toUpperCase(),
        style: { fontFamily: 'monospace', fontSize: 13, fill: 0xffd74a, fontWeight: 'bold' },
      });
      keyText.anchor.set(1, 0);
      keyText.x = x + 200;
      keyText.y = y;
      keyText.name = 'keyText';
      entry.addChild(keyText);

      const rebindBtn = new PIXI.Graphics();
      rebindBtn.roundRect(x + 210, y - 2, 80, 28, 4);
      rebindBtn.fill({ color: 0x2a3a2a, alpha: 1 });
      rebindBtn.stroke({ color: 0x4a9eff, width: 1 });
      rebindBtn.eventMode = 'static';
      rebindBtn.cursor = 'pointer';
      rebindBtn.name = 'rebindBtn';
      entry.addChild(rebindBtn);

      const rebindText = new PIXI.Text({
        text: 'Rebind',
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x4a9eff, fontWeight: 'bold' },
      });
      rebindText.anchor.set(0.5);
      rebindText.x = x + 250;
      rebindText.y = y + 4;
      entry.addChild(rebindText);

      rebindBtn.on('pointerdown', (e) => {
        e.stopPropagation();
        startRebind(option.id);
      });
      break;
    }

    case 'button': {
      const btn = new PIXI.Graphics();
      btn.roundRect(x, y - 2, 140, 32, 6);
      btn.fill({ color: option.danger ? 0x3a1a1a : 0x2a3a2a, alpha: 1 });
      btn.stroke({ color: option.danger ? 0xff6b6b : 0x4a9eff, width: 2 });
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.name = 'actionBtn';
      entry.addChild(btn);

      const btnText = new PIXI.Text({
        text: option.label,
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: option.danger ? 0xff6b6b : 0x4a9eff, fontWeight: 'bold' },
      });
      btnText.anchor.set(0.5);
      btnText.x = x + 70;
      btnText.y = y + 12;
      entry.addChild(btnText);

      btn.on('pointerdown', () => {
        if (option.callback) option.callback();
      });
      break;
    }
  }
}

function updateSelection(): void {
  if (!optionsList) return;
  const options = getOptionsForTab(currentTab);
  options.forEach((option, index) => {
    const entry = optionsList!.getChildByName(`option_${option.id}`) as PIXI.Container;
    if (!entry) return;
    const bg = entry.getChildByName('bg') as PIXI.Graphics;
    const isSelected = index === selectedOption;
    if (bg) {
      bg.clear();
      bg.roundRect(0, 0, 820, 56, 6);
      bg.fill({ color: isSelected ? 0x2a3a2a : 0x1a1510, alpha: 1 });
      bg.stroke({ color: isSelected ? 0x4a9eff : 0x3a302a, width: isSelected ? 2 : 1 });
    }
  });
}

function getOptionsForTab(tabIndex: number): any[] {
  const state = getGameState();

  switch (tabIndex) {
    case 0: // Video
      return [
        { id: 'resolution', label: 'Resolution', type: 'choice', choices: ['1280x720', '1600x900', '1920x1080', '2560x1440', '3840x2160'], default: '1920x1080' },
        { id: 'fullscreen', label: 'Fullscreen', type: 'toggle' },
        { id: 'vsync', label: 'VSync', type: 'toggle' },
        { id: 'renderScale', label: 'Render Scale', type: 'slider', default: 1.0 },
        { id: 'pixelPerfect', label: 'Pixel Perfect', type: 'toggle' },
        { id: 'particleQuality', label: 'Particle Quality', type: 'choice', choices: ['Low', 'Medium', 'High', 'Ultra'], default: 'High' },
        { id: 'shaderQuality', label: 'Shader Quality', type: 'choice', choices: ['Low', 'Medium', 'High'], default: 'High' },
        { id: 'fpsLimit', label: 'FPS Limit', type: 'choice', choices: ['30', '60', '120', '144', 'Unlimited'], default: '60' },
      ];

    case 1: // Audio
      return [
        { id: 'masterVolume', label: 'Master Volume', type: 'slider', default: 0.8 },
        { id: 'musicVolume', label: 'Music Volume', type: 'slider', default: 0.7 },
        { id: 'sfxVolume', label: 'SFX Volume', type: 'slider', default: 0.8 },
        { id: 'ambientVolume', label: 'Ambient Volume', type: 'slider', default: 0.6 },
        { id: 'voiceVolume', label: 'Voice Volume', type: 'slider', default: 0.8 },
        { id: 'dynamicMusic', label: 'Dynamic Music', type: 'toggle' },
        { id: 'audioDevice', label: 'Audio Device', type: 'choice', choices: ['Default', 'Headphones', 'Speakers'], default: 'Default' },
        { id: 'muteOnFocusLoss', label: 'Mute on Focus Loss', type: 'toggle' },
      ];

    case 2: // Controls
      return [
        { id: 'moveUp', label: 'Move Up', type: 'keybind', default: 'w' },
        { id: 'moveDown', label: 'Move Down', type: 'keybind', default: 's' },
        { id: 'moveLeft', label: 'Move Left', type: 'keybind', default: 'a' },
        { id: 'moveRight', label: 'Move Right', type: 'keybind', default: 'd' },
        { id: 'interact', label: 'Interact', type: 'keybind', default: 'e' },
        { id: 'unravel', label: 'Unravel (Hold)', type: 'keybind', default: 'u' },
        { id: 'reweave', label: 'Reweave', type: 'keybind', default: 'r' },
        { id: 'journal', label: 'Journal', type: 'keybind', default: 'j' },
        { id: 'inventory', label: 'Inventory', type: 'keybind', default: 'i' },
        { id: 'abilities', label: 'Abilities', type: 'keybind', default: 'k' },
        { id: 'map', label: 'Map', type: 'keybind', default: 'm' },
        { id: 'pause', label: 'Pause', type: 'keybind', default: 'escape' },
        { id: 'gamepadEnabled', label: 'Gamepad Support', type: 'toggle' },
        { id: 'gamepadLayout', label: 'Gamepad Layout', type: 'choice', choices: ['Standard', 'Southpaw', 'Custom'], default: 'Standard' },
      ];

    case 3: // Accessibility
      return [
        { id: 'textSize', label: 'Text Size', type: 'choice', choices: ['Small', 'Medium', 'Large', 'Extra Large'], default: 'Medium' },
        { id: 'highContrast', label: 'High Contrast Mode', type: 'toggle' },
        { id: 'colorBlind', label: 'Color Blind Support', type: 'choice', choices: ['Off', 'Protanopia', 'Deuteranopia', 'Tritanopia'], default: 'Off' },
        { id: 'reduceMotion', label: 'Reduce Motion', type: 'toggle' },
        { id: 'screenReader', label: 'Screen Reader Support', type: 'toggle' },
        { id: 'autoSave', label: 'Auto-Save Frequency', type: 'choice', choices: ['Off', 'Every 2 min', 'Every 5 min', 'Every 10 min'], default: 'Every 5 min' },
        { id: 'holdToInteract', label: 'Hold to Interact', type: 'toggle' },
        { id: 'coyoteTime', label: 'Coyote Time (ms)', type: 'slider', default: 100 },
        { id: 'inputBuffer', label: 'Input Buffer (ms)', type: 'slider', default: 150 },
        { id: 'dialogueSpeed', label: 'Dialogue Speed', type: 'slider', default: 1.0 },
        { id: 'showThreadHints', label: 'Show Thread Hints', type: 'toggle' },
        { id: 'assistMode', label: 'Assist Mode', type: 'toggle' },
      ];

    case 4: // Gameplay
      return [
        { id: 'difficulty', label: 'Difficulty', type: 'choice', choices: ['Story', 'Explorer', 'Weaver', 'Architect'], default: 'Explorer' },
        { id: 'permadeath', label: 'Permadeath', type: 'toggle' },
        { id: 'threadVisibility', label: 'Thread Visibility', type: 'choice', choices: ['All', 'Nearby', 'Marked Only'], default: 'All' },
        { id: 'autoThreadMark', label: 'Auto-Mark Quest Threads', type: 'toggle' },
        { id: 'showRelationshipChanges', label: 'Show Relationship Changes', type: 'toggle' },
        { id: 'fastTravelAnywhere', label: 'Fast Travel Anywhere', type: 'toggle' },
        { id: 'puzzleHints', label: 'Puzzle Hints', type: 'toggle' },
        { id: 'combatAssist', label: 'Combat Assist', type: 'toggle' },
      ];

    case 5: // Language
      return [
        { id: 'language', label: 'Language', type: 'choice', choices: ['English', 'Español', 'Français', 'Deutsch', '日本語', '한국어', '中文'], default: 'English' },
        { id: 'subtitleSize', label: 'Subtitle Size', type: 'choice', choices: ['Small', 'Medium', 'Large'], default: 'Medium' },
        { id: 'subtitleBackground', label: 'Subtitle Background', type: 'toggle' },
        { id: 'voiceLanguage', label: 'Voice Language', type: 'choice', choices: ['English', '日本語'], default: 'English' },
      ];

    default:
      return [];
  }
}

function drawActionButtons(panelX: number, y: number, panelWidth: number): void {
  if (!settingsContainer) return;

  const applyBtn = new PIXI.Graphics();
  applyBtn.roundRect(panelX + panelWidth - 320, y, 140, 40, 8);
  applyBtn.fill({ color: 0x2a3a2a, alpha: 1 });
  applyBtn.stroke({ color: 0x4aff4a, width: 2 });
  applyBtn.eventMode = 'static';
  applyBtn.cursor = 'pointer';
  settingsContainer.addChild(applyBtn);

  const applyText = new PIXI.Text({
    text: 'Apply',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x4aff4a, fontWeight: 'bold' },
  });
  applyText.anchor.set(0.5);
  applyText.x = panelX + panelWidth - 250;
  applyText.y = y + 20;
  settingsContainer.addChild(applyText);

  applyBtn.on('pointerdown', () => {
    saveSettings(settings);
    applySettings();
    emit('ui:sfx', { id: 'menu_confirm' });
  });

  const cancelBtn = new PIXI.Graphics();
  cancelBtn.roundRect(panelX + panelWidth - 170, y, 140, 40, 8);
  cancelBtn.fill({ color: 0x3a2a2a, alpha: 1 });
  cancelBtn.stroke({ color: 0xff6b6b, width: 2 });
  cancelBtn.eventMode = 'static';
  cancelBtn.cursor = 'pointer';
  settingsContainer.addChild(cancelBtn);

  const cancelText = new PIXI.Text({
    text: 'Cancel',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xff6b6b, fontWeight: 'bold' },
  });
  cancelText.anchor.set(0.5);
  cancelText.x = panelX + panelWidth - 100;
  cancelText.y = y + 20;
  settingsContainer.addChild(cancelText);

  cancelBtn.on('pointerdown', () => {
    settings = loadSettings(); // Reset to saved
    drawOptions();
    emit('ui:sfx', { id: 'menu_back' });
  });

  const defaultsBtn = new PIXI.Graphics();
  defaultsBtn.roundRect(panelX + 30, y, 140, 40, 8);
  defaultsBtn.fill({ color: 0x2a2a3a, alpha: 1 });
  defaultsBtn.stroke({ color: 0xc84aff, width: 2 });
  defaultsBtn.eventMode = 'static';
  defaultsBtn.cursor = 'pointer';
  settingsContainer.addChild(defaultsBtn);

  const defaultsText = new PIXI.Text({
    text: 'Defaults',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xc84aff, fontWeight: 'bold' },
  });
  defaultsText.anchor.set(0.5);
  defaultsText.x = panelX + 100;
  defaultsText.y = y + 20;
  settingsContainer.addChild(defaultsText);

  defaultsBtn.on('pointerdown', () => {
    settings = getDefaultSettings();
    drawOptions();
    emit('ui:sfx', { id: 'menu_confirm' });
  });
}

function toggleOption(option: any): void {
  settings[option.id] = !settings[option.id];
  updateOptionDisplay(option.id);
  emit('ui:sfx', { id: 'menu_toggle' });
}

function cycleChoice(option: any, direction: number): void {
  const current = settings[option.id] || option.default || 0;
  const choices = option.choices;
  let newIndex;
  if (typeof current === 'string') {
    newIndex = (choices.indexOf(current) + direction + choices.length) % choices.length;
  } else {
    newIndex = (current + direction + choices.length) % choices.length;
  }
  settings[option.id] = choices[newIndex];
  updateOptionDisplay(option.id);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function setSliderValue(option: any, value: number): void {
  settings[option.id] = value;
  updateOptionDisplay(option.id);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function updateOptionDisplay(optionId: string): void {
  if (!optionsList) return;
  const entry = optionsList.getChildByName(`option_${optionId}`) as PIXI.Container;
  if (!entry) return;

  const option = getOptionsForTab(currentTab).find(o => o.id === optionId);
  if (!option) return;

  const value = settings[optionId];

  switch (option.type) {
    case 'toggle': {
      const bg = entry.getChildByName('toggleBg') as PIXI.Graphics;
      const knob = entry.getChildByName('toggleKnob') as PIXI.Graphics;
      const text = entry.getChildByName('toggleText') as PIXI.Text;
      if (bg && knob && text) {
        bg.clear();
        bg.roundRect(400, 14, 60, 28, 14);
        bg.fill({ color: value ? 0x4aff4a : 0x3a302a, alpha: 1 });
        bg.stroke({ color: 0x5a504a, width: 1 });

        knob.clear();
        knob.circle(400 + (value ? 32 : 14), 28, 10);
        knob.fill(0xe8dcc8);

        text.text = value ? 'ON' : 'OFF';
        text.style.fill = value ? 0x4aff4a : 0x8a7a6a;
      }
      break;
    }
    case 'choice': {
      const text = entry.getChildByName('choiceText') as PIXI.Text;
      if (text) {
        text.text = value;
      }
      break;
    }
    case 'slider': {
      const fill = entry.getChildByName('sliderFill') as PIXI.Graphics;
      const knob = entry.getChildByName('sliderKnob') as PIXI.Graphics;
      const text = entry.getChildByName('valueText') as PIXI.Text;
      if (fill && knob && text) {
        fill.clear();
        fill.roundRect(400, 22, 300 * value, 12, 6);
        fill.fill({ color: 0x4a9eff, alpha: 0.8 });

        knob.clear();
        knob.circle(400 + 300 * value, 28, 10);
        knob.fill(0xe8dcc8);
        knob.stroke({ color: 0x4a9eff, width: 2 });

        text.text = `${Math.round(value * 100)}%`;
      }
      break;
    }
    case 'keybind': {
      const text = entry.getChildByName('keyText') as PIXI.Text;
      if (text) {
        text.text = value.toUpperCase();
      }
      break;
    }
  }
}

function startRebind(actionId: string): void {
  // Show listening indicator
  const entry = optionsList?.getChildByName(`option_${actionId}`) as PIXI.Container;
  if (!entry) return;

  const keyText = entry.getChildByName('keyText') as PIXI.Text;
  if (keyText) {
    keyText.text = 'Press key...';
    keyText.style.fill = 0xffd74a;
  }

  const handler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      keyText.text = settings[actionId].toUpperCase();
      keyText.style.fill = 0xffd74a;
    } else {
      settings[actionId] = e.key.toLowerCase();
      keyText.text = e.key.toUpperCase();
      keyText.style.fill = 0x4aff4a;
    }
    document.removeEventListener('keydown', handler);
    emit('ui:sfx', { id: 'menu_confirm' });
  };

  document.addEventListener('keydown', handler, { once: true });
}

function loadSettings(): any {
  try {
    const stored = localStorage.getItem('perfectWorld_settings');
    if (stored) {
      return { ...getDefaultSettings(), ...JSON.parse(stored) };
    }
  } catch (e) {
    console.warn('Failed to load settings:', e);
  }
  return getDefaultSettings();
}

function saveSettings(settings: any): void {
  try {
    localStorage.setItem('perfectWorld_settings', JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save settings:', e);
  }
}

function applySettings(): void {
  // Apply video settings
  const renderer = getRenderer();
  if (renderer) {
    if (settings.fullscreen !== renderer.app.canvas.classList.contains('fullscreen')) {
      // Toggle fullscreen handled by renderer
    }
  }

  // Apply audio settings
  emit('audio:setVolumes', {
    master: settings.masterVolume,
    music: settings.musicVolume,
    sfx: settings.sfxVolume,
    ambient: settings.ambientVolume,
    voice: settings.voiceVolume,
  });

  // Apply input settings
  emit('input:setBindings', settings);

  // Apply accessibility settings
  document.body.classList.toggle('high-contrast', settings.highContrast);
  document.body.classList.toggle('reduce-motion', settings.reduceMotion);
  document.body.style.fontSize = getFontSizeMultiplier(settings.textSize);
}

function getDefaultSettings(): any {
  return {
    resolution: '1920x1080',
    fullscreen: false,
    vsync: true,
    renderScale: 1.0,
    pixelPerfect: true,
    particleQuality: 'High',
    shaderQuality: 'High',
    fpsLimit: '60',
    masterVolume: 0.8,
    musicVolume: 0.7,
    sfxVolume: 0.8,
    ambientVolume: 0.6,
    voiceVolume: 0.8,
    dynamicMusic: true,
    audioDevice: 'Default',
    muteOnFocusLoss: true,
    moveUp: 'w',
    moveDown: 's',
    moveLeft: 'a',
    moveRight: 'd',
    interact: 'e',
    unravel: 'u',
    reweave: 'r',
    journal: 'j',
    inventory: 'i',
    abilities: 'k',
    map: 'm',
    pause: 'escape',
    gamepadEnabled: true,
    gamepadLayout: 'Standard',
    textSize: 'Medium',
    highContrast: false,
    colorBlind: 'Off',
    reduceMotion: false,
    screenReader: false,
    autoSave: 'Every 5 min',
    holdToInteract: false,
    coyoteTime: 100,
    inputBuffer: 150,
    dialogueSpeed: 1.0,
    showThreadHints: true,
    assistMode: false,
    difficulty: 'Explorer',
    permadeath: false,
    threadVisibility: 'All',
    autoThreadMark: true,
    showRelationshipChanges: true,
    fastTravelAnywhere: false,
    puzzleHints: true,
    combatAssist: false,
    language: 'English',
    subtitleSize: 'Medium',
    subtitleBackground: true,
    voiceLanguage: 'English',
  };
}

function getFontSizeMultiplier(size: string): string {
  const multipliers: Record<string, string> = {
    'Small': '0.875rem',
    'Medium': '1rem',
    'Large': '1.25rem',
    'Extra Large': '1.5rem',
  };
  return multipliers[size] || '1rem';
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  inputUnsubscribers = [
    on('input:action:menuLeft', onLeft),
    on('input:action:menuRight', onRight),
    on('input:action:menuUp', onUp),
    on('input:action:menuDown', onDown),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onLeft(): void {
  const options = getOptionsForTab(currentTab);
  const option = options[selectedOption];
  if (option && (option.type === 'choice' || option.type === 'slider')) {
    if (option.type === 'choice') cycleChoice(option, -1);
    else setSliderValue(option, Math.max(0, (settings[option.id] || 0) - 0.1));
  } else {
    currentTab = (currentTab - 1 + tabs.length) % tabs.length;
    selectedOption = 0;
    updateTabs();
    drawOptions();
  }
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onRight(): void {
  const options = getOptionsForTab(currentTab);
  const option = options[selectedOption];
  if (option && (option.type === 'choice' || option.type === 'slider')) {
    if (option.type === 'choice') cycleChoice(option, 1);
    else setSliderValue(option, Math.min(1, (settings[option.id] || 0) + 0.1));
  } else {
    currentTab = (currentTab + 1) % tabs.length;
    selectedOption = 0;
    updateTabs();
    drawOptions();
  }
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onUp(): void {
  const options = getOptionsForTab(currentTab);
  if (options.length === 0) return;
  selectedOption = (selectedOption - 1 + options.length) % options.length;
  updateSelection();
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onDown(): void {
  const options = getOptionsForTab(currentTab);
  if (options.length === 0) return;
  selectedOption = (selectedOption + 1) % options.length;
  updateSelection();
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onConfirm(): void {
  const options = getOptionsForTab(currentTab);
  const option = options[selectedOption];
  if (!option) return;

  if (option.type === 'toggle') {
    toggleOption(option);
  } else if (option.type === 'button' && option.callback) {
    option.callback();
  }
}

function onBack(): void {
  // Check if unsaved changes
  const stored = localStorage.getItem('perfectWorld_settings');
  const currentSaved = stored ? JSON.parse(stored) : getDefaultSettings();
  const hasChanges = JSON.stringify(settings) !== JSON.stringify(currentSaved);

  if (hasChanges) {
    // Show confirmation dialog
    emit('ui:confirm', {
      title: 'Unsaved Changes',
      message: 'You have unsaved changes. Apply before leaving?',
      onConfirm: () => {
        saveSettings(settings);
        applySettings();
        emit('scene:pop', { transition: Transitions.fade(200) });
      },
      onCancel: () => {
        emit('scene:pop', { transition: Transitions.fade(200) });
      },
    });
  } else {
    emit('scene:pop', { transition: Transitions.fade(200) });
  }
}