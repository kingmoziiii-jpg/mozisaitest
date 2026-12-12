/**
 * Inventory Scene - Items, materials, loom pieces, key items
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

export function createInventoryScene(): Scene {
  let currentCategory = 0;
  const categories = ['All', 'Materials', 'Key Items', 'Loom Pieces', 'Consumables', 'Songs'];
  let selectedIndex = 0;
  let inventoryContainer: PIXI.Container | null = null;
  let itemList: PIXI.Container | null = null;

  const scene: Scene = {
    type: SceneType.INVENTORY,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      inventoryContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, inventoryContainer);

      // Fullscreen background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x0a0a12, alpha: 0.95 });
      inventoryContainer.addChild(bg);

      // Main panel
      const panelWidth = 1000;
      const panelHeight = 650;
      const panelX = (renderer.app.screen.width - panelWidth) / 2;
      const panelY = (renderer.app.screen.height - panelHeight) / 2;

      const panelBg = new PIXI.Graphics();
      panelBg.roundRect(panelX, panelY, panelWidth, panelHeight, 12);
      panelBg.fill({ color: 0x151218, alpha: 1 });
      panelBg.stroke({ color: 0x3a304a, width: 2 });
      inventoryContainer.addChild(panelBg);

      // Title
      const title = new PIXI.Text({
        text: 'INVENTORY',
        style: { fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 'bold', fill: 0xe8dcc8 },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = panelY + 35;
      inventoryContainer.addChild(title);

      // Category tabs
      drawCategories(panelX, panelY, panelWidth);

      // Item list area
      itemList = new PIXI.Container();
      itemList.name = 'itemList';
      itemList.x = panelX + 30;
      itemList.y = panelY + 120;
      inventoryContainer.addChild(itemList);

      // Mask for scrolling
      const mask = new PIXI.Graphics();
      mask.rect(0, 0, panelWidth - 60, panelHeight - 160);
      itemList.mask = mask;
      itemList.addChild(mask);

      drawItemList();

      // Detail panel (right side)
      drawDetailPanel(panelX + panelWidth - 320, panelY + 120, 300, panelHeight - 160);

      // Stats bar at bottom
      drawStatsBar(panelX, panelY + panelHeight - 80, panelWidth);

      // Hint
      const hint = new PIXI.Text({
        text: '←→ Category  •  ↑↓ Select  •  Enter Use/Examine  •  Esc Close',
        style: { fontFamily: 'monospace', fontSize: 11, fill: 0x5a4a5a, align: 'center' },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = panelY + panelHeight - 25;
      hint.name = 'hint';
      inventoryContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {
      // Animate selected item highlight
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) renderer.clearLayer(RenderLayer.OVERLAY);
      cleanupInput();
    },
  };

  return scene;
}

function drawCategories(panelX: number, panelY: number, panelWidth: number): void {
  if (!inventoryContainer) return;

  const catContainer = new PIXI.Container();
  catContainer.name = 'categoryContainer';
  catContainer.x = panelX + 30;
  catContainer.y = panelY + 75;
  inventoryContainer.addChild(catContainer);

  const catWidth = 140;
  categories.forEach((cat, index) => {
    const x = index * (catWidth + 6);

    const bg = new PIXI.Graphics();
    bg.roundRect(x, 0, catWidth, 32, 6);
    const active = index === currentCategory;
    bg.fill({ color: active ? 0x2a203a : 0x1a1520, alpha: 1 });
    bg.stroke({ color: active ? 0x8a4aff : 0x3a304a, width: active ? 2 : 1 });
    bg.name = `cat_${index}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    catContainer.addChild(bg);

    const text = new PIXI.Text({
      text: cat,
      style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: active ? 0x8a4aff : 0x7a6a8a, fontWeight: active ? 'bold' : 'normal', align: 'center' },
    });
    text.anchor.set(0.5);
    text.x = x + catWidth / 2;
    text.y = 16;
    text.name = `cat_text_${index}`;
    catContainer.addChild(text);

    bg.on('pointerdown', () => {
      currentCategory = index;
      selectedIndex = 0;
      updateCategories();
      drawItemList();
      emit('ui:sfx', { id: 'menu_navigate' });
    });
  });
}

function updateCategories(): void {
  if (!inventoryContainer) return;
  const catContainer = inventoryContainer.getChildByName('categoryContainer') as PIXI.Container;
  if (!catContainer) return;

  categories.forEach((cat, index) => {
    const bg = catContainer.getChildByName(`cat_${index}`) as PIXI.Graphics;
    const text = catContainer.getChildByName(`cat_text_${index}`) as PIXI.Text;
    const active = index === currentCategory;

    if (bg) {
      bg.clear();
      bg.roundRect(index * 146, 0, 140, 32, 6);
      bg.fill({ color: active ? 0x2a203a : 0x1a1520, alpha: 1 });
      bg.stroke({ color: active ? 0x8a4aff : 0x3a304a, width: active ? 2 : 1 });
    }
    if (text) {
      text.style.fill = active ? 0x8a4aff : 0x7a6a8a;
      text.style.fontWeight = active ? 'bold' : 'normal';
    }
  });
}

function drawItemList(): void {
  if (!itemList) return;

  // Clear existing items (keep mask)
  const children = [...itemList.children].filter(c => c.name !== 'mask');
  children.forEach(c => itemList!.removeChild(c));

  const state = getGameState();
  const items = getFilteredItems(state);

  const itemHeight = 56;
  items.forEach((item, index) => {
    const entry = new PIXI.Container();
    entry.y = index * (itemHeight + 4);
    entry.name = `item_${item.id}`;

    // Background
    const bg = new PIXI.Graphics();
    bg.roundRect(0, 0, 620, itemHeight, 6);
    const isSelected = index === selectedIndex;
    bg.fill({ color: isSelected ? 0x2a203a : 0x1a1520, alpha: 1 });
    bg.stroke({ color: isSelected ? 0x8a4aff : 0x3a304a, width: isSelected ? 2 : 1 });
    bg.name = 'bg';
    entry.addChild(bg);

    // Icon
    const icon = new PIXI.Graphics();
    icon.circle(30, itemHeight / 2, 20);
    icon.fill(getItemColor(item.rarity));
    entry.addChild(icon);

    // Icon symbol
    const symbol = new PIXI.Text({
      text: getItemSymbol(item.type),
      style: { fontSize: 18, fill: 0x1a1520, fontWeight: 'bold' },
    });
    symbol.anchor.set(0.5);
    symbol.x = 30;
    symbol.y = itemHeight / 2 - 2;
    entry.addChild(symbol);

    // Name
    const name = new PIXI.Text({
      text: item.name,
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: getItemColor(item.rarity), fontWeight: 'bold' },
    });
    name.x = 65;
    name.y = 8;
    entry.addChild(name);

    // Type/Category
    const typeText = new PIXI.Text({
      text: item.category,
      style: { fontFamily: 'Georgia, serif', fontSize: 10, fill: 0x6a5a7a },
    });
    typeText.x = 65;
    typeText.y = 30;
    entry.addChild(typeText);

    // Quantity
    if (item.quantity > 1) {
      const qty = new PIXI.Text({
        text: `×${item.quantity}`,
        style: { fontFamily: 'monospace', fontSize: 14, fill: 0xa898b8, fontWeight: 'bold' },
      });
      qty.anchor.set(1, 0);
      qty.x = 610;
      qty.y = 8;
      entry.addChild(qty);
    }

    // New indicator
    if (item.new) {
      const newBadge = new PIXI.Graphics();
      newBadge.circle(590, 20, 8);
      newBadge.fill(0x4aff4a);
      entry.addChild(newBadge);
    }

    entry.eventMode = 'static';
    entry.cursor = 'pointer';
    entry.on('pointerover', () => {
      selectedIndex = index;
      updateSelection();
      drawDetailPanel(0, 0, 300, 400); // Will be called with real coords
    });
    entry.on('pointerdown', () => {
      onItemSelect(item);
    });

    itemList.addChild(entry);
  });

  updateSelection();
}

function updateSelection(): void {
  if (!itemList) return;
  const items = getFilteredItems(getGameState());
  items.forEach((item, index) => {
    const entry = itemList!.getChildByName(`item_${item.id}`) as PIXI.Container;
    if (!entry) return;
    const bg = entry.getChildByName('bg') as PIXI.Graphics;
    const isSelected = index === selectedIndex;
    if (bg) {
      bg.clear();
      bg.roundRect(0, 0, 620, 56, 6);
      bg.fill({ color: isSelected ? 0x2a203a : 0x1a1520, alpha: 1 });
      bg.stroke({ color: isSelected ? 0x8a4aff : 0x3a304a, width: isSelected ? 2 : 1 });
    }
  });
}

function drawDetailPanel(x: number, y: number, width: number, height: number): void {
  if (!inventoryContainer) return;

  const existing = inventoryContainer.getChildByName('detailPanel');
  if (existing) inventoryContainer.removeChild(existing);

  const panel = new PIXI.Container();
  panel.name = 'detailPanel';
  panel.x = x;
  panel.y = y;
  inventoryContainer.addChild(panel);

  const state = getGameState();
  const items = getFilteredItems(state);
  const item = items[selectedIndex];
  if (!item) return;

  // Background
  const bg = new PIXI.Graphics();
  bg.roundRect(0, 0, width, height, 8);
  bg.fill({ color: 0x1a1520, alpha: 1 });
  bg.stroke({ color: getItemColor(item.rarity), width: 2 });
  panel.addChild(bg);

  // Large icon
  const icon = new PIXI.Graphics();
  icon.circle(width / 2, 60, 36);
  icon.fill(getItemColor(item.rarity));
  panel.addChild(icon);

  const symbol = new PIXI.Text({
    text: getItemSymbol(item.type),
    style: { fontSize: 36, fill: 0x1a1520, fontWeight: 'bold' },
  });
  symbol.anchor.set(0.5);
  symbol.x = width / 2;
  symbol.y = 54;
  panel.addChild(symbol);

  // Name
  const name = new PIXI.Text({
    text: item.name,
    style: { fontFamily: 'Georgia, serif', fontSize: 18, fill: getItemColor(item.rarity), fontWeight: 'bold', wordWrap: true, wordWrapWidth: width - 20, align: 'center' },
  });
  name.anchor.set(0.5, 0);
  name.x = width / 2;
  name.y = 110;
  panel.addChild(name);

  // Description
  const desc = new PIXI.Text({
    text: item.description,
    style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xa898b8, lineHeight: 20, wordWrap: true, wordWrapWidth: width - 30, align: 'center' },
  });
  desc.anchor.set(0.5, 0);
  desc.x = width / 2;
  desc.y = name.y + name.height + 15;
  panel.addChild(desc);

  // Properties
  let propY = desc.y + desc.height + 20;
  if (item.properties) {
    item.properties.forEach((prop: any) => {
      const propText = new PIXI.Text({
        text: prop,
        style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0xc8b8d8 },
      });
      propText.anchor.set(0.5, 0);
      propText.x = width / 2;
      propText.y = propY;
      panel.addChild(propText);
      propY += 22;
    });
  }

  // Action buttons
  const actions = getItemActions(item);
  if (actions.length > 0) {
    propY += 10;
    actions.forEach((action, i) => {
      const btn = new PIXI.Graphics();
      btn.roundRect(width / 2 - 100, propY, 200, 36, 6);
      btn.fill({ color: 0x2a203a, alpha: 1 });
      btn.stroke({ color: 0x8a4aff, width: 2 });
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      panel.addChild(btn);

      const btnText = new PIXI.Text({
        text: action.label,
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xe8dcc8, fontWeight: 'bold', align: 'center' },
      });
      btnText.anchor.set(0.5);
      btnText.x = width / 2;
      btnText.y = propY + 18;
      panel.addChild(btnText);

      btn.on('pointerdown', () => {
        action.callback(item);
        emit('ui:sfx', { id: 'menu_confirm' });
      });

      propY += 42;
    });
  }
}

function drawStatsBar(panelX: number, y: number, width: number): void {
  if (!inventoryContainer) return;

  const state = getGameState();
  const stats = [
    { label: 'Weight', value: `${state.inventory.weight}/${state.inventory.maxWeight}`, color: 0x4a9eff },
    { label: 'Slots Used', value: `${state.inventory.items.length}/${state.inventory.maxSlots}`, color: 0x4aff4a },
    { label: 'Loom Pieces', value: `${state.inventory.loomPieces.length}/4`, color: 0xffd74a },
    { label: 'Threads', value: state.signatureMechanic.discoveredThreads.length, color: 0xc84aff },
  ];

  stats.forEach((stat, i) => {
    const x = panelX + 30 + i * 240;
    const container = new PIXI.Container();
    container.x = x;
    container.y = y;
    inventoryContainer.addChild(container);

    const label = new PIXI.Text({
      text: stat.label,
      style: { fontFamily: 'monospace', fontSize: 10, fill: 0x6a5a7a },
    });
    label.anchor.set(0.5);
    label.x = 120;
    container.addChild(label);

    const value = new PIXI.Text({
      text: stat.value,
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: stat.color, fontWeight: 'bold' },
    });
    value.anchor.set(0.5);
    value.x = 120;
    value.y = 18;
    container.addChild(value);
  });
}

function getFilteredItems(state: any): any[] {
  let items = [...state.inventory.items];

  switch (currentCategory) {
    case 1: // Materials
      items = items.filter(i => i.type === 'material');
      break;
    case 2: // Key Items
      items = items.filter(i => i.type === 'key');
      break;
    case 3: // Loom Pieces
      items = items.filter(i => i.type === 'loom_piece');
      break;
    case 4: // Consumables
      items = items.filter(i => i.type === 'consumable');
      break;
    case 5: // Songs
      items = items.filter(i => i.type === 'song');
      break;
  }

  return items.sort((a, b) => {
    // Sort by rarity, then name
    const rarityOrder: Record<string, number> = { legendary: 0, epic: 1, rare: 2, uncommon: 3, common: 4 };
    const ra = rarityOrder[a.rarity] || 5;
    const rb = rarityOrder[b.rarity] || 5;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

function getItemColor(rarity: string): number {
  const colors: Record<string, number> = {
    common: 0x8a8a8a,
    uncommon: 0x4aff4a,
    rare: 0x4a9eff,
    epic: 0xc84aff,
    legendary: 0xffd74a,
  };
  return colors[rarity] || 0x8a8a8a;
}

function getItemSymbol(type: string): string {
  const symbols: Record<string, string> = {
    material: '◆',
    key: '◇',
    loom_piece: '⬟',
    consumable: '●',
    song: '♪',
  };
  return symbols[type] || '?';
}

function getItemActions(item: any): Array<{ label: string; callback: (item: any) => void }> {
  const actions = [];

  if (item.type === 'consumable') {
    actions.push({ label: 'Use', callback: () => useItem(item) });
  }
  if (item.type === 'key' || item.type === 'loom_piece') {
    actions.push({ label: 'Examine', callback: () => examineItem(item) });
  }
  if (item.type === 'song') {
    actions.push({ label: 'Play', callback: () => playSong(item) });
  }
  if (item.canDrop) {
    actions.push({ label: 'Drop', callback: () => dropItem(item) });
  }

  return actions;
}

function useItem(item: any): void {
  emit('inventory:use', { itemId: item.id });
  // Remove from inventory
  const state = getGameState();
  state.inventory.items = state.inventory.items.filter((i: any) => i.id !== item.id);
  drawItemList();
  drawDetailPanel(0, 0, 300, 400);
}

function examineItem(item: any): void {
  emit('ui:showExamine', { item });
  emit('ui:sfx', { id: 'menu_confirm' });
}

function playSong(item: any): void {
  emit('audio:playSong', { songId: item.id });
  emit('ui:sfx', { id: 'menu_confirm' });
}

function dropItem(item: any): void {
  emit('inventory:drop', { itemId: item.id });
  const state = getGameState();
  state.inventory.items = state.inventory.items.filter((i: any) => i.id !== item.id);
  drawItemList();
  drawDetailPanel(0, 0, 300, 400);
}

function onItemSelect(item: any): void {
  drawDetailPanel(0, 0, 300, 400);
  emit('ui:sfx', { id: 'menu_navigate' });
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
    on('input:action:inventory', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onLeft(): void {
  currentCategory = (currentCategory - 1 + categories.length) % categories.length;
  selectedIndex = 0;
  updateCategories();
  drawItemList();
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onRight(): void {
  currentCategory = (currentCategory + 1) % categories.length;
  selectedIndex = 0;
  updateCategories();
  drawItemList();
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onUp(): void {
  const items = getFilteredItems(getGameState());
  if (items.length === 0) return;
  selectedIndex = (selectedIndex - 1 + items.length) % items.length;
  updateSelection();
  drawDetailPanel(0, 0, 300, 400);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onDown(): void {
  const items = getFilteredItems(getGameState());
  if (items.length === 0) return;
  selectedIndex = (selectedIndex + 1) % items.length;
  updateSelection();
  drawDetailPanel(0, 0, 300, 400);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onConfirm(): void {
  const items = getFilteredItems(getGameState());
  const item = items[selectedIndex];
  if (item) {
    const actions = getItemActions(item);
    if (actions.length > 0) {
      actions[0].callback(item);
    }
  }
}

function onBack(): void {
  emit('scene:pop', { transition: Transitions.fade(200) });
}