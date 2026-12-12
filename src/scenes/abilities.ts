/**
 * Abilities Scene - UNRAVEL/REWEAVE signature mechanic, skills, thread manipulation
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

export function createAbilitiesScene(): Scene {
  let currentTab = 0;
  const tabs = ['Unravel', 'Reweave', 'Thread Skills', 'Resonance'];
  let selectedSkill = -1;
  let abilitiesContainer: PIXI.Container | null = null;
  let unravelMode = false;
  let unravelIntensity = 0;

  const scene: Scene = {
    type: SceneType.ABILITIES,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      abilitiesContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, abilitiesContainer);

      // Fullscreen background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x05050a, alpha: 0.98 });
      abilitiesContainer.addChild(bg);

      // Main panel
      const panelWidth = 1100;
      const panelHeight = 680;
      const panelX = (renderer.app.screen.width - panelWidth) / 2;
      const panelY = (renderer.app.screen.height - panelHeight) / 2;

      const panelBg = new PIXI.Graphics();
      panelBg.roundRect(panelX, panelY, panelWidth, panelHeight, 16);
      panelBg.fill({ color: 0x0a080f, alpha: 1 });
      panelBg.stroke({ color: 0x2a1a3a, width: 2 });
      abilitiesContainer.addChild(panelBg);

      // Title with thread effect
      const titleContainer = new PIXI.Container();
      titleContainer.x = panelX;
      titleContainer.y = panelY + 20;
      abilitiesContainer.addChild(titleContainer);

      const title = new PIXI.Text({
        text: 'THREAD SIGHT',
        style: { fontFamily: 'Georgia, serif', fontSize: 32, fontWeight: 'bold', fill: 0xc84aff, letterSpacing: 4 },
      });
      title.anchor.set(0.5);
      title.x = panelWidth / 2;
      titleContainer.addChild(title);

      const subtitle = new PIXI.Text({
        text: 'UNRAVEL  •  REWEAVE  •  RESONATE',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, letterSpacing: 2 },
      });
      subtitle.anchor.set(0.5);
      subtitle.x = panelWidth / 2;
      subtitle.y = 40;
      titleContainer.addChild(subtitle);

      // Resonance meter (top right)
      drawResonanceMeter(panelX + panelWidth - 220, panelY + 20);

      // Tab bar
      drawTabs(panelX, panelY + 80, panelWidth);

      // Content area
      drawContent(panelX, panelY, panelWidth, panelHeight);

      // Hint
      const hint = new PIXI.Text({
        text: '←→ Tabs  •  ↑↓ Select  •  Enter Activate  •  Hold U Unravel  •  Esc Close',
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x4a3a5a, align: 'center' },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = panelY + panelHeight - 20;
      hint.name = 'hint';
      abilitiesContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {
      // Animate resonance meter
      const meterFill = abilitiesContainer?.getChildByName('resonanceFill') as PIXI.Graphics;
      const meterText = abilitiesContainer?.getChildByName('resonanceText') as PIXI.Text;
      if (meterFill && meterText) {
        const state = getGameState();
        const resonance = state.signatureMechanic.resonance;
        meterFill.clear();
        meterFill.roundRect(0, 0, 180 * resonance, 12, 6);
        meterFill.fill({ color: 0xc84aff, alpha: 0.8 });
        meterText.text = `${Math.round(resonance * 100)}%`;
      }

      // Animate unravel intensity
      if (unravelMode) {
        unravelIntensity = Math.min(1, unravelIntensity + dt * 3);
      } else {
        unravelIntensity = Math.max(0, unravelIntensity - dt * 2);
      }
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.OVERLAY);
      cleanupInput();
    },
  };

  return scene;
}

function drawResonanceMeter(x: number, y: number): void {
  if (!abilitiesContainer) return;

  const meter = new PIXI.Container();
  meter.x = x;
  meter.y = y;
  meter.name = 'resonanceMeter';
  abilitiesContainer.addChild(meter);

  const label = new PIXI.Text({
    text: 'RESONANCE',
    style: { fontFamily: 'monospace', fontSize: 9, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  label.anchor.set(1, 0);
  label.x = 190;
  label.y = 2;
  meter.addChild(label);

  const bg = new PIXI.Graphics();
  bg.roundRect(0, 18, 180, 12, 6);
  bg.fill({ color: 0x1a102a, alpha: 1 });
  bg.stroke({ color: 0x3a2a5a, width: 1 });
  meter.addChild(bg);

  const fill = new PIXI.Graphics();
  fill.name = 'resonanceFill';
  fill.y = 18;
  meter.addChild(fill);

  const text = new PIXI.Text({
    text: '0%',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0xc84aff, fontWeight: 'bold' },
  });
  text.name = 'resonanceText';
  text.anchor.set(1, 0);
  text.x = 180;
  text.y = 18;
  meter.addChild(text);
}

function drawTabs(panelX: number, y: number, panelWidth: number): void {
  if (!abilitiesContainer) return;

  const tabContainer = new PIXI.Container();
  tabContainer.name = 'tabContainer';
  tabContainer.x = panelX + 30;
  tabContainer.y = y;
  abilitiesContainer.addChild(tabContainer);

  const tabWidth = 180;
  tabs.forEach((tab, index) => {
    const x = index * (tabWidth + 8);

    const bg = new PIXI.Graphics();
    bg.roundRect(x, 0, tabWidth, 40, 8);
    const active = index === currentTab;
    bg.fill({ color: active ? 0x1a102a : 0x0a080f, alpha: 1 });
    bg.stroke({ color: active ? 0xc84aff : 0x2a1a3a, width: active ? 2 : 1 });
    bg.name = `tab_${index}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    tabContainer.addChild(bg);

    const text = new PIXI.Text({
      text: tab,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: active ? 0xc84aff : 0x6a4a8a, fontWeight: active ? 'bold' : 'normal', align: 'center' },
    });
    text.anchor.set(0.5);
    text.x = x + tabWidth / 2;
    text.y = 20;
    text.name = `tab_text_${index}`;
    tabContainer.addChild(text);

    bg.on('pointerdown', () => {
      currentTab = index;
      selectedSkill = -1;
      updateTabs();
      drawContent(0, 0, panelWidth, 680);
      emit('ui:sfx', { id: 'menu_navigate' });
    });
  });
}

function updateTabs(): void {
  if (!abilitiesContainer) return;
  const tabContainer = abilitiesContainer.getChildByName('tabContainer') as PIXI.Container;
  if (!tabContainer) return;

  tabs.forEach((tab, index) => {
    const bg = tabContainer.getChildByName(`tab_${index}`) as PIXI.Graphics;
    const text = tabContainer.getChildByName(`tab_text_${index}`) as PIXI.Text;
    const active = index === currentTab;

    if (bg) {
      bg.clear();
      bg.roundRect(index * 188, 0, 180, 40, 8);
      bg.fill({ color: active ? 0x1a102a : 0x0a080f, alpha: 1 });
      bg.stroke({ color: active ? 0xc84aff : 0x2a1a3a, width: active ? 2 : 1 });
    }
    if (text) {
      text.style.fill = active ? 0xc84aff : 0x6a4a8a;
      text.style.fontWeight = active ? 'bold' : 'normal';
    }
  });
}

function drawContent(panelX: number, panelY: number, panelWidth: number, panelHeight: number): void {
  if (!abilitiesContainer) return;

  const existing = abilitiesContainer.getChildByName('contentContainer');
  if (existing) abilitiesContainer.removeChild(existing);

  const contentContainer = new PIXI.Container();
  contentContainer.name = 'contentContainer';
  contentContainer.x = panelX + 30;
  contentContainer.y = panelY + 140;
  abilitiesContainer.addChild(contentContainer);

  switch (currentTab) {
    case 0:
      drawUnravelTab(contentContainer, panelWidth - 60, panelHeight - 180);
      break;
    case 1:
      drawReweaveTab(contentContainer, panelWidth - 60, panelHeight - 180);
      break;
    case 2:
      drawThreadSkillsTab(contentContainer, panelWidth - 60, panelHeight - 180);
      break;
    case 3:
      drawResonanceTab(contentContainer, panelWidth - 60, panelHeight - 180);
      break;
  }
}

function drawUnravelTab(container: PIXI.Container, width: number, height: number): void {
  const state = getGameState();
  const unravel = state.signatureMechanic.unravel;

  let y = 0;

  // Unravel power indicator
  const powerContainer = new PIXI.Container();
  powerContainer.y = y;
  container.addChild(powerContainer);

  const powerLabel = new PIXI.Text({
    text: 'UNRAVEL POWER',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  powerLabel.x = 10;
  powerContainer.addChild(powerLabel);

  const powerValue = new PIXI.Text({
    text: `${unravel.power}/100`,
    style: { fontFamily: 'Georgia, serif', fontSize: 24, fill: 0xc84aff, fontWeight: 'bold' },
  });
  powerValue.x = 10;
  powerValue.y = 20;
  powerContainer.addChild(powerValue);

  // Power bar
  const powerBarBg = new PIXI.Graphics();
  powerBarBg.roundRect(10, 55, 300, 14, 7);
  powerBarBg.fill({ color: 0x1a102a, alpha: 1 });
  powerBarBg.stroke({ color: 0x3a2a5a, width: 1 });
  powerContainer.addChild(powerBarBg);

  const powerBarFill = new PIXI.Graphics();
  powerBarFill.roundRect(10, 55, 300 * (unravel.power / 100), 14, 7);
  powerBarFill.fill({ color: 0x4a9eff, alpha: 0.8 });
  powerContainer.addChild(powerBarFill);

  y += 90;

  // Unravel range
  const rangeContainer = new PIXI.Container();
  rangeContainer.y = y;
  container.addChild(rangeContainer);

  const rangeLabel = new PIXI.Text({
    text: 'PERCEPTION RANGE',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  rangeLabel.x = 10;
  rangeContainer.addChild(rangeLabel);

  const rangeValue = new PIXI.Text({
    text: `${unravel.range} tiles`,
    style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: 0x4a9eff, fontWeight: 'bold' },
  });
  rangeValue.x = 10;
  rangeValue.y = 20;
  rangeContainer.addChild(rangeValue);

  y += 70;

  // Active effects
  const effectsTitle = new PIXI.Text({
    text: 'ACTIVE UNRAVEL EFFECTS',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  effectsTitle.y = y;
  container.addChild(effectsTitle);
  y += 35;

  if (unravel.activeEffects.length === 0) {
    const none = new PIXI.Text({
      text: 'No active effects. Hold [U] to activate Unravel.',
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x5a4a6a, fontStyle: 'italic' },
    });
    none.y = y;
    container.addChild(none);
  } else {
    unravel.activeEffects.forEach((effect: any, i: number) => {
      const effectEntry = new PIXI.Container();
      effectEntry.y = y + i * 40;

      const icon = new PIXI.Graphics();
      icon.circle(15, 15, 12);
      icon.fill(getEffectColor(effect.type));
      effectEntry.addChild(icon);

      const name = new PIXI.Text({
        text: formatEffectName(effect.type),
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xe8dcc8, fontWeight: 'bold' },
      });
      name.x = 40;
      name.y = 5;
      effectEntry.addChild(name);

      const desc = new PIXI.Text({
        text: effect.description,
        style: { fontFamily: 'Georgia, serif', fontSize: 11, fill: 0x8a7a9a },
      });
      desc.x = 40;
      desc.y = 22;
      effectEntry.addChild(desc);

      container.addChild(effectEntry);
    });
  }

  y += Math.max(60, unravel.activeEffects.length * 40 + 20);

  // Controls
  const controlsTitle = new PIXI.Text({
    text: 'CONTROLS',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  controlsTitle.y = y;
  container.addChild(controlsTitle);
  y += 30;

  const controls = [
    { key: 'Hold [U]', desc: 'Activate Unravel (drains power over time)' },
    { key: 'Release [U]', desc: 'Deactivate Unravel (power regenerates)' },
    { key: 'Click Thread', desc: 'Inspect thread details' },
    { key: 'Right-Click Thread', desc: 'Mark thread for Reweave' },
  ];

  controls.forEach(c => {
    const ctrl = new PIXI.Container();
    ctrl.y = y;
    container.addChild(ctrl);

    const key = new PIXI.Text({
      text: c.key,
      style: { fontFamily: 'monospace', fontSize: 12, fill: 0xc84aff },
    });
    key.x = 20;
    ctrl.addChild(key);

    const desc = new PIXI.Text({
      text: c.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0xa898b8 },
    });
    desc.x = 160;
    desc.y = 1;
    ctrl.addChild(desc);

    y += 28;
  });
}

function drawReweaveTab(container: PIXI.Container, width: number, height: number): void {
  const state = getGameState();
  const reweave = state.signatureMechanic.reweave;

  let y = 0;

  // Reweave capacity
  const capContainer = new PIXI.Container();
  capContainer.y = y;
  container.addChild(capContainer);

  const capLabel = new PIXI.Text({
    text: 'REWEAVE CAPACITY',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a, letterSpacing: 1 },
  });
  capLabel.x = 10;
  capContainer.addChild(capLabel);

  const capValue = new PIXI.Text({
    text: `${reweave.capacity}/5`,
    style: { fontFamily: 'Georgia, serif', fontSize: 24, fill: 0xffd74a, fontWeight: 'bold' },
  });
  capValue.x = 10;
  capValue.y = 20;
  capContainer.addChild(capValue);

  // Capacity slots
  for (let i = 0; i < 5; i++) {
    const slot = new PIXI.Graphics();
    slot.roundRect(10 + i * 62, 55, 56, 56, 8);
    const filled = i < reweave.capacity;
    slot.fill({ color: filled ? 0x2a203a : 0x1a102a, alpha: 1 });
    slot.stroke({ color: filled ? 0xffd74a : 0x3a2a5a, width: filled ? 2 : 1 });
    capContainer.addChild(slot);

    if (filled) {
      const dot = new PIXI.Graphics();
      dot.circle(10 + i * 62 + 28, 83, 14);
      dot.fill(0xffd74a);
      capContainer.addChild(dot);
    }
  }

  y += 130;

  // Available actions
  const actionsTitle = new PIXI.Text({
    text: 'REWEAVE ACTIONS',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  actionsTitle.y = y;
  container.addChild(actionsTitle);
  y += 35;

  const actions = [
    { id: 'restore', name: 'RESTORE', desc: 'Mend a broken thread to its original state', cost: 1, color: 0x4aff4a, unlocked: reweave.unlockedActions.includes('restore') },
    { id: 'alter', name: 'ALTER', desc: 'Change a thread\'s properties or destination', cost: 2, color: 0x4a9eff, unlocked: reweave.unlockedActions.includes('alter') },
    { id: 'sever', name: 'SEVER', desc: 'Cut a thread permanently', cost: 1, color: 0xff6b6b, unlocked: reweave.unlockedActions.includes('sever') },
    { id: 'bind', name: 'BIND', desc: 'Connect two separate threads together', cost: 2, color: 0xc84aff, unlocked: reweave.unlockedActions.includes('bind') },
    { id: 'create', name: 'CREATE', desc: 'Weave a new thread from raw resonance', cost: 3, color: 0xffd74a, unlocked: reweave.unlockedActions.includes('create') },
  ];

  actions.forEach((action, i) => {
    const actionEntry = new PIXI.Container();
    actionEntry.y = y + i * 70;

    // Background
    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, width, 62, 8);
    bg.fill({ color: action.unlocked ? 0x1a102a : 0x0a080f, alpha: 1 });
    bg.stroke({ color: action.unlocked ? action.color : 0x3a2a5a, width: action.unlocked ? 2 : 1 });
    actionEntry.addChild(bg);

    // Lock overlay
    if (!action.unlocked) {
      const lock = new PIXI.Graphics();
      lock.roundRect(0, 0, width, 62, 8);
      lock.fill({ color: 0x000000, alpha: 0.6 });
      actionEntry.addChild(lock);

      const lockIcon = new PIXI.Text({
        text: '🔒',
        style: { fontSize: 20 },
      });
      lockIcon.anchor.set(0.5);
      lockIcon.x = width / 2;
      lockIcon.y = 31;
      actionEntry.addChild(lockIcon);
    }

    // Name
    const name = new PIXI.Text({
      text: action.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: action.unlocked ? action.color : 0x5a4a6a, fontWeight: 'bold' },
    });
    name.x = 20;
    name.y = 8;
    actionEntry.addChild(name);

    // Cost
    const cost = new PIXI.Text({
      text: `Cost: ${action.cost} slot${action.cost > 1 ? 's' : ''}`,
      style: { fontFamily: 'monospace', fontSize: 11, fill: action.unlocked ? 0x8a7a9a : 0x5a4a6a },
    });
    cost.x = 20;
    cost.y = 38;
    actionEntry.addChild(cost);

    // Description
    const desc = new PIXI.Text({
      text: action.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: action.unlocked ? 0xa898b8 : 0x5a4a6a },
    });
    desc.x = 180;
    desc.y = 10;
    desc.style.wordWrap = true;
    desc.style.wordWrapWidth = width - 200;
    actionEntry.addChild(desc);

    // Key hint
    const keyHint = new PIXI.Text({
      text: `[${i + 1}]`,
      style: { fontFamily: 'monospace', fontSize: 14, fill: action.unlocked ? action.color : 0x5a4a6a, fontWeight: 'bold' },
    });
    keyHint.anchor.set(1, 0);
    keyHint.x = width - 20;
    keyHint.y = 8;
    actionEntry.addChild(keyHint);

    if (action.unlocked) {
      actionEntry.eventMode = 'static';
      actionEntry.cursor = 'pointer';
      actionEntry.on('pointerdown', () => {
        emit('signature:selectReweave', { action: action.id });
        emit('ui:sfx', { id: 'menu_confirm' });
      });
    }

    container.addChild(actionEntry);
  });

  y += actions.length * 70 + 20;

  // Marked threads
  const markedTitle = new PIXI.Text({
    text: 'MARKED FOR REWEAVE',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  markedTitle.y = y;
  container.addChild(markedTitle);
  y += 30;

  if (reweave.markedThreads.length === 0) {
    const none = new PIXI.Text({
      text: 'No threads marked. Use Unravel to find threads, then right-click to mark.',
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x5a4a6a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 20 },
    });
    none.y = y;
    container.addChild(none);
  } else {
    reweave.markedThreads.forEach((thread: any, i: number) => {
      const entry = new PIXI.Container();
      entry.y = y + i * 35;

      const icon = new PIXI.Graphics();
      icon.circle(15, 12, 10);
      icon.fill(getThreadTypeColor(thread.type));
      entry.addChild(icon);

      const name = new PIXI.Text({
        text: thread.name,
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xe8dcc8 },
      });
      name.x = 35;
      name.y = 3;
      entry.addChild(name);

      const region = new PIXI.Text({
        text: thread.region,
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a4a8a },
      });
      region.x = 35;
      region.y = 20;
      entry.addChild(region);

      const removeBtn = new PIXI.Text({
        text: '✕',
        style: { fontFamily: 'monospace', fontSize: 12, fill: 0xff6b6b },
      });
      removeBtn.anchor.set(1, 0);
      removeBtn.x = width - 10;
      removeBtn.y = 3;
      removeBtn.eventMode = 'static';
      removeBtn.cursor = 'pointer';
      removeBtn.on('pointerdown', () => {
        emit('signature:unmarkThread', { threadId: thread.id });
        emit('ui:sfx', { id: 'menu_back' });
      });
      entry.addChild(removeBtn);

      container.addChild(entry);
    });
  }
}

function drawThreadSkillsTab(container: PIXI.Container, width: number, height: number): void {
  const state = getGameState();
  const skills = state.signatureMechanic.threadSkills;

  let y = 0;

  const skillsList = [
    { id: 'thread_sight', name: 'Thread Sight', desc: 'See all threads in range. Reveals hidden connections.', tier: 1, unlocked: skills.includes('thread_sight'), maxTier: 3 },
    { id: 'thread_pull', name: 'Thread Pull', desc: 'Gently tug a thread to manipulate objects at a distance.', tier: 1, unlocked: skills.includes('thread_pull'), maxTier: 3 },
    { id: 'thread_sense', name: 'Thread Sense', desc: 'Feel the emotional resonance of threads. Detect lies.', tier: 2, unlocked: skills.includes('thread_sense'), maxTier: 3 },
    { id: 'thread_weave', name: 'Thread Weave', desc: 'Create temporary thread bridges. Cross gaps.', tier: 2, unlocked: skills.includes('thread_weave'), maxTier: 3 },
    { id: 'thread_echo', name: 'Thread Echo', desc: 'Replay a thread\'s recent history. Witness past events.', tier: 3, unlocked: skills.includes('thread_echo'), maxTier: 3 },
    { id: 'thread_silence', name: 'Thread Silence', desc: 'Mute a thread. Prevents detection and alarms.', tier: 3, unlocked: skills.includes('thread_silence'), maxTier: 3 },
    { id: 'thread_transfer', name: 'Thread Transfer', desc: 'Move a thread\'s anchor point. Relocate connections.', tier: 3, unlocked: skills.includes('thread_transfer'), maxTier: 3 },
    { id: 'thread_mastery', name: 'Thread Mastery', desc: 'Ultimate technique. Combine any two Reweave actions.', tier: 4, unlocked: skills.includes('thread_mastery'), maxTier: 4 },
  ];

  skillsList.forEach((skill, i) => {
    const tier = skill.tier;
    const unlocked = skill.unlocked;
    const progress = state.signatureMechanic.skillProgress[skill.id] || 0;

    const entry = new PIXI.Container();
    entry.y = y + i * 80;

    // Background
    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, width, 72, 8);
    bg.fill({ color: unlocked ? 0x1a102a : 0x0a080f, alpha: 1 });
    bg.stroke({ color: unlocked ? getTierColor(tier) : 0x3a2a5a, width: unlocked ? 2 : 1 });
    entry.addChild(bg);

    // Tier indicator
    const tierBg = new PIXI.Graphics();
    tierBg.circle(40, 36, 18);
    tierBg.fill(getTierColor(tier));
    entry.addChild(tierBg);

    const tierText = new PIXI.Text({
      text: tier.toString(),
      style: { fontFamily: 'monospace', fontSize: 12, fill: 0x0a080f, fontWeight: 'bold' },
    });
    tierText.anchor.set(0.5);
    tierText.x = 40;
    tierText.y = 30;
    entry.addChild(tierText);

    // Name
    const name = new PIXI.Text({
      text: skill.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: unlocked ? 0xe8dcc8 : 0x5a4a6a, fontWeight: 'bold' },
    });
    name.x = 75;
    name.y = 8;
    entry.addChild(name);

    // Description
    const desc = new PIXI.Text({
      text: skill.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: unlocked ? 0xa898b8 : 0x5a4a6a },
    });
    desc.x = 75;
    desc.y = 30;
    desc.style.wordWrap = true;
    desc.style.wordWrapWidth = width - 100;
    entry.addChild(desc);

    // Progress bar
    if (unlocked && progress < 100) {
      const progBg = new PIXI.Graphics();
      progBg.roundRect(75, 54, 200, 8, 4);
      progBg.fill({ color: 0x1a102a, alpha: 1 });
      entry.addChild(progBg);

      const progFill = new PIXI.Graphics();
      progFill.roundRect(75, 54, 200 * (progress / 100), 8, 4);
      progFill.fill(getTierColor(tier));
      entry.addChild(progFill);

      const progText = new PIXI.Text({
        text: `${progress}%`,
        style: { fontFamily: 'monospace', fontSize: 9, fill: 0x6a4a8a },
      });
      progText.x = 285;
      progText.y = 52;
      entry.addChild(progText);
    } else if (!unlocked) {
      const lockText = new PIXI.Text({
        text: 'LOCKED — Reach Resonance Tier ' + tier,
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x5a4a6a, fontStyle: 'italic' },
      });
      lockText.x = 75;
      lockText.y = 52;
      entry.addChild(lockText);
    } else {
      const maxText = new PIXI.Text({
        text: 'MASTERED',
        style: { fontFamily: 'monospace', fontSize: 10, fill: getTierColor(tier), fontWeight: 'bold' },
      });
      maxText.x = 75;
      maxText.y = 52;
      entry.addChild(maxText);
    }

    container.addChild(entry);
  });
}

function drawResonanceTab(container: PIXI.Container, width: number, height: number): void {
  const state = getGameState();
  const resonance = state.signatureMechanic.resonance;

  let y = 0;

  // Large resonance circle
  const circleContainer = new PIXI.Container();
  circleContainer.x = width / 2;
  circleContainer.y = 100;
  container.addChild(circleContainer);

  // Outer ring
  const outerRing = new PIXI.Graphics();
  outerRing.circle(0, 0, 80);
  outerRing.stroke({ color: 0xc84aff, width: 3, alpha: 0.3 });
  circleContainer.addChild(outerRing);

  // Progress ring
  const progressRing = new PIXI.Graphics();
  const angle = resonance * Math.PI * 2 - Math.PI / 2;
  progressRing.moveTo(0, 0);
  progressRing.arc(0, 0, 80, -Math.PI / 2, angle);
  progressRing.stroke({ color: 0xc84aff, width: 6, cap: 'round' });
  circleContainer.addChild(progressRing);

  // Inner circle
  const innerCircle = new PIXI.Graphics();
  innerCircle.circle(0, 0, 50);
  innerCircle.fill({ color: 0x1a102a, alpha: 1 });
  innerCircle.stroke({ color: 0xc84aff, width: 2 });
  circleContainer.addChild(innerCircle);

  // Resonance value
  const resText = new PIXI.Text({
    text: `${Math.round(resonance * 100)}%`,
    style: { fontFamily: 'Georgia, serif', fontSize: 36, fill: 0xc84aff, fontWeight: 'bold' },
  });
  resText.anchor.set(0.5);
  circleContainer.addChild(resText);

  const resLabel = new PIXI.Text({
    text: 'RESONANCE',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, letterSpacing: 2 },
  });
  resLabel.anchor.set(0.5);
  resLabel.y = 45;
  circleContainer.addChild(resLabel);

  y += 220;

  // Tier benefits
  const tierTitle = new PIXI.Text({
    text: 'RESONANCE TIERS',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  tierTitle.y = y;
  container.addChild(tierTitle);
  y += 35;

  const tiers = [
    { level: 1, name: 'Awakening', threshold: 0.15, desc: 'Unlock Tier 1 Thread Skills. Unravel range +1.', unlocked: resonance >= 0.15 },
    { level: 2, name: 'Attunement', threshold: 0.35, desc: 'Unlock Tier 2 Thread Skills. Reweave capacity +1.', unlocked: resonance >= 0.35 },
    { level: 3, name: 'Harmony', threshold: 0.55, desc: 'Unlock Tier 3 Thread Skills. Unravel power regen +50%.', unlocked: resonance >= 0.55 },
    { level: 4, name: 'Resonance', threshold: 0.75, desc: 'Unlock Tier 4 Thread Skills. Reweave cost -1.', unlocked: resonance >= 0.75 },
    { level: 5, name: 'Transcendence', threshold: 1.0, desc: 'Unlock Mastery. All threads visible. True ending accessible.', unlocked: resonance >= 1.0 },
  ];

  tiers.forEach((tier, i) => {
    const entry = new PIXI.Container();
    entry.y = y + i * 55;

    // Tier number
    const numBg = new PIXI.Graphics();
    numBg.circle(30, 22, 16);
    numBg.fill(tier.unlocked ? getTierColor(tier.level) : 0x3a2a5a);
    entry.addChild(numBg);

    const numText = new PIXI.Text({
      text: tier.level.toString(),
      style: { fontFamily: 'monospace', fontSize: 12, fill: tier.unlocked ? 0x0a080f : 0x5a4a6a, fontWeight: 'bold' },
    });
    numText.anchor.set(0.5);
    numText.x = 30;
    numText.y = 16;
    entry.addChild(numText);

    // Name
    const name = new PIXI.Text({
      text: tier.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: tier.unlocked ? 0xe8dcc8 : 0x6a5a7a, fontWeight: 'bold' },
    });
    name.x = 60;
    name.y = 8;
    entry.addChild(name);

    // Threshold
    const thresh = new PIXI.Text({
      text: `${Math.round(tier.threshold * 100)}%`,
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a },
    });
    thresh.x = 60;
    thresh.y = 32;
    entry.addChild(thresh);

    // Description
    const desc = new PIXI.Text({
      text: tier.desc,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: tier.unlocked ? 0xa898b8 : 0x5a4a6a },
    });
    desc.x = 140;
    desc.y = 10;
    desc.style.wordWrap = true;
    desc.style.wordWrapWidth = width - 160;
    entry.addChild(desc);

    // Status
    const status = new PIXI.Text({
      text: tier.unlocked ? 'UNLOCKED' : 'LOCKED',
      style: { fontFamily: 'monospace', fontSize: 10, fill: tier.unlocked ? 0x4aff4a : 0xff6b6b, fontWeight: 'bold' },
    });
    status.anchor.set(1, 0);
    status.x = width - 10;
    status.y = 10;
    entry.addChild(status);

    container.addChild(entry);
  });

  y += tiers.length * 55 + 20;

  // Resonance sources
  const sourcesTitle = new PIXI.Text({
    text: 'RESONANCE SOURCES',
    style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a4a8a, fontWeight: 'bold', letterSpacing: 1 },
  });
  sourcesTitle.y = y;
  container.addChild(sourcesTitle);
  y += 30;

  const sources = [
    'Discovering new threads (+1% each)',
    'Completing quests (+3-5%)',
    'Deepening NPC relationships (+2% per tier)',
    'Learning songs (+3%)',
    'Finding Loom Pieces (+10%)',
    'Making meaningful Reweave choices (+5%)',
    'Exploring all regions fully (+5% each)',
  ];

  sources.forEach((source, i) => {
    const text = new PIXI.Text({
      text: `• ${source}`,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x8a7a9a },
    });
    text.x = 20;
    text.y = y + i * 24;
    container.addChild(text);
  });
}

function getEffectColor(type: string): number {
  const colors: Record<string, number> = {
    reveal: 0x4a9eff,
    highlight: 0xffd74a,
    sense: 0xc84aff,
    pull: 0x4aff4a,
  };
  return colors[type] || 0x8a7a9a;
}

function formatEffectName(type: string): string {
  const names: Record<string, string> = {
    reveal: 'Thread Reveal',
    highlight: 'Important Thread Highlight',
    sense: 'Emotional Resonance Sense',
    pull: 'Thread Pull',
  };
  return names[type] || type;
}

function getThreadTypeColor(type: string): number {
  const colors: Record<string, number> = {
    Memory: 0x4a9eff,
    Object: 0xffd74a,
    Creature: 0xff6b6b,
    Place: 0x4aff4a,
    Event: 0xc84aff,
  };
  return colors[type] || 0x8a7a9a;
}

function getTierColor(tier: number): number {
  const colors: Record<number, number> = {
    1: 0x4a9eff,
    2: 0x4aff4a,
    3: 0xc84aff,
    4: 0xffd74a,
  };
  return colors[tier] || 0x8a7a9a;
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
    on('input:action:abilities', onBack),
    on('input:action:unravel', onUnravel),
    on('input:action:unravelUp', onUnravelUp),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onLeft(): void {
  currentTab = (currentTab - 1 + tabs.length) % tabs.length;
  selectedSkill = -1;
  updateTabs();
  drawContent(0, 0, 1100, 680);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onRight(): void {
  currentTab = (currentTab + 1) % tabs.length;
  selectedSkill = -1;
  updateTabs();
  drawContent(0, 0, 1100, 680);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onUp(): void {
  if (currentTab === 2) {
    const skills = getGameState().signatureMechanic.threadSkills;
    if (selectedSkill > 0) {
      selectedSkill--;
      drawContent(0, 0, 1100, 680);
      emit('ui:sfx', { id: 'menu_navigate' });
    }
  }
}

function onDown(): void {
  if (currentTab === 2) {
    const maxSkills = 8;
    if (selectedSkill < maxSkills - 1) {
      selectedSkill++;
      drawContent(0, 0, 1100, 680);
      emit('ui:sfx', { id: 'menu_navigate' });
    }
  }
}

function onConfirm(): void {
  if (currentTab === 1) {
    // Reweave tab - activate selected action
    emit('ui:sfx', { id: 'menu_confirm' });
  } else if (currentTab === 2 && selectedSkill >= 0) {
    // Upgrade skill
    emit('signature:upgradeSkill', { skillIndex: selectedSkill });
    emit('ui:sfx', { id: 'menu_confirm' });
  }
}

function onBack(): void {
  emit('scene:pop', { transition: Transitions.fade(200) });
}

function onUnravel(): void {
  unravelMode = true;
  emit('signature:unravelStart');
}

function onUnravelUp(): void {
  unravelMode = false;
  emit('signature:unravelEnd');
}