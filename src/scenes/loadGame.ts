/**
 * Load Game Scene - Save slot selection, save details, import/export
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import { SaveSystem } from '../core/save.js';
import * as PIXI from 'pixi.js';

export function createLoadGameScene(): Scene {
  let selectedSlot = 0;
  let showDetails = false;
  let showConfirmDelete = false;
  let showImportDialog = false;
  let loadGameContainer: PIXI.Container | null = null;
  let saveSlots: any[] = [];

  const scene: Scene = {
    type: SceneType.LOAD_GAME,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      // Load save slots
      saveSlots = SaveSystem.getSaveSlots();

      loadGameContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, loadGameContainer);

      // Background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x0a0a12, alpha: 0.95 });
      loadGameContainer.addChild(bg);

      // Panel
      const panelWidth = 1000;
      const panelHeight = 650;
      const panelX = (renderer.app.screen.width - panelWidth) / 2;
      const panelY = (renderer.app.screen.height - panelHeight) / 2;

      const panelBg = new PIXI.Graphics();
      panelBg.roundRect(panelX, panelY, panelWidth, panelHeight, 12);
      panelBg.fill({ color: 0x1a1510, alpha: 1 });
      panelBg.stroke({ color: 0x3a302a, width: 2 });
      loadGameContainer.addChild(panelBg);

      // Title
      const title = new PIXI.Text({
        text: 'LOAD GAME',
        style: { fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 'bold', fill: 0xe8dcc8 },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = panelY + 35;
      loadGameContainer.addChild(title);

      // Save slots
      drawSaveSlots(panelX, panelY, panelWidth, panelHeight);

      // Detail panel (right side)
      drawDetailPanel(panelX + panelWidth - 370, panelY + 120, 350, panelHeight - 200);

      // Bottom buttons
      drawBottomButtons(panelX, panelY + panelHeight - 80, panelWidth);

      // Hint
      const hint = new PIXI.Text({
        text: '↑↓ Select  •  Enter Load  •  D Delete  •  I Import  •  E Export  •  Esc Back',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x5a4a3a, align: 'center' },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = panelY + panelHeight - 20;
      hint.name = 'hint';
      loadGameContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {
      // Animate slot highlights
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.OVERLAY);
      cleanupInput();
    },
  };

  return scene;
}

function drawSaveSlots(panelX: number, panelY: number, panelWidth: number, panelHeight: number): void {
  if (!loadGameContainer) return;

  const existing = loadGameContainer.getChildByName('slotsContainer');
  if (existing) loadGameContainer.removeChild(existing);

  const slotsContainer = new PIXI.Container();
  slotsContainer.name = 'slotsContainer';
  slotsContainer.x = panelX + 30;
  slotsContainer.y = panelY + 100;
  loadGameContainer.addChild(slotsContainer);

  const slotWidth = 580;
  const slotHeight = 110;
  const gap = 15;

  saveSlots.forEach((slot, index) => {
    const entry = new PIXI.Container();
    entry.y = index * (slotHeight + gap);
    entry.name = `slot_${index}`;

    // Background
    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, slotWidth, slotHeight, 8);
    const isSelected = index === selectedSlot;
    const isEmpty = !slot.exists;
    bg.fill({ color: isEmpty ? 0x151218 : (isSelected ? 0x2a3a2a : 0x1a1510), alpha: 1 });
    bg.stroke({ color: isSelected ? 0x4a9eff : (isEmpty ? 0x3a302a : 0x3a302a), width: isSelected ? 2 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    if (isEmpty) {
      // Empty slot
      const emptyText = new PIXI.Text({
        text: `SLOT ${index + 1} — EMPTY`,
        style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: 0x5a4a3a, fontWeight: 'bold' },
      });
      emptyText.anchor.set(0.5);
      emptyText.x = slotWidth / 2;
      emptyText.y = slotHeight / 2;
      entry.addChild(emptyText);

      const newGameHint = new PIXI.Text({
        text: 'Press Enter to start New Game',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a5a4a },
      });
      newGameHint.anchor.set(0.5);
      newGameHint.x = slotWidth / 2;
      newGameHint.y = slotHeight / 2 + 30;
      entry.addChild(newGameHint);
    } else {
      // Filled slot
      // Slot number
      const slotNum = new PIXI.Text({
        text: `SLOT ${index + 1}`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x4a9eff, fontWeight: 'bold' },
      });
      slotNum.x = 20;
      slotNum.y = 12;
      entry.addChild(slotNum);

      // Region/Location
      const location = new PIXI.Text({
        text: slot.data?.currentRegion ? formatRegionName(slot.data.currentRegion) : 'Unknown',
        style: { fontFamily: 'Georgia, serif', fontSize: 20, fill: 0xe8dcc8, fontWeight: 'bold' },
      });
      location.x = 20;
      location.y = 30;
      entry.addChild(location);

      // Playtime
      const playtime = new PIXI.Text({
        text: formatPlaytime(slot.data?.playtime || 0),
        style: { fontFamily: 'monospace', fontSize: 12, fill: 0x8a7a6a },
      });
      playtime.x = 20;
      playtime.y = 65;
      entry.addChild(playtime);

      // Timestamp
      const timestamp = new PIXI.Text({
        text: formatTimestamp(slot.timestamp),
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x6a5a4a },
      });
      timestamp.anchor.set(1, 0);
      timestamp.x = slotWidth - 20;
      timestamp.y = 12;
      entry.addChild(timestamp);

      // Version
      const version = new PIXI.Text({
        text: `v${slot.version || '1.0.0'}`,
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x5a4a3a },
      });
      version.anchor.set(1, 0);
      version.x = slotWidth - 20;
      version.y = 30;
      entry.addChild(version);

      // Resonance
      const resonance = slot.data?.signatureMechanic?.resonance || 0;
      const resonanceText = new PIXI.Text({
        text: `Resonance: ${Math.round(resonance * 100)}%`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0xc84aff },
      });
      resonanceText.anchor.set(1, 0);
      resonanceText.x = slotWidth - 20;
      resonanceText.y = 50;
      entry.addChild(resonanceText);

      // Loom pieces
      const loomCount = slot.data?.inventory?.loomPieces?.length || 0;
      const loomText = new PIXI.Text({
        text: `Loom Pieces: ${loomCount}/4`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0xffd74a },
      });
      loomText.anchor.set(1, 0);
      loomText.x = slotWidth - 20;
      loomText.y = 70;
      entry.addChild(loomText);

      // Completion
      const completion = slot.data?.completionPercent || 0;
      const compText = new PIXI.Text({
        text: `${completion}% Complete`,
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x4aff4a },
      });
      compText.anchor.set(1, 0);
      compText.x = slotWidth - 20;
      compText.y = 90;
      entry.addChild(compText);
    }

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerover', () => {
      selectedSlot = index;
      updateSlotSelection();
      drawDetailPanel(0, 0, 350, 400);
    });
    entry.on('pointerdown', () => {
      if (isEmpty) {
        onNewGame();
      } else {
        onLoadSlot(index);
      }
    });

    slotsContainer.addChild(entry);
  });

  // Autosave slot
  const autoSlot = SaveSystem.getAutosave();
  if (autoSlot) {
    const y = saveSlots.length * (slotHeight + gap) + 10;
    const entry = new PIXI.Container();
    entry.y = y;
    entry.name = 'autosave';

    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, slotWidth, 50, 8);
    bg.fill({ color: 0x1a2a1a, alpha: 1 });
    bg.stroke({ color: 0x4aff4a, width: 1, alpha: 0.5 });
    entry.addChild(bg);

    const autoLabel = new PIXI.Text({
      text: 'AUTOSAVE',
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0x4aff4a, fontWeight: 'bold' },
    });
    autoLabel.x = 20;
    autoLabel.y = 10;
    entry.addChild(autoLabel);

    const autoTime = new PIXI.Text({
      text: formatTimestamp(autoSlot.timestamp),
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0x8a987a },
    });
    autoTime.x = 20;
    autoTime.y = 30;
    entry.addChild(autoTime);

    const autoLoc = new PIXI.Text({
      text: autoSlot.data?.currentRegion ? formatRegionName(autoSlot.data.currentRegion) : 'Unknown',
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xa8b898 },
    });
    autoLoc.anchor.set(1, 0);
    autoLoc.x = slotWidth - 20;
    autoLoc.y = 18;
    entry.addChild(autoLoc);

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerdown', () => {
      SaveSystem.loadAutosave();
      emit('scene:pop', { transition: Transitions.fade(300) });
      emit('ui:sfx', { id: 'menu_confirm' });
    });

    slotsContainer.addChild(entry);
  }
}

function updateSlotSelection(): void {
  if (!loadGameContainer) return;
  const slotsContainer = loadGameContainer.getChildByName('slotsContainer') as PIXI.Container;
  if (!slotsContainer) return;

  saveSlots.forEach((slot, index) => {
    const entry = slotsContainer.getChildByName(`slot_${index}`) as PIXI.Container;
    if (!entry) return;
    const bg = entry.getChildByName('bg') as PIXI.Graphics;
    const isSelected = index === selectedSlot;
    const isEmpty = !slot.exists;
    if (bg) {
      bg.clear();
      bg.roundRect(0, 0, 580, 110, 8);
      bg.fill({ color: isEmpty ? 0x151218 : (isSelected ? 0x2a3a2a : 0x1a1510), alpha: 1 });
      bg.stroke({ color: isSelected ? 0x4a9eff : 0x3a302a, width: isSelected ? 2 : 1 });
    }
  });
}

function drawDetailPanel(x: number, y: number, width: number, height: number): void {
  if (!loadGameContainer) return;

  const existing = loadGameContainer.getChildByName('detailPanel');
  if (existing) loadGameContainer.removeChild(existing);

  const panel = new PIXI.Container();
  panel.name = 'detailPanel';
  panel.x = x;
  panel.y = y;
  loadGameContainer.addChild(panel);

  const slot = saveSlots[selectedSlot];
  if (!slot || !slot.exists) {
    const empty = new PIXI.Text({
      text: 'No save data in this slot.\nStart a new game to begin your journey.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, align: 'center', lineHeight: 24 },
    });
    empty.anchor.set(0.5);
    empty.x = width / 2;
    empty.y = height / 2;
    panel.addChild(empty);
    return;
  }

  const data = slot.data;

  // Background
  const bg = new PIXI.Graphics();
  bg.roundRect(0, 0, width, height, 8);
  bg.fill({ color: 0x1a1510, alpha: 1 });
  bg.stroke({ color: 0x3a302a, width: 1 });
  panel.addChild(bg);

  let curY = 20;

  // Quest progress
  const questsTitle = new PIXI.Text({
    text: 'ACTIVE QUESTS',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a5a4a, letterSpacing: 1 },
  });
  questsTitle.x = 15;
  questsTitle.y = curY;
  panel.addChild(questsTitle);
  curY += 25;

  const activeQuests = data?.quests?.active || [];
  if (activeQuests.length > 0) {
    activeQuests.slice(0, 3).forEach((quest: any) => {
      const q = new PIXI.Text({
        text: `• ${quest.title}`,
        style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0xa8b898 },
      });
      q.x = 15;
      q.y = curY;
      panel.addChild(q);
      curY += 20;
    });
  } else {
    const none = new PIXI.Text({
      text: '  No active quests',
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x6a5a4a, fontStyle: 'italic' },
    });
    none.x = 15;
    none.y = curY;
    panel.addChild(none);
    curY += 20;
  }

  curY += 10;

  // Relationships
  const relTitle = new PIXI.Text({
    text: 'KEY RELATIONSHIPS',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a5a4a, letterSpacing: 1 },
  });
  relTitle.x = 15;
  relTitle.y = curY;
  panel.addChild(relTitle);
  curY += 25;

  const relationships = data?.relationships?.npcs || {};
  const topRelationships = Object.entries(relationships)
    .sort((a, b) => (b[1] as any).disposition - (a[1] as any).disposition)
    .slice(0, 4);

  if (topRelationships.length > 0) {
    topRelationships.forEach(([id, rel]: [string, any]) => {
      const r = new PIXI.Text({
        text: `• ${formatNPCName(id)}: ${rel.disposition > 0 ? '+' : ''}${rel.disposition}`,
        style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: rel.disposition > 0 ? 0x4aff4a : (rel.disposition < 0 ? 0xff6b6b : 0xffd74a) },
      });
      r.x = 15;
      r.y = curY;
      panel.addChild(r);
      curY += 20;
    });
  } else {
    const none = new PIXI.Text({
      text: '  No relationships formed',
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x6a5a4a, fontStyle: 'italic' },
    });
    none.x = 15;
    none.y = curY;
    panel.addChild(none);
    curY += 20;
  }

  curY += 10;

  // Inventory summary
  const invTitle = new PIXI.Text({
    text: 'INVENTORY',
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a5a4a, letterSpacing: 1 },
  });
  invTitle.x = 15;
  invTitle.y = curY;
  panel.addChild(invTitle);
  curY += 25;

  const items = data?.inventory?.items || [];
  const itemCounts: Record<string, number> = {};
  items.forEach((item: any) => {
    itemCounts[item.category] = (itemCounts[item.category] || 0) + (item.quantity || 1);
  });

  if (Object.keys(itemCounts).length > 0) {
    Object.entries(itemCounts).forEach(([cat, count]) => {
      const i = new PIXI.Text({
        text: `• ${cat}: ${count}`,
        style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x8a7a6a },
      });
      i.x = 15;
      i.y = curY;
      panel.addChild(i);
      curY += 20;
    });
  } else {
    const none = new PIXI.Text({
      text: '  Empty',
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x6a5a4a, fontStyle: 'italic' },
    });
    none.x = 15;
    none.y = curY;
    panel.addChild(none);
    curY += 20;
  }

  curY += 10;

  // Discovered threads
  const threadTitle = new PIXI.Text({
    text: `THREADS DISCOVERED: ${data?.signatureMechanic?.discoveredThreads?.length || 0}`,
    style: { fontFamily: 'monospace', fontSize: 10, fill: 0xc84aff, fontWeight: 'bold' },
  });
  threadTitle.x = 15;
  threadTitle.y = curY;
  panel.addChild(threadTitle);
}

function drawBottomButtons(panelX: number, y: number, panelWidth: number): void {
  if (!loadGameContainer) return;

  const slot = saveSlots[selectedSlot];
  const isEmpty = !slot?.exists;

  // Load/New Game button
  const loadBtn = new PIXI.Graphics();
  loadBtn.roundRect(panelX + 30, y, 180, 44, 8);
  loadBtn.fill({ color: isEmpty ? 0x2a3a2a : 0x2a3a4a, alpha: 1 });
  loadBtn.stroke({ color: isEmpty ? 0x4aff4a : 0x4a9eff, width: 2 });
  loadBtn.eventMode = 'static';
  loadBtn.cursor = 'pointer';
  loadGameContainer.addChild(loadBtn);

  const loadText = new PIXI.Text({
    text: isEmpty ? 'NEW GAME' : 'LOAD GAME',
    style: { fontFamily: 'Georgia, serif', fontSize: 15, fill: isEmpty ? 0x4aff4a : 0x4a9eff, fontWeight: 'bold' },
  });
  loadText.anchor.set(0.5);
  loadText.x = panelX + 120;
  loadText.y = y + 22;
  loadGameContainer.addChild(loadText);

  loadBtn.on('pointerdown', () => {
    if (isEmpty) onNewGame();
    else onLoadSlot(selectedSlot);
  });

  // Delete button (only for filled slots)
  if (!isEmpty) {
    const delBtn = new PIXI.Graphics();
    delBtn.roundRect(panelX + 230, y, 120, 44, 8);
    delBtn.fill({ color: 0x3a1a1a, alpha: 1 });
    delBtn.stroke({ color: 0xff6b6b, width: 2 });
    delBtn.eventMode = 'static';
    delBtn.cursor = 'pointer';
    loadGameContainer.addChild(delBtn);

    const delText = new PIXI.Text({
      text: 'DELETE',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xff6b6b, fontWeight: 'bold' },
    });
    delText.anchor.set(0.5);
    delText.x = panelX + 290;
    delText.y = y + 22;
    loadGameContainer.addChild(delText);

    delBtn.on('pointerdown', () => {
      showDeleteConfirm(selectedSlot);
    });
  }

  // Import button
  const importBtn = new PIXI.Graphics();
  importBtn.roundRect(panelX + panelWidth - 370, y, 120, 44, 8);
  importBtn.fill({ color: 0x2a2a3a, alpha: 1 });
  importBtn.stroke({ color: 0xc84aff, width: 2 });
  importBtn.eventMode = 'static';
  importBtn.cursor = 'pointer';
  loadGameContainer.addChild(importBtn);

  const importText = new PIXI.Text({
    text: 'IMPORT',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xc84aff, fontWeight: 'bold' },
  });
  importText.anchor.set(0.5);
  importText.x = panelX + panelWidth - 310;
  importText.y = y + 22;
  loadGameContainer.addChild(importText);

  importBtn.on('pointerdown', () => {
    onImport();
  });

  // Export button
  if (!isEmpty) {
    const exportBtn = new PIXI.Graphics();
    exportBtn.roundRect(panelX + panelWidth - 240, y, 120, 44, 8);
    exportBtn.fill({ color: 0x2a2a3a, alpha: 1 });
    exportBtn.stroke({ color: 0xffd74a, width: 2 });
    exportBtn.eventMode = 'static';
    exportBtn.cursor = 'pointer';
    loadGameContainer.addChild(exportBtn);

    const exportText = new PIXI.Text({
      text: 'EXPORT',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xffd74a, fontWeight: 'bold' },
    });
    exportText.anchor.set(0.5);
    exportText.x = panelX + panelWidth - 180;
    exportText.y = y + 22;
    loadGameContainer.addChild(exportText);

    exportBtn.on('pointerdown', () => {
      onExport(selectedSlot);
    });
  }

  // Back button
  const backBtn = new PIXI.Graphics();
  backBtn.roundRect(panelX + panelWidth - 110, y, 80, 44, 8);
  backBtn.fill({ color: 0x2a2a2a, alpha: 1 });
  backBtn.stroke({ color: 0x6a5a4a, width: 2 });
  backBtn.eventMode = 'static';
  backBtn.cursor = 'pointer';
  loadGameContainer.addChild(backBtn);

  const backText = new PIXI.Text({
    text: 'BACK',
    style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x8a7a6a, fontWeight: 'bold' },
  });
  backText.anchor.set(0.5);
  backText.x = panelX + panelWidth - 70;
  backText.y = y + 22;
  loadGameContainer.addChild(backText);

  backBtn.on('pointerdown', () => {
    emit('scene:pop', { transition: Transitions.fade(200) });
  });
}

function showDeleteConfirm(slotIndex: number): void {
  showConfirmDelete = true;
  emit('ui:confirm', {
    title: 'Delete Save?',
    message: `Are you sure you want to delete slot ${slotIndex + 1}? This cannot be undone.`,
    onConfirm: () => {
      SaveSystem.deleteSave(slotIndex);
      saveSlots = SaveSystem.getSaveSlots();
      selectedSlot = Math.min(selectedSlot, saveSlots.length - 1);
      drawSaveSlots(0, 0, 1000, 650);
      drawBottomButtons(0, 0, 1000);
      drawDetailPanel(0, 0, 350, 400);
      showConfirmDelete = false;
      emit('ui:sfx', { id: 'menu_confirm' });
    },
    onCancel: () => {
      showConfirmDelete = false;
      emit('ui:sfx', { id: 'menu_back' });
    },
  });
}

function onNewGame(): void {
  emit('scene:switch', { scene: SceneType.NEW_GAME, transition: Transitions.fade(300) });
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onLoadSlot(index: number): void {
  SaveSystem.loadGame(index);
  emit('scene:pop', { transition: Transitions.fade(300) });
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onImport(): void {
  emit('ui:prompt', {
    title: 'Import Save',
    message: 'Paste the base64 save string below:',
    placeholder: 'Paste save string here...',
    onConfirm: (value: string) => {
      try {
        const result = SaveSystem.importSave(value);
        if (result.success) {
          saveSlots = SaveSystem.getSaveSlots();
          drawSaveSlots(0, 0, 1000, 650);
          drawBottomButtons(0, 0, 1000);
          emit('ui:toast', { text: 'Save imported successfully!', type: 'success' });
        } else {
          emit('ui:toast', { text: `Import failed: ${result.error}`, type: 'error' });
        }
      } catch (e) {
        emit('ui:toast', { text: 'Invalid save format', type: 'error' });
      }
      emit('ui:sfx', { id: 'menu_confirm' });
    },
    onCancel: () => emit('ui:sfx', { id: 'menu_back' }),
  });
}

function onExport(slotIndex: number): void {
  const result = SaveSystem.exportSave(slotIndex);
  if (result.success) {
    // Copy to clipboard
    navigator.clipboard.writeText(result.data).then(() => {
      emit('ui:toast', { text: 'Save exported to clipboard!', type: 'success' });
    }).catch(() => {
      emit('ui:prompt', {
        title: 'Export Save',
        message: 'Copy this string to backup your save:',
        value: result.data,
        readonly: true,
        onConfirm: () => {},
        onCancel: () => {},
      });
    });
    emit('ui:sfx', { id: 'menu_confirm' });
  } else {
    emit('ui:toast', { text: 'Export failed', type: 'error' });
  }
}

function formatRegionName(region: string): string {
  return region.charAt(0).toUpperCase() + region.slice(1).replace(/_/g, ' ');
}

function formatNPCName(npcId: string): string {
  const names: Record<string, string> = {
    elara: 'Elara',
    finnegan: 'Finnegan',
    maris: 'Maris',
    varyn: 'Varyn',
    nyx: 'Nyx',
    sylas: 'Sylas',
    lyra: 'Lyra',
    kael: 'Kael',
    ember: 'Ember',
    astrid: 'Astrid',
    orion: 'Orion',
  };
  return names[npcId] || npcId;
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
    on('input:action:menuUp', onUp),
    on('input:action:menuDown', onDown),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
    on('input:action:delete', onDelete),
    on('input:action:import', onImportKey),
    on('input:action:export', onExportKey),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onUp(): void {
  if (saveSlots.length === 0) return;
  selectedSlot = (selectedSlot - 1 + saveSlots.length) % saveSlots.length;
  updateSlotSelection();
  drawDetailPanel(0, 0, 350, 400);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onDown(): void {
  if (saveSlots.length === 0) return;
  selectedSlot = (selectedSlot + 1) % saveSlots.length;
  updateSlotSelection();
  drawDetailPanel(0, 0, 350, 400);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onConfirm(): void {
  const slot = saveSlots[selectedSlot];
  if (slot?.exists) {
    onLoadSlot(selectedSlot);
  } else {
    onNewGame();
  }
}

function onBack(): void {
  emit('scene:pop', { transition: Transitions.fade(200) });
}

function onDelete(): void {
  const slot = saveSlots[selectedSlot];
  if (slot?.exists) {
    showDeleteConfirm(selectedSlot);
  }
}

function onImportKey(): void {
  onImport();
}

function onExportKey(): void {
  const slot = saveSlots[selectedSlot];
  if (slot?.exists) {
    onExport(selectedSlot);
  }
}