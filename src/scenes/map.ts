/**
 * Map Scene - World map with region navigation, discovered locations, fast travel
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getInputManager } from '../core/input.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createMapScene(): Scene {
  let mapContainer: PIXI.Container | null = null;
  let selectedRegion = 0;
  let showDetails = false;
  let detailRegion: string | null = null;

  const regions = [
    { id: 'lumina', name: 'Lumina', display: 'The Dawn Coast', x: 400, y: 300, connections: ['umbra', 'verdant'], discovered: true, completed: false },
    { id: 'umbra', name: 'Umbra', display: 'The Shadowed Vale', x: 150, y: 450, connections: ['lumina', 'cinder'], discovered: false, completed: false },
    { id: 'verdant', name: 'Verdant', display: 'The Living Forest', x: 650, y: 450, connections: ['lumina', 'aether'], discovered: false, completed: false },
    { id: 'cinder', name: 'Cinder', display: 'The Ash Wastes', x: 100, y: 650, connections: ['umbra', 'aether'], discovered: false, completed: false },
    { id: 'aether', name: 'Aether', display: 'The Sky Islands', x: 700, y: 650, connections: ['verdant', 'cinder'], discovered: false, completed: false },
  ];

  const scene: Scene = {
    type: SceneType.MAP,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      mapContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, mapContainer);

      // Background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x0a0a12, alpha: 0.9 });
      mapContainer.addChild(bg);

      // Title
      const title = new PIXI.Text({
        text: 'WORLD MAP',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 36,
          fontWeight: 'bold',
          fill: 0xe8dcc8,
          align: 'center',
          stroke: { color: 0x0a0a12, width: 4 },
        },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = 80;
      mapContainer.addChild(title);

      // Draw map
      drawMap(renderer);

      // Legend
      drawLegend(renderer);

      // Hint
      const hint = new PIXI.Text({
        text: '←→↑↓ Select Region  •  Enter Details  •  Esc Close',
        style: {
          fontFamily: 'monospace',
          fontSize: 12,
          fill: 0x5a4a3a,
          align: 'center',
        },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = renderer.app.screen.height - 40;
      hint.name = 'hint';
      mapContainer.addChild(hint);

      // Update discovered state
      updateDiscovered();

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

function drawMap(renderer: ReturnType<typeof getRenderer>): void {
  if (!mapContainer) return;

  const state = getGameState();
  const width = renderer.app.screen.width;
  const height = renderer.app.screen.height;
  const mapWidth = 800;
  const mapHeight = 600;
  const offsetX = (width - mapWidth) / 2;
  const offsetY = (height - mapHeight) / 2 + 50;

  // Map background
  const mapBg = new PIXI.Graphics();
  mapBg.roundRect(offsetX, offsetY, mapWidth, mapHeight, 8);
  mapBg.fill({ color: 0x12121a, alpha: 1 });
  mapBg.stroke({ color: 0x2a2a3a, width: 2 });
  mapBg.name = 'mapBg';
  mapContainer!.addChild(mapBg);

  // Grid lines
  const grid = new PIXI.Graphics();
  grid.stroke({ color: 0x1a1a2a, width: 1 });
  for (let i = 0; i <= 8; i++) {
    const x = offsetX + (mapWidth / 8) * i;
    grid.moveTo(x, offsetY);
    grid.lineTo(x, offsetY + mapHeight);
  }
  for (let i = 0; i <= 6; i++) {
    const y = offsetY + (mapHeight / 6) * i;
    grid.moveTo(offsetX, y);
    grid.lineTo(offsetX + mapWidth, y);
  }
  mapContainer!.addChild(grid);

  // Connections (lines between regions)
  regions.forEach(region => {
    if (!region.discovered) return;
    region.connections.forEach(connId => {
      const conn = regions.find(r => r.id === connId);
      if (conn && conn.discovered) {
        drawConnection(offsetX, offsetY, region, conn);
      }
    });
  });

  // Region nodes
  regions.forEach((region, index) => {
    drawRegionNode(offsetX, offsetY, region, index);
  });

  // Player marker
  drawPlayerMarker(offsetX, offsetY);
}

function drawConnection(offsetX: number, offsetY: number, from: RegionInfo, to: RegionInfo): void {
  if (!mapContainer) return;

  const line = new PIXI.Graphics();
  line.moveTo(offsetX + from.x, offsetY + from.y);
  line.lineTo(offsetX + to.x, offsetY + to.y);
  line.stroke({ color: 0x4a9eff, width: 2, alpha: 0.5 });
  line.name = `conn_${from.id}_${to.id}`;
  mapContainer.addChild(line);
}

function drawRegionNode(offsetX: number, offsetY: number, region: RegionInfo, index: number): void {
  if (!mapContainer) return;

  const x = offsetX + region.x;
  const y = offsetY + region.y;
  const discovered = region.discovered;
  const isCurrent = region.id === getGameState().world.currentRegion;
  const isSelected = index === selectedRegion;

  const node = new PIXI.Container();
  node.name = `region_${region.id}`;
  node.x = x;
  node.y = y;
  mapContainer.addChild(node);

  // Pulse animation for current region
  if (isCurrent) {
    const pulse = new PIXI.Graphics();
    pulse.circle(0, 0, 20);
    pulse.stroke({ color: 0x4a9eff, width: 2, alpha: 0.5 });
    pulse.name = 'pulse';
    node.addChild(pulse);
    (pulse as any).animTime = 0;
  }

  // Ring
  const ring = new PIXI.Graphics();
  ring.circle(0, 0, isSelected ? 18 : 14);
  const ringColor = discovered ? (isCurrent ? 0x4a9eff : 0xc8b8a8) : 0x3a3a3a;
  ring.stroke({ color: ringColor, width: isSelected ? 3 : 2 });
  ring.name = 'ring';
  node.addChild(ring);

  // Fill
  const fill = new PIXI.Graphics();
  fill.circle(0, 0, 12);
  const fillColor = discovered
    ? (isCurrent ? 0x4a9eff : (region.completed ? 0x4aff4a : 0x2a2a3a))
    : 0x1a1a1a;
  fill.fill(fillColor);
  fill.name = 'fill';
  node.addChild(fill);

  // Icon based on region
  const icon = new PIXI.Text({
    text: getRegionIcon(region.id),
    style: { fontSize: 16, fill: discovered ? 0xe8dcc8 : 0x3a3a3a },
  });
  icon.anchor.set(0.5);
  icon.y = 1;
  icon.name = 'icon';
  node.addChild(icon);

  // Lock icon if not discovered
  if (!discovered) {
    const lock = new PIXI.Text({
      text: '🔒',
      style: { fontSize: 10 },
    });
    lock.anchor.set(0.5);
    lock.y = 22;
    lock.name = 'lock';
    node.addChild(lock);
  }

  // Completed checkmark
  if (discovered && region.completed) {
    const check = new PIXI.Text({
      text: '✓',
      style: { fontSize: 14, fill: 0x4aff4a, fontWeight: 'bold' },
    });
    check.anchor.set(0.5);
    check.x = 10;
    check.y = -10;
    check.name = 'check';
    node.addChild(check);
  }

  // Name label
  const name = new PIXI.Text({
    text: region.name,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 12,
      fill: discovered ? 0xc8b8a8 : 0x3a3a3a,
      fontWeight: isSelected ? 'bold' : 'normal',
    },
  });
  name.anchor.set(0.5);
  name.y = 30;
  name.name = 'label';
  node.addChild(name);

  // Interaction
  if (discovered) {
    node.eventMode = 'static';
    node.cursor = 'pointer';
    node.on('pointerover', () => {
      selectedRegion = index;
      updateSelection();
    });
    node.on('pointerdown', () => {
      showDetails = true;
      detailRegion = region.id;
      showRegionDetails(region);
    });
  }
}

function drawPlayerMarker(offsetX: number, offsetY: number): void {
  if (!mapContainer) return;

  const state = getGameState();
  const region = regions.find(r => r.id === state.world.currentRegion);
  if (!region) return;

  const x = offsetX + region.x;
  const y = offsetY + region.y;

  const marker = new PIXI.Container();
  marker.name = 'playerMarker';
  marker.x = x;
  marker.y = y - 30;
  mapContainer.addChild(marker);

  const triangle = new PIXI.Graphics();
  triangle.moveTo(0, -10);
  triangle.lineTo(-8, 5);
  triangle.lineTo(8, 5);
  triangle.closePath();
  triangle.fill(0x4a9eff);
  marker.addChild(triangle);

  const label = new PIXI.Text({
    text: 'YOU',
    style: {
      fontFamily: 'monospace',
      fontSize: 10,
      fill: 0x4a9eff,
      fontWeight: 'bold',
    },
  });
  label.anchor.set(0.5);
  label.y = 15;
  marker.addChild(label);

  // Bounce animation
  (marker as any).bounceTime = 0;
}

function drawLegend(renderer: ReturnType<typeof getRenderer>): void {
  if (!mapContainer) return;

  const legend = new PIXI.Container();
  legend.name = 'legend';
  legend.x = 40;
  legend.y = renderer.app.screen.height - 140;
  mapContainer.addChild(legend);

  const items = [
    { icon: '●', color: 0x4a9eff, text: 'Current Region' },
    { icon: '●', color: 0xc8b8a8, text: 'Discovered' },
    { icon: '●', color: 0x4aff4a, text: 'Completed' },
    { icon: '🔒', color: 0x3a3a3a, text: 'Undiscovered' },
    { icon: '▲', color: 0x4a9eff, text: 'Your Position' },
  ];

  items.forEach((item, i) => {
    const y = i * 22;
    const iconText = new PIXI.Text({
      text: item.icon,
      style: { fontSize: 14, fill: item.color },
    });
    iconText.x = 0;
    iconText.y = y;
    legend.addChild(iconText);

    const label = new PIXI.Text({
      text: item.text,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 12,
        fill: 0x8a7a6a,
      },
    });
    label.x = 25;
    label.y = y;
    legend.addChild(label);
  });
}

function getRegionIcon(regionId: string): string {
  const icons: Record<string, string> = {
    lumina: '☀',
    umbra: '🌑',
    verdant: '🌿',
    cinder: '🌋',
    aether: '☁',
  };
  return icons[regionId] || '?';
}

function updateSelection(): void {
  if (!mapContainer) return;

  regions.forEach((region, index) => {
    const node = mapContainer.getChildByName(`region_${region.id}`) as PIXI.Container;
    if (!node) return;

    const ring = node.getChildByName('ring') as PIXI.Graphics;
    const fill = node.getChildByName('fill') as PIXI.Graphics;
    const label = node.getChildByName('label') as PIXI.Text;

    if (index === selectedRegion) {
      if (ring) {
        ring.clear();
        ring.circle(0, 0, 18);
        ring.stroke({ color: 0x4a9eff, width: 3 });
      }
      if (label) label.style.fontWeight = 'bold';
    } else {
      if (ring) {
        ring.clear();
        ring.circle(0, 0, 14);
        const color = region.discovered ? (region.id === getGameState().world.currentRegion ? 0x4a9eff : 0xc8b8a8) : 0x3a3a3a;
        ring.stroke({ color, width: 2 });
      }
      if (label) label.style.fontWeight = 'normal';
    }
  });
}

function showRegionDetails(region: RegionInfo): void {
  if (!mapContainer) return;

  // Remove existing detail panel
  const existing = mapContainer.getChildByName('detailPanel');
  if (existing) mapContainer.removeChild(existing);

  const renderer = getRenderer();
  const state = getGameState();
  const width = renderer.app.screen.width;
  const height = renderer.app.screen.height;

  const panel = new PIXI.Container();
  panel.name = 'detailPanel';
  panel.x = width / 2;
  panel.y = height / 2;
  mapContainer.addChild(panel);

  // Background
  const bg = new PIXI.Graphics();
  bg.roundRect(-300, -200, 600, 400, 16);
  bg.fill({ color: 0x0a0a12, alpha: 0.98 });
  bg.stroke({ color: 0x4a9eff, width: 2 });
  panel.addChild(bg);

  // Region name
  const name = new PIXI.Text({
    text: region.display,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 28,
      fontWeight: 'bold',
      fill: 0xe8dcc8,
      align: 'center',
    },
  });
  name.anchor.set(0.5);
  name.y = -160;
  panel.addChild(name);

  // Region name (short)
  const shortName = new PIXI.Text({
    text: region.name,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 16,
      fill: 0x4a9eff,
      align: 'center',
    },
  });
  shortName.anchor.set(0.5);
  shortName.y = -130;
  panel.addChild(shortName);

  // Description
  const descriptions: Record<string, string> = {
    lumina: 'The Dawn Coast, where the first light touches the world. Once the heart of weaving, now a peaceful shore where threads still shimmer in the tide pools.',
    umbra: 'The Shadowed Vale, where light fears to tread. The Unraveling cut deep here, leaving twisted paths and forgotten memories. Shadows whisper of what was lost.',
    verdant: 'The Living Forest, where every root remembers. The trees sing songs of old, and the earth pulses with ancient threads. Growth and decay dance in balance.',
    cinder: 'The Ash Wastes, where the sky wept fire. Volcanic glass and ember remain, but beneath the ash, a heartbeat persists. The Ember Core still burns.',
    aether: 'The Sky Islands, where gravity forgot its purpose. Floating remnants of a world that once was whole. Stars feel close enough to touch.',
  };

  const desc = new PIXI.Text({
    text: descriptions[region.id] || 'A mysterious region.',
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 14,
      fill: 0xa89888,
      lineHeight: 22,
      wordWrap: true,
      wordWrapWidth: 520,
      align: 'center',
    },
  });
  desc.anchor.set(0.5);
  desc.y = -60;
  panel.addChild(desc);

  // Stats
  const statsY = 20;
  const discoveredThreads = state.signatureMechanic.discoveredThreads.filter(t => t.startsWith(`thread_${region.id}`)).length;
  const totalThreads = 3; // Per region

  const stats = [
    { label: 'Loom Piece', value: state.flags[`loom_${region.id}`] ? 'FOUND' : 'MISSING', color: state.flags[`loom_${region.id}`] ? 0x4aff4a : 0xff6b6b },
    { label: 'Threads Discovered', value: `${discoveredThreads}/${totalThreads}`, color: 0xc8b8a8 },
    { label: 'Quests Completed', value: `${state.quests.completed.filter(q => q.includes(region.id)).length}/?`, color: 0xc8b8a8 },
    { label: 'Status', value: region.completed ? 'WOVEN' : (region.id === state.world.currentRegion ? 'HERE' : 'AVAILABLE'), color: region.completed ? 0x4aff4a : 0xffd74a },
  ];

  stats.forEach((stat, i) => {
    const y = statsY + i * 30;
    const labelText = new PIXI.Text({
      text: stat.label,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x8a7a6a },
    });
    labelText.anchor.set(0, 0.5);
    labelText.x = -250;
    labelText.y = y;
    panel.addChild(labelText);

    const valueText = new PIXI.Text({
      text: stat.value,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: stat.color, fontWeight: 'bold' },
    });
    valueText.anchor.set(1, 0.5);
    valueText.x = 250;
    valueText.y = y;
    panel.addChild(valueText);
  });

  // Fast travel button (if discovered and not current)
  if (region.discovered && region.id !== state.world.currentRegion) {
    const btnY = 130;
    const btn = new PIXI.Graphics();
    btn.roundRect(-100, btnY - 20, 200, 40, 8);
    btn.fill({ color: 0x4a9eff, alpha: 0.3 });
    btn.stroke({ color: 0x4a9eff, width: 2 });
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.name = 'fastTravelBtn';
    panel.addChild(btn);

    const btnText = new PIXI.Text({
      text: 'Fast Travel',
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0x4a9eff, fontWeight: 'bold' },
    });
    btnText.anchor.set(0.5);
    btnText.y = btnY;
    panel.addChild(btnText);

    btn.on('pointerdown', () => {
      fastTravel(region.id);
    });
  }

  // Close button
  const closeBtn = new PIXI.Graphics();
  closeBtn.circle(270, -170, 16);
  closeBtn.fill({ color: 0x3a3a3a, alpha: 0.5 });
  closeBtn.stroke({ color: 0x6a5a4a, width: 1 });
  closeBtn.eventMode = 'static';
  closeBtn.cursor = 'pointer';
  closeBtn.name = 'closeBtn';
  panel.addChild(closeBtn);

  const closeText = new PIXI.Text({
    text: '✕',
    style: { fontFamily: 'monospace', fontSize: 14, fill: 0x8a7a6a },
  });
  closeText.anchor.set(0.5);
  closeText.x = 270;
  closeText.y = -166;
  panel.addChild(closeText);

  closeBtn.on('pointerdown', () => {
    showDetails = false;
    detailRegion = null;
    mapContainer!.removeChild(panel);
  });
}

function fastTravel(regionId: string): void {
  const state = getGameState();
  state.world.currentRegion = regionId;
  state.player.position = { x: 1000, y: 3000 }; // Default spawn
  emit('scene:pop', { transition: Transitions.fade(500) });
  emit('world:regionChange', { region: regionId });
}

function updateDiscovered(): void {
  const state = getGameState();
  regions.forEach(region => {
    region.discovered = state.world.discoveredRegions.includes(region.id);
    region.completed = state.flags[`region_${region.id}_completed`] || false;
  });
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  inputUnsubscribers = [
    on('input:action:menuUp', onMenuUp),
    on('input:action:menuDown', onMenuDown),
    on('input:action:menuLeft', onMenuLeft),
    on('input:action:menuRight', onMenuRight),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
    on('input:action:map', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onMenuUp(): void {
  if (showDetails) return;
  // Find region above
  const current = regions[selectedRegion];
  let best = selectedRegion;
  let bestDist = Infinity;
  regions.forEach((r, i) => {
    if (r.y < current.y && r.discovered) {
      const dist = Math.hypot(r.x - current.x, r.y - current.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  });
  if (best !== selectedRegion) {
    selectedRegion = best;
    updateSelection();
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onMenuDown(): void {
  if (showDetails) return;
  const current = regions[selectedRegion];
  let best = selectedRegion;
  let bestDist = Infinity;
  regions.forEach((r, i) => {
    if (r.y > current.y && r.discovered) {
      const dist = Math.hypot(r.x - current.x, r.y - current.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  });
  if (best !== selectedRegion) {
    selectedRegion = best;
    updateSelection();
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onMenuLeft(): void {
  if (showDetails) return;
  const current = regions[selectedRegion];
  let best = selectedRegion;
  let bestDist = Infinity;
  regions.forEach((r, i) => {
    if (r.x < current.x && r.discovered) {
      const dist = Math.hypot(r.x - current.x, r.y - current.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  });
  if (best !== selectedRegion) {
    selectedRegion = best;
    updateSelection();
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onMenuRight(): void {
  if (showDetails) return;
  const current = regions[selectedRegion];
  let best = selectedRegion;
  let bestDist = Infinity;
  regions.forEach((r, i) => {
    if (r.x > current.x && r.discovered) {
      const dist = Math.hypot(r.x - current.x, r.y - current.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  });
  if (best !== selectedRegion) {
    selectedRegion = best;
    updateSelection();
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onConfirm(): void {
  if (showDetails) return;
  const region = regions[selectedRegion];
  if (region.discovered) {
    showDetails = true;
    detailRegion = region.id;
    showRegionDetails(region);
    emit('ui:sfx', { id: 'menu_confirm' });
  }
}

function onBack(): void {
  if (showDetails) {
    showDetails = false;
    detailRegion = null;
    const panel = mapContainer?.getChildByName('detailPanel');
    if (panel) mapContainer?.removeChild(panel);
    emit('ui:sfx', { id: 'menu_back' });
  } else {
    emit('scene:pop', { transition: Transitions.fade(200) });
  }
}

interface RegionInfo {
  id: string;
  name: string;
  display: string;
  x: number;
  y: number;
  connections: string[];
  discovered: boolean;
  completed: boolean;
}