/**
 * New Game Scene - Character creation, difficulty selection, intro choices
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import { SaveSystem } from '../core/save.js';
import * as PIXI from 'pixi.js';

export function createNewGameScene(): Scene {
  let currentStep = 0;
  const steps = ['Slot', 'Difficulty', 'Name', 'Origin', 'Confirm'];
  let selectedSlot = 0;
  let selectedDifficulty = 1; // Explorer (index 1)
  let playerName = '';
  let selectedOrigin = 0;
  let nameInputActive = false;
  let newGameContainer: PIXI.Container | null = null;
  let saveSlots: any[] = [];

  const difficulties = [
    { id: 'story', name: 'STORY', desc: 'Focus on narrative. Minimal challenge. Unravel power regenerates quickly. Reweave costs reduced.', color: 0x4aff4a, icon: '📖' },
    { id: 'explorer', name: 'EXPLORER', desc: 'Balanced experience. Standard challenges. Recommended for first playthrough.', color: 0x4a9eff, icon: '🧭' },
    { id: 'weaver', name: 'WEAVER', desc: 'Challenging. Threads are fragile. Resources scarce. Enemies perceptive. True test of skill.', color: 0xffd74a, icon: '🧵' },
    { id: 'architect', name: 'ARCHITECT', desc: 'Permadeath. One life. No autosave. Threads vanish on death. For masters only.', color: 0xff6b6b, icon: '⚡' },
  ];

  const origins = [
    { id: 'wanderer', name: 'Wanderer', desc: 'No memory of the past. Bonus: +1 Unravel range. Starts with Thread Sight.', bonus: 'thread_sight' },
    { id: 'weaver_apprentice', name: 'Weaver\'s Apprentice', desc: 'Trained in the basics. Bonus: +1 Reweave capacity. Starts with Thread Pull.', bonus: 'thread_pull' },
    { id: 'thread_seer', name: 'Thread Seer', desc: 'Born with the gift. Bonus: +20 Resonance. Starts with Thread Sense.', bonus: 'thread_sense' },
    { id: 'loom_guardian', name: 'Loom Guardian', desc: 'Sworn to protect. Bonus: +15% max health. Starts with Thread Weave.', bonus: 'thread_weave' },
    { id: 'custom', name: 'Custom', desc: 'Choose your own path. No starting bonuses. Maximum flexibility.', bonus: null },
  ];

  const scene: Scene = {
    type: SceneType.NEW_GAME,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      saveSlots = SaveSystem.getSaveSlots();

      newGameContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, newGameContainer);

      // Background with animated threads
      drawBackground(renderer);

      // Panel
      const panelWidth = 900;
      const panelHeight = 650;
      const panelX = (renderer.app.screen.width - panelWidth) / 2;
      const panelY = (renderer.app.screen.height - panelHeight) / 2;

      const panelBg = new PIXI.Graphics();
      panelBg.roundRect(panelX, panelY, panelWidth, panelHeight, 12);
      panelBg.fill({ color: 0x0a080f, alpha: 0.98 });
      panelBg.stroke({ color: 0x2a1a3a, width: 2 });
      newGameContainer.addChild(panelBg);

      // Title
      const title = new PIXI.Text({
        text: 'NEW JOURNEY',
        style: { fontFamily: 'Georgia, serif', fontSize: 32, fontWeight: 'bold', fill: 0xc84aff, letterSpacing: 4 },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = panelY + 35;
      newGameContainer.addChild(title);

      // Step indicator
      drawStepIndicator(panelX, panelY + 80, panelWidth);

      // Content
      drawStepContent(panelX, panelY, panelWidth, panelHeight);

      // Navigation buttons
      drawNavButtons(panelX, panelY + panelHeight - 80, panelWidth);

      // Hint
      const hint = new PIXI.Text({
        text: '←→ Navigate  •  Enter Select  •  Esc Back',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x5a4a6a, align: 'center' },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = panelY + panelHeight - 20;
      hint.name = 'hint';
      newGameContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {
      // Animate background threads
      animateBackgroundThreads(dt);
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.OVERLAY);
      cleanupInput();
    },
  };

  return scene;
}

let backgroundThreads: any[] = [];

function drawBackground(renderer: ReturnType<typeof getRenderer>): void {
  if (!newGameContainer) return;

  const bgContainer = new PIXI.Container();
  bgContainer.name = 'bgContainer';
  newGameContainer.addChild(bgContainer);

  // Dark gradient bg
  const bg = new PIXI.Graphics();
  bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
  const grad = bg.fill({ color: 0x050508, alpha: 1 });
  bgContainer.addChild(bg);

  // Generate background threads
  backgroundThreads = [];
  for (let i = 0; i < 30; i++) {
    const thread = {
      x: Math.random() * renderer.app.screen.width,
      y: Math.random() * renderer.app.screen.height,
      targetX: Math.random() * renderer.app.screen.width,
      targetY: Math.random() * renderer.app.screen.height,
      speed: 0.02 + Math.random() * 0.03,
      progress: Math.random(),
      color: [0x4a9eff, 0xc84aff, 0xffd74a, 0x4aff4a][Math.floor(Math.random() * 4)],
      thickness: 1 + Math.random() * 2,
    };
    backgroundThreads.push(thread);

    const gfx = new PIXI.Graphics();
    gfx.moveTo(thread.x, thread.y);
    gfx.lineTo(thread.targetX, thread.targetY);
    gfx.stroke({ color: thread.color, width: thread.thickness, alpha: 0.15 });
    gfx.name = `bgThread_${i}`;
    bgContainer.addChild(gfx);
  }
}

function animateBackgroundThreads(dt: number): void {
  if (!newGameContainer) return;
  const bgContainer = newGameContainer.getChildByName('bgContainer') as PIXI.Container;
  if (!bgContainer) return;

  backgroundThreads.forEach((thread, i) => {
    thread.progress += thread.speed * dt * 60;
    if (thread.progress >= 1) {
      thread.progress = 0;
      thread.x = thread.targetX;
      thread.y = thread.targetY;
      thread.targetX = Math.random() * (newGameContainer!.width || 1920);
      thread.targetY = Math.random() * (newGameContainer!.height || 1080);
    }

    const gfx = bgContainer.getChildByName(`bgThread_${i}`) as PIXI.Graphics;
    if (gfx) {
      const cx = thread.x + (thread.targetX - thread.x) * thread.progress;
      const cy = thread.y + (thread.targetY - thread.y) * thread.progress;
      gfx.clear();
      gfx.moveTo(thread.x, thread.y);
      gfx.lineTo(cx, cy);
      gfx.stroke({ color: thread.color, width: thread.thickness, alpha: 0.15 });
    }
  });
}

function drawStepIndicator(panelX: number, y: number, panelWidth: number): void {
  if (!newGameContainer) return;

  const indicator = new PIXI.Container();
  indicator.name = 'stepIndicator';
  indicator.x = panelX + panelWidth / 2;
  indicator.y = y;
  newGameContainer.addChild(indicator);

  const stepWidth = 140;
  const totalWidth = steps.length * stepWidth - 20;
  indicator.x -= totalWidth / 2;

  steps.forEach((step, index) => {
    const x = index * stepWidth;

    // Line connecting steps
    if (index < steps.length - 1) {
      const line = new PIXI.Graphics();
      line.moveTo(x + 30, 15);
      line.lineTo(x + stepWidth - 30, 15);
      line.stroke({ color: index < currentStep ? 0xc84aff : 0x3a2a5a, width: 2, alpha: 0.5 });
      indicator.addChild(line);
    }

    // Circle
    const circle = new PIXI.Graphics();
    circle.circle(x + 25, 15, 14);
    const completed = index < currentStep;
    const active = index === currentStep;
    circle.fill({ color: completed ? 0xc84aff : (active ? 0x2a1a3a : 0x1a102a), alpha: 1 });
    circle.stroke({ color: active ? 0xc84aff : (completed ? 0xc84aff : 0x3a2a5a), width: active ? 3 : (completed ? 2 : 1) });
    circle.name = `stepCircle_${index}`;
    indicator.addChild(circle);

    // Number or check
    const text = new PIXI.Text({
      text: completed ? '✓' : (index + 1).toString(),
      style: { fontFamily: 'monospace', fontSize: 12, fill: active ? 0xc84aff : (completed ? 0x0a080f : 0x5a4a6a), fontWeight: 'bold' },
    });
    text.anchor.set(0.5);
    text.x = x + 25;
    text.y = 10;
    indicator.addChild(text);

    // Label
    const label = new PIXI.Text({
      text: step,
      style: { fontFamily: 'Georgia, serif', fontSize: 10, fill: active ? 0xc84aff : (completed ? 0x8a7a9a : 0x5a4a6a), fontWeight: active ? 'bold' : 'normal', align: 'center' },
    });
    label.anchor.set(0.5, 0);
    label.x = x + 25;
    label.y = 35;
    indicator.addChild(label);
  });
}

function drawStepContent(panelX: number, panelY: number, panelWidth: number, panelHeight: number): void {
  if (!newGameContainer) return;

  const existing = newGameContainer.getChildByName('contentContainer');
  if (existing) newGameContainer.removeChild(existing);

  const contentContainer = new PIXI.Container();
  contentContainer.name = 'contentContainer';
  contentContainer.x = panelX + 60;
  contentContainer.y = panelY + 150;
  newGameContainer.addChild(contentContainer);

  switch (currentStep) {
    case 0:
      drawSlotSelection(contentContainer, panelWidth - 120, panelHeight - 250);
      break;
    case 1:
      drawDifficultySelection(contentContainer, panelWidth - 120, panelHeight - 250);
      break;
    case 2:
      drawNameEntry(contentContainer, panelWidth - 120, panelHeight - 250);
      break;
    case 3:
      drawOriginSelection(contentContainer, panelWidth - 120, panelHeight - 250);
      break;
    case 4:
      drawConfirmation(contentContainer, panelWidth - 120, panelHeight - 250);
      break;
  }
}

function drawSlotSelection(container: PIXI.Container, width: number, height: number): void {
  let y = 0;

  const title = new PIXI.Text({
    text: 'CHOOSE A SAVE SLOT',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x6a4a8a, letterSpacing: 2, fontWeight: 'bold' },
  });
  title.x = 20;
  container.addChild(title);
  y += 40;

  saveSlots.forEach((slot, index) => {
    const entry = new PIXI.Container();
    entry.y = y;
    entry.name = `slot_${index}`;

    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, width, 100, 8);
    const isSelected = index === selectedSlot;
    const isEmpty = !slot.exists;
    bg.fill({ color: isEmpty ? 0x1a102a : (isSelected ? 0x2a1a3a : 0x1a102a), alpha: 1 });
    bg.stroke({ color: isSelected ? 0xc84aff : (isEmpty ? 0x3a2a5a : 0x3a2a5a), width: isSelected ? 2 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    // Slot number
    const num = new PIXI.Text({
      text: `SLOT ${index + 1}`,
      style: { fontFamily: 'monospace', fontSize: 14, fill: isSelected ? 0xc84aff : 0x8a7a9a, fontWeight: 'bold' },
    });
    num.x = 20;
    num.y = 15;
    entry.addChild(num);

    if (isEmpty) {
      const empty = new PIXI.Text({
        text: 'EMPTY — Start New Journey',
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0x4aff4a, fontWeight: 'bold' },
      });
      empty.x = 20;
      empty.y = 45;
      entry.addChild(empty);
    } else {
      const loc = new PIXI.Text({
        text: slot.data?.currentRegion ? formatRegionName(slot.data.currentRegion) : 'Unknown',
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xe8dcc8, fontWeight: 'bold' },
      });
      loc.x = 20;
      loc.y = 35;
      entry.addChild(loc);

      const time = new PIXI.Text({
        text: `Playtime: ${formatPlaytime(slot.data?.playtime || 0)}  •  ${formatTimestamp(slot.timestamp)}`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a5a7a },
      });
      time.x = 20;
      time.y = 65;
      entry.addChild(time);

      const overwrite = new PIXI.Text({
        text: '⚠ Will overwrite existing save',
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0xff6b6b },
      });
      overwrite.anchor.set(1, 0);
      overwrite.x = width - 20;
      overwrite.y = 75;
      entry.addChild(overwrite);
    }

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerdown', () => {
      selectedSlot = index;
      drawSlotSelection(container, width, height);
      emit('ui:sfx', { id: 'menu_navigate' });
    });

    container.addChild(entry);
    y += 115;
  });
}

function drawDifficultySelection(container: PIXI.Container, width: number, height: number): void {
  let y = 0;

  const title = new PIXI.Text({
    text: 'SELECT DIFFICULTY',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x6a4a8a, letterSpacing: 2, fontWeight: 'bold' },
  });
  title.x = 20;
  container.addChild(title);
  y += 40;

  const desc = new PIXI.Text({
    text: 'Difficulty affects challenge, resource availability, and permits. Can be changed later in Settings.',
    style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x8a7a9a, wordWrap: true, wordWrapWidth: width - 40 },
  });
  desc.x = 20;
  desc.y = y;
  container.addChild(desc);
  y += desc.height + 30;

  difficulties.forEach((diff, index) => {
    const entry = new PIXI.Container();
    entry.y = y;
    entry.name = `diff_${index}`;

    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, width, 100, 8);
    const isSelected = index === selectedDifficulty;
    bg.fill({ color: isSelected ? 0x2a1a3a : 0x1a102a, alpha: 1 });
    bg.stroke({ color: isSelected ? diff.color : 0x3a2a5a, width: isSelected ? 3 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    // Icon
    const icon = new PIXI.Text({
      text: diff.icon,
      style: { fontSize: 28 },
    });
    icon.x = 20;
    icon.y = 15;
    entry.addChild(icon);

    // Name
    const name = new PIXI.Text({
      text: diff.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 20, fill: diff.color, fontWeight: 'bold' },
    });
    name.x = 70;
    name.y = 12;
    entry.addChild(name);

    // Description
    const desc = new PIXI.Text({
      text: diff.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: isSelected ? 0xe8dcc8 : 0x8a7a9a, wordWrap: true, wordWrapWidth: width - 100 },
    });
    desc.x = 70;
    desc.y = 45;
    entry.addChild(desc);

    // Warning for Architect
    if (diff.id === 'architect') {
      const warn = new PIXI.Text({
        text: '⚠ PERMADEATH — No second chances',
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0xff6b6b, fontWeight: 'bold' },
      });
      warn.x = 70;
      warn.y = 45 + desc.height + 5;
      entry.addChild(warn);
    }

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerdown', () => {
      selectedDifficulty = index;
      drawDifficultySelection(container, width, height);
      emit('ui:sfx', { id: 'menu_navigate' });
    });

    container.addChild(entry);
    y += 115;
  });
}

function drawNameEntry(container: PIXI.Container, width: number, height: number): void {
  let y = 0;

  const title = new PIXI.Text({
    text: 'ENTER YOUR NAME',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x6a4a8a, letterSpacing: 2, fontWeight: 'bold' },
  });
  title.x = 20;
  container.addChild(title);
  y += 50;

  const desc = new PIXI.Text({
    text: 'This name will appear in your journal and be spoken by those who come to know you.',
    style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x8a7a9a, wordWrap: true, wordWrapWidth: width - 40 },
  });
  desc.x = 20;
  desc.y = y;
  container.addChild(desc);
  y += desc.height + 40;

  // Name input box
  const inputBg = new PIXI.Graphics();
  inputBg.roundRect(20, y, width - 40, 60, 8);
  inputBg.fill({ color: nameInputActive ? 0x2a1a3a : 0x1a102a, alpha: 1 });
  inputBg.stroke({ color: nameInputActive ? 0xc84aff : 0x3a2a5a, width: nameInputActive ? 3 : 2 });
  inputBg.name = 'inputBg';
  inputBg.eventMode = 'static';
  inputBg.cursor = 'text';
  container.addChild(inputBg);

  inputBg.on('pointerdown', () => {
    nameInputActive = true;
    drawNameEntry(container, width, height);
  });

  const nameText = new PIXI.Text({
    text: playerName || 'Your name...',
    style: { fontFamily: 'Georgia, serif', fontSize: 24, fill: playerName ? 0xe8dcc8 : 0x5a4a6a, fontWeight: playerName ? 'normal' : 'normal' },
  });
  nameText.x = 40;
  nameText.y = y + 12;
  nameText.name = 'nameText';
  container.addChild(nameText);

  // Cursor
  if (nameInputActive) {
    const cursor = new PIXI.Graphics();
    cursor.rect(40 + nameText.width, y + 12, 2, 30);
    cursor.fill({ color: 0xc84aff, alpha: 0.5 + Math.sin(Date.now() / 300) * 0.5 });
    cursor.name = 'cursor';
    container.addChild(cursor);
  }

  y += 100;

  // Random name button
  const randomBtn = new PIXI.Graphics();
  randomBtn.roundRect(20, y, 180, 44, 8);
  randomBtn.fill({ color: 0x2a1a3a, alpha: 1 });
  randomBtn.stroke({ color: 0xc84aff, width: 2 });
  randomBtn.eventMode = 'static';
  randomBtn.cursor = 'pointer';
  container.addChild(randomBtn);

  const randomText = new PIXI.Text({
    text: 'Random Name',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xc84aff, fontWeight: 'bold' },
  });
  randomText.anchor.set(0.5);
  randomText.x = 110;
  randomText.y = y + 22;
  container.addChild(randomText);

  randomBtn.on('pointerdown', () => {
    playerName = generateRandomName();
    drawNameEntry(container, width, height);
    emit('ui:sfx', { id: 'menu_confirm' });
  });

  y += 70;

  // Character limit
  const limit = new PIXI.Text({
    text: `${playerName.length}/20 characters`,
    style: { fontFamily: 'monospace', fontSize: 10, fill: playerName.length > 20 ? 0xff6b6b : 0x5a4a6a },
  });
  limit.anchor.set(1, 0);
  limit.x = width - 20;
  limit.y = y;
  container.addChild(limit);
}

function drawOriginSelection(container: PIXI.Container, width: number, height: number): void {
  let y = 0;

  const title = new PIXI.Text({
    text: 'CHOOSE YOUR ORIGIN',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x6a4a8a, letterSpacing: 2, fontWeight: 'bold' },
  });
  title.x = 20;
  container.addChild(title);
  y += 40;

  const desc = new PIXI.Text({
    text: 'Your origin grants a starting ability and shapes how the world first perceives you.',
    style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x8a7a9a, wordWrap: true, wordWrapWidth: width - 40 },
  });
  desc.x = 20;
  desc.y = y;
  container.addChild(desc);
  y += desc.height + 30;

  origins.forEach((origin, index) => {
    const entry = new PIXI.Container();
    entry.y = y;
    entry.name = `origin_${index}`;

    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, width, 80, 8);
    const isSelected = index === selectedOrigin;
    bg.fill({ color: isSelected ? 0x2a1a3a : 0x1a102a, alpha: 1 });
    bg.stroke({ color: isSelected ? 0xc84aff : 0x3a2a5a, width: isSelected ? 3 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    // Name
    const name = new PIXI.Text({
      text: origin.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: isSelected ? 0xc84aff : 0xe8dcc8, fontWeight: 'bold' },
    });
    name.x = 20;
    name.y = 10;
    entry.addChild(name);

    // Description
    const desc = new PIXI.Text({
      text: origin.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: isSelected ? 0xe8dcc8 : 0x8a7a9a },
    });
    desc.x = 20;
    desc.y = 40;
    entry.addChild(desc);

    // Bonus
    if (origin.bonus) {
      const bonus = new PIXI.Text({
        text: `Bonus: ${formatSkillName(origin.bonus)}`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0xffd74a, fontWeight: 'bold' },
      });
      bonus.anchor.set(1, 0);
      bonus.x = width - 20;
      bonus.y = 15;
      entry.addChild(bonus);
    } else {
      const noBonus = new PIXI.Text({
        text: 'No starting bonus',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a5a7a, fontStyle: 'italic' },
      });
      noBonus.anchor.set(1, 0);
      noBonus.x = width - 20;
      noBonus.y = 15;
      entry.addChild(noBonus);
    }

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerdown', () => {
      selectedOrigin = index;
      drawOriginSelection(container, width, height);
      emit('ui:sfx', { id: 'menu_navigate' });
    });

    container.addChild(entry);
    y += 95;
  });
}

function drawConfirmation(container: PIXI.Container, width: number, height: number): void {
  let y = 0;

  const title = new PIXI.Text({
    text: 'BEGIN YOUR JOURNEY',
    style: { fontFamily: 'monospace', fontSize: 12, fill: 0x6a4a8a, letterSpacing: 2, fontWeight: 'bold' },
  });
  title.x = 20;
  container.addChild(title);
  y += 40;

  // Summary card
  const card = new PIXI.Container();
  card.y = y;
  container.addChild(card);

  const cardBg = new PIXI.Graphics();
  cardBg.roundRect(0, 0, width - 40, 300, 12);
  cardBg.fill({ color: 0x1a102a, alpha: 1 });
  cardBg.stroke({ color: 0xc84aff, width: 2 });
  card.addChild(cardBg);

  let cardY = 20;

  // Name
  const nameLabel = new PIXI.Text({
    text: 'NAME',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  nameLabel.x = 30;
  nameLabel.y = cardY;
  card.addChild(nameLabel);

  const nameValue = new PIXI.Text({
    text: playerName || '(unnamed)',
    style: { fontFamily: 'Georgia, serif', fontSize: 20, fill: 0xc84aff, fontWeight: 'bold' },
  });
  nameValue.x = 30;
  nameValue.y = cardY + 22;
  card.addChild(nameValue);
  cardY += 60;

  // Difficulty
  const diff = difficulties[selectedDifficulty];
  const diffLabel = new PIXI.Text({
    text: 'DIFFICULTY',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  diffLabel.x = 30;
  diffLabel.y = cardY;
  card.addChild(diffLabel);

  const diffValue = new PIXI.Text({
    text: `${diff.icon} ${diff.name}`,
    style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: diff.color, fontWeight: 'bold' },
  });
  diffValue.x = 30;
  diffValue.y = cardY + 22;
  card.addChild(diffValue);
  cardY += 60;

  // Origin
  const origin = origins[selectedOrigin];
  const originLabel = new PIXI.Text({
    text: 'ORIGIN',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  originLabel.x = 30;
  originLabel.y = cardY;
  card.addChild(originLabel);

  const originValue = new PIXI.Text({
    text: origin.name,
    style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: 0xe8dcc8, fontWeight: 'bold' },
  });
  originValue.x = 30;
  originValue.y = cardY + 22;
  card.addChild(originValue);

  if (origin.bonus) {
    const bonus = new PIXI.Text({
      text: `Starting ability: ${formatSkillName(origin.bonus)}`,
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0xffd74a },
    });
    bonus.x = 30;
    bonus.y = cardY + 50;
    card.addChild(bonus);
  }
  cardY += 80;

  // Slot
  const slotLabel = new PIXI.Text({
    text: 'SAVE SLOT',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  slotLabel.x = 30;
  slotLabel.y = cardY;
  card.addChild(slotLabel);

  const slot = saveSlots[selectedSlot];
  const slotValue = new PIXI.Text({
    text: `Slot ${selectedSlot + 1}${slot?.exists ? ' (Overwrite)' : ' (Empty)'}`,
    style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: slot?.exists ? 0xffd74a : 0x4aff4a, fontWeight: 'bold' },
  });
  slotValue.x = 30;
  slotValue.y = cardY + 22;
  card.addChild(slotValue);

  y += 340;

  // Begin button
  const beginBtn = new PIXI.Graphics();
  beginBtn.roundRect((width - 280) / 2, y, 280, 56, 12);
  beginBtn.fill({ color: 0x2a1a3a, alpha: 1 });
  beginBtn.stroke({ color: 0xc84aff, width: 3 });
  beginBtn.eventMode = 'static';
  beginBtn.cursor = 'pointer';
  container.addChild(beginBtn);

  const beginText = new PIXI.Text({
    text: 'BEGIN JOURNEY',
    style: { fontFamily: 'Georgia, serif', fontSize: 20, fill: 0xc84aff, fontWeight: 'bold', letterSpacing: 2 },
  });
  beginText.anchor.set(0.5);
  beginText.x = width / 2;
  beginText.y = y + 30;
  container.addChild(beginText);

  beginBtn.on('pointerdown', () => {
    onBeginJourney();
  });

  // Pulse animation
  let pulseTime = 0;
  const animatePulse = () => {
    pulseTime += 0.05;
    const alpha = 0.7 + Math.sin(pulseTime) * 0.3;
    beginBtn.clear();
    beginBtn.roundRect((width - 280) / 2, y, 280, 56, 12);
    beginBtn.fill({ color: 0x2a1a3a, alpha: 1 });
    beginBtn.stroke({ color: 0xc84aff, width: 3, alpha });
    requestAnimationFrame(animatePulse);
  };
  animatePulse();
}

function drawNavButtons(panelX: number, y: number, panelWidth: number): void {
  if (!newGameContainer) return;

  // Back button
  if (currentStep > 0) {
    const backBtn = new PIXI.Graphics();
    backBtn.roundRect(panelX + 30, y, 120, 44, 8);
    backBtn.fill({ color: 0x2a2a3a, alpha: 1 });
    backBtn.stroke({ color: 0x6a5a7a, width: 2 });
    backBtn.eventMode = 'static';
    backBtn.cursor = 'pointer';
    newGameContainer.addChild(backBtn);

    const backText = new PIXI.Text({
      text: 'BACK',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x8a7a9a, fontWeight: 'bold' },
    });
    backText.anchor.set(0.5);
    backText.x = panelX + 90;
    backText.y = y + 22;
    newGameContainer.addChild(backText);

    backBtn.on('pointerdown', () => {
      currentStep--;
      nameInputActive = false;
      drawStepIndicator(panelX, panelX + 80, panelWidth);
      drawStepContent(panelX, panelX, panelWidth, 650);
      emit('ui:sfx', { id: 'menu_back' });
    });
  }

  // Next/Confirm button
  if (currentStep < steps.length - 1) {
    const canProceed = canProceedToNext();
    const nextBtn = new PIXI.Graphics();
    nextBtn.roundRect(panelX + panelWidth - 150, y, 120, 44, 8);
    nextBtn.fill({ color: canProceed ? 0x2a3a2a : 0x1a1510, alpha: 1 });
    nextBtn.stroke({ color: canProceed ? 0x4aff4a : 0x3a302a, width: canProceed ? 2 : 1 });
    nextBtn.eventMode = 'static';
    nextBtn.cursor = canProceed ? 'pointer' : 'default';
    newGameContainer.addChild(nextBtn);

    const nextText = new PIXI.Text({
      text: 'NEXT',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: canProceed ? 0x4aff4a : 0x5a4a3a, fontWeight: 'bold' },
    });
    nextText.anchor.set(0.5);
    nextText.x = panelX + panelWidth - 90;
    nextText.y = y + 22;
    newGameContainer.addChild(nextText);

    if (canProceed) {
      nextBtn.on('pointerdown', () => {
        currentStep++;
        nameInputActive = false;
        drawStepIndicator(panelX, panelX + 80, panelWidth);
        drawStepContent(panelX, panelX, panelWidth, 650);
        drawNavButtons(panelX, y, panelWidth);
        emit('ui:sfx', { id: 'menu_confirm' });
      });
    }
  }
}

function canProceedToNext(): boolean {
  switch (currentStep) {
    case 0: return true; // Slot always selectable
    case 1: return true; // Difficulty always selectable
    case 2: return playerName.trim().length > 0 && playerName.length <= 20;
    case 3: return true; // Origin always selectable
    case 4: return true;
    default: return false;
  }
}

function onBeginJourney(): void {
  // Create new game state
  const state = getGameState();
  state.player.name = playerName.trim() || 'Weaver';
  state.player.origin = origins[selectedOrigin].id;
  state.settings.difficulty = difficulties[selectedDifficulty].id;
  state.flags.newGame = true;
  state.stats.playtime = 0;

  // Apply origin bonus
  if (origins[selectedOrigin].bonus) {
    state.signatureMechanic.threadSkills.push(origins[selectedOrigin].bonus);
  }

  // Apply difficulty settings
  applyDifficultySettings(difficulties[selectedDifficulty].id);

  // Save to slot
  SaveSystem.saveGame(selectedSlot, { ...state, meta: { ...state.meta, newGame: true } });

  // Start game
  emit('scene:switch', { scene: SceneType.PLAYING, transition: Transitions.fade(500) });
  emit('ui:sfx', { id: 'menu_confirm' });
}

function applyDifficultySettings(difficultyId: string): void {
  const state = getGameState();
  state.settings.difficulty = difficultyId;

  switch (difficultyId) {
    case 'story':
      state.signatureMechanic.unravel.powerRegen = 5;
      state.signatureMechanic.reweave.costReduction = 1;
      state.settings.combatAssist = true;
      state.settings.puzzleHints = true;
      break;
    case 'explorer':
      state.signatureMechanic.unravel.powerRegen = 3;
      state.signatureMechanic.reweave.costReduction = 0;
      state.settings.combatAssist = false;
      state.settings.puzzleHints = true;
      break;
    case 'weaver':
      state.signatureMechanic.unravel.powerRegen = 1;
      state.signatureMechanic.reweave.costReduction = 0;
      state.settings.combatAssist = false;
      state.settings.puzzleHints = false;
      break;
    case 'architect':
      state.settings.permadeath = true;
      state.settings.autoSave = 'Off';
      state.signatureMechanic.unravel.powerRegen = 1;
      state.signatureMechanic.reweave.costReduction = 0;
      break;
  }
}

function generateRandomName(): string {
  const prefixes = ['Ael', 'Bryn', 'Cael', 'Dara', 'Eryn', 'Fae', 'Gwyn', 'Hal', 'Iris', 'Jor', 'Kai', 'Lyn', 'Mae', 'Nyx', 'Ori', 'Pax', 'Quin', 'Rae', 'Syl', 'Tha', 'Uma', 'Vex', 'Wyn', 'Xan', 'Yve', 'Zoe'];
  const suffixes = ['ara', 'en', 'ith', 'ora', 'wyn', 'ian', 'elle', 'on', 'ia', 'us', 'ith', 'ara', 'en', 'ora', 'wyn', 'ian'];
  return prefixes[Math.floor(Math.random() * prefixes.length)] + suffixes[Math.floor(Math.random() * suffixes.length)];
}

function formatSkillName(skillId: string): string {
  const names: Record<string, string> = {
    thread_sight: 'Thread Sight',
    thread_pull: 'Thread Pull',
    thread_sense: 'Thread Sense',
    thread_weave: 'Thread Weave',
    thread_echo: 'Thread Echo',
    thread_silence: 'Thread Silence',
    thread_transfer: 'Thread Transfer',
    thread_mastery: 'Thread Mastery',
  };
  return names[skillId] || skillId;
}

function formatRegionName(region: string): string {
  return region.charAt(0).toUpperCase() + region.slice(1).replace(/_/g, ' ');
}

function formatPlaytime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
    on('input:text', onTextInput),
    on('input:keydown', onKeyDown),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onLeft(): void {
  if (currentStep === 0) {
    selectedSlot = (selectedSlot - 1 + saveSlots.length) % saveSlots.length;
    drawStepContent(0, 0, 900, 650);
  } else if (currentStep === 1) {
    selectedDifficulty = (selectedDifficulty - 1 + difficulties.length) % difficulties.length;
    drawStepContent(0, 0, 900, 650);
  } else if (currentStep === 3) {
    selectedOrigin = (selectedOrigin - 1 + origins.length) % origins.length;
    drawStepContent(0, 0, 900, 650);
  }
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onRight(): void {
  if (currentStep === 0) {
    selectedSlot = (selectedSlot + 1) % saveSlots.length;
    drawStepContent(0, 0, 900, 650);
  } else if (currentStep === 1) {
    selectedDifficulty = (selectedDifficulty + 1) % difficulties.length;
    drawStepContent(0, 0, 900, 650);
  } else if (currentStep === 3) {
    selectedOrigin = (selectedOrigin + 1) % origins.length;
    drawStepContent(0, 0, 900, 650);
  }
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onUp(): void {
  if (currentStep === 0) onLeft();
  else if (currentStep === 1) onLeft();
  else if (currentStep === 3) onLeft();
}

function onDown(): void {
  if (currentStep === 0) onRight();
  else if (currentStep === 1) onRight();
  else if (currentStep === 3) onRight();
}

function onConfirm(): void {
  if (currentStep < steps.length - 1 && canProceedToNext()) {
    currentStep++;
    nameInputActive = false;
    drawStepContent(0, 0, 900, 650);
    drawNavButtons(0, 0, 900);
    emit('ui:sfx', { id: 'menu_confirm' });
  } else if (currentStep === steps.length - 1) {
    onBeginJourney();
  }
}

function onBack(): void {
  if (currentStep > 0) {
    currentStep--;
    nameInputActive = false;
    drawStepContent(0, 0, 900, 650);
    drawNavButtons(0, 0, 900);
    emit('ui:sfx', { id: 'menu_back' });
  } else {
    emit('scene:pop', { transition: Transitions.fade(200) });
  }
}

function onTextInput(text: string): void {
  if (nameInputActive && currentStep === 2) {
    if (playerName.length < 20) {
      playerName += text;
      drawStepContent(0, 0, 900, 650);
    }
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if (nameInputActive && currentStep === 2) {
    if (e.key === 'Backspace') {
      playerName = playerName.slice(0, -1);
      drawStepContent(0, 0, 900, 650);
    } else if (e.key === 'Enter') {
      nameInputActive = false;
      if (canProceedToNext()) {
        currentStep++;
        drawStepContent(0, 0, 900, 650);
        drawNavButtons(0, 0, 900);
        emit('ui:sfx', { id: 'menu_confirm' });
      }
    } else if (e.key === 'Escape') {
      nameInputActive = false;
      drawStepContent(0, 0, 900, 650);
    }
  }
}