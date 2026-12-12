/**
 * Journal Scene - Quest log, lore entries, discovered threads, relationships
 */

import { Scene, SceneType, Transitions } from '../core/sceneManager.js';
import { on, emit, Unsubscribe } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getInputManager } from '../core/input.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

export function createJournalScene(): Scene {
  let currentTab = 0;
  const tabs = ['Quests', 'Lore', 'Threads', 'Relationships', 'Songs'];
  let scrollOffset = 0;
  let selectedEntry = -1;
  let journalContainer: PIXI.Container | null = null;

  const scene: Scene = {
    type: SceneType.JOURNAL,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      journalContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, journalContainer);

      // Background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill({ color: 0x0a0a12, alpha: 0.95 });
      journalContainer.addChild(bg);

      // Book-like background
      const bookWidth = 900;
      const bookHeight = 600;
      const bookX = (renderer.app.screen.width - bookWidth) / 2;
      const bookY = (renderer.app.screen.height - bookHeight) / 2;

      const bookBg = new PIXI.Graphics();
      bookBg.roundRect(bookX, bookY, bookWidth, bookHeight, 16);
      bookBg.fill({ color: 0x1a1510, alpha: 1 });
      bookBg.stroke({ color: 0x4a3a2a, width: 3 });
      journalContainer.addChild(bookBg);

      // Book spine
      const spine = new PIXI.Graphics();
      spine.rect(bookX - 8, bookY, 16, bookHeight);
      spine.fill({ color: 0x2a201a, alpha: 1 });
      journalContainer.addChild(spine);

      // Title
      const title = new PIXI.Text({
        text: 'JOURNAL',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 32,
          fontWeight: 'bold',
          fill: 0xe8dcc8,
          align: 'center',
        },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = bookY + 40;
      journalContainer.addChild(title);

      // Tab bar
      drawTabs(renderer, bookX, bookY, bookWidth);

      // Content area
      drawContent(renderer, bookX, bookY, bookWidth, bookHeight);

      // Hint
      const hint = new PIXI.Text({
        text: '←→ Tabs  •  ↑↓ Scroll  •  Enter Select  •  Esc Close',
        style: {
          fontFamily: 'monospace',
          fontSize: 11,
          fill: 0x5a4a3a,
          align: 'center',
        },
      });
      hint.anchor.set(0.5);
      hint.x = renderer.app.screen.width / 2;
      hint.y = bookY + bookHeight - 30;
      hint.name = 'hint';
      journalContainer.addChild(hint);

      setupInput();
    },

    update(dt: number) {
      // Handle scroll animation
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

function drawTabs(renderer: ReturnType<typeof getRenderer>, bookX: number, bookY: number, bookWidth: number): void {
  if (!journalContainer) return;

  const tabContainer = new PIXI.Container();
  tabContainer.name = 'tabContainer';
  tabContainer.x = bookX + 20;
  tabContainer.y = bookY + 80;
  journalContainer.addChild(tabContainer);

  const tabWidth = 160;
  tabs.forEach((tab, index) => {
    const x = index * (tabWidth + 4);

    const bg = new PIXI.Graphics();
    bg.roundRect(x, 0, tabWidth, 36, 8);
    const isActive = index === currentTab;
    bg.fill({ color: isActive ? 0x2a3a4a : 0x1a1510, alpha: 1 });
    bg.stroke({ color: isActive ? 0x4a9eff : 0x3a302a, width: isActive ? 2 : 1 });
    bg.name = `tab_bg_${index}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    tabContainer.addChild(bg);

    const text = new PIXI.Text({
      text: tab,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 14,
        fill: isActive ? 0x4a9eff : 0x8a7a6a,
        fontWeight: isActive ? 'bold' : 'normal',
        align: 'center',
      },
    });
    text.anchor.set(0.5);
    text.x = x + tabWidth / 2;
    text.y = 18;
    text.name = `tab_text_${index}`;
    tabContainer.addChild(text);

    bg.on('pointerdown', () => {
      currentTab = index;
      scrollOffset = 0;
      selectedEntry = -1;
      updateTabs();
      drawContent(getRenderer()!, bookX, bookY, bookWidth, 600);
      emit('ui:sfx', { id: 'menu_navigate' });
    });
  });
}

function updateTabs(): void {
  if (!journalContainer) return;

  const tabContainer = journalContainer.getChildByName('tabContainer') as PIXI.Container;
  if (!tabContainer) return;

  tabs.forEach((tab, index) => {
    const bg = tabContainer.getChildByName(`tab_bg_${index}`) as PIXI.Graphics;
    const text = tabContainer.getChildByName(`tab_text_${index}`) as PIXI.Text;

    const isActive = index === currentTab;
    if (bg) {
      bg.clear();
      bg.roundRect(index * 164, 0, 160, 36, 8);
      bg.fill({ color: isActive ? 0x2a3a4a : 0x1a1510, alpha: 1 });
      bg.stroke({ color: isActive ? 0x4a9eff : 0x3a302a, width: isActive ? 2 : 1 });
    }
    if (text) {
      text.style.fill = isActive ? 0x4a9eff : 0x8a7a6a;
      text.style.fontWeight = isActive ? 'bold' : 'normal';
    }
  });
}

function drawContent(renderer: ReturnType<typeof getRenderer>, bookX: number, bookY: number, bookWidth: number, bookHeight: number): void {
  if (!journalContainer) return;

  // Remove existing content
  const existing = journalContainer.getChildByName('contentContainer');
  if (existing) journalContainer.removeChild(existing);

  const contentContainer = new PIXI.Container();
  contentContainer.name = 'contentContainer';
  contentContainer.x = bookX + 40;
  contentContainer.y = bookY + 140;
  journalContainer.addChild(contentContainer);

  const contentWidth = bookWidth - 80;
  const contentHeight = bookHeight - 180;

  // Mask for scrolling
  const mask = new PIXI.Graphics();
  mask.rect(0, 0, contentWidth, contentHeight);
  contentContainer.mask = mask;
  contentContainer.addChild(mask);

  const state = getGameState();

  switch (currentTab) {
    case 0:
      drawQuests(contentContainer, contentWidth, contentHeight, state);
      break;
    case 1:
      drawLore(contentContainer, contentWidth, contentHeight, state);
      break;
    case 2:
      drawThreads(contentContainer, contentWidth, contentHeight, state);
      break;
    case 3:
      drawRelationships(contentContainer, contentWidth, contentHeight, state);
      break;
    case 4:
      drawSongs(contentContainer, contentWidth, contentHeight, state);
      break;
  }

  // Apply scroll
  contentContainer.y -= scrollOffset;
}

function drawQuests(container: PIXI.Container, width: number, height: number, state: any): void {
  let y = 0;

  // Active quests
  if (state.quests.active.length > 0) {
    const header = new PIXI.Text({
      text: 'ACTIVE QUESTS',
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xffd74a, fontWeight: 'bold' },
    });
    header.y = y;
    container.addChild(header);
    y += 30;

    state.quests.active.forEach((quest: any, index: number) => {
      const questContainer = createQuestEntry(quest, index, width);
      questContainer.y = y;
      container.addChild(questContainer);
      y += questContainer.height + 10;
    });
  } else {
    const empty = new PIXI.Text({
      text: 'No active quests.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, fontStyle: 'italic' },
    });
    empty.y = y;
    container.addChild(empty);
    y += 40;
  }

  // Completed quests
  if (state.quests.completed.length > 0) {
    y += 10;
    const header = new PIXI.Text({
      text: 'COMPLETED QUESTS',
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0x4aff4a, fontWeight: 'bold' },
    });
    header.y = y;
    container.addChild(header);
    y += 30;

    state.quests.completed.slice(-5).forEach((questId: string, index: number) => {
      const text = new PIXI.Text({
        text: `✓ ${formatQuestName(questId)}`,
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0x8a987a },
      });
      text.y = y;
      container.addChild(text);
      y += 25;
    });
  }

  container.height = y;
}

function createQuestEntry(quest: any, index: number, width: number): PIXI.Container {
  const entry = new PIXI.Container();
  entry.name = `quest_${quest.id}`;

  // Background
  const bg = new PIXI.Graphics();
  bg.roundRect(0, 0, width, 120, 8);
  bg.fill({ color: 0x1a1510, alpha: 1 });
  bg.stroke({ color: 0x3a302a, width: 1 });
  entry.addChild(bg);

  // Title
  const title = new PIXI.Text({
    text: quest.title,
    style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xe8dcc8, fontWeight: 'bold' },
  });
  title.x = 15;
  title.y = 10;
  entry.addChild(title);

  // Region
  const region = new PIXI.Text({
    text: quest.region,
    style: { fontFamily: 'Georgia, serif', fontSize: 11, fill: 0x4a9eff },
  });
  region.x = 15;
  region.y = 35;
  entry.addChild(region);

  // Description
  const desc = new PIXI.Text({
    text: quest.description,
    style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xa89888, lineHeight: 20, wordWrap: true, wordWrapWidth: width - 30 },
  });
  desc.x = 15;
  desc.y = 55;
  entry.addChild(desc);

  // Objectives
  let objY = 55 + desc.height + 5;
  quest.objectives.forEach((obj: any, i: number) => {
    const objText = new PIXI.Text({
      text: `${obj.completed ? '✓' : '○'} ${obj.description}`,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 12,
        fill: obj.completed ? 0x4aff4a : 0xc8b8a8,
      },
    });
    objText.x = 25;
    objText.y = objY;
    entry.addChild(objText);
    objY += 20;
  });

  entry.height = Math.max(120, objY + 10);

  // Selection
  entry.eventMode = 'static';
  entry.cursor = 'pointer';
  entry.on('pointerover', () => {
    selectedEntry = index;
    bg.clear();
    bg.roundRect(0, 0, width, entry.height, 8);
    bg.fill({ color: 0x2a3a4a, alpha: 1 });
    bg.stroke({ color: 0x4a9eff, width: 2 });
  });
  entry.on('pointerout', () => {
    if (selectedEntry === index) selectedEntry = -1;
    bg.clear();
    bg.roundRect(0, 0, width, entry.height, 8);
    bg.fill({ color: 0x1a1510, alpha: 1 });
    bg.stroke({ color: 0x3a302a, width: 1 });
  });

  return entry;
}

function drawLore(container: PIXI.Container, width: number, height: number, state: any): void {
  let y = 0;

  const loreEntries = [
    { id: 'lore_origin', title: 'The First Weaving', text: 'In the beginning, there was only the Loom. The Great Weaver spun the threads of reality, binding time, space, and memory into a single tapestry. This was the Perfect World.', discovered: true },
    { id: 'lore_unraveling', title: 'The Unraveling', text: 'No tapestry lasts forever. A thread snapped. Then another. The pattern frayed. The Great Weaver vanished. The world began to forget itself.', discovered: state.flags.lore_unraveling || false },
    { id: 'lore_threads', title: 'On Threads', text: 'Threads are the fundamental connections of reality. A memory is a thread. A promise is a thread. A place holds threads of all who visited. To see threads is to see truth.', discovered: state.flags.lore_threads || false },
    { id: 'lore_reweaving', title: 'The Art of Reweaving', text: 'To Reweave is to choose. Restore what was lost. Change what was wrong. Destroy what harms. Create what is needed. Each choice echoes through the pattern.', discovered: state.flags.lore_reweaving || false },
    { id: 'lore_loom_pieces', title: 'The Loom Pieces', text: 'Four pieces. Four regions. Each piece holds a quarter of the Pattern. Together, they can weave any ending. But each piece demands a sacrifice.', discovered: state.flags.lore_loom_pieces || false },
  ];

  loreEntries.forEach((lore, index) => {
    if (!lore.discovered) return;

    const entry = new PIXI.Container();
    entry.y = y;

    const title = new PIXI.Text({
      text: lore.title,
      style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xffd74a, fontWeight: 'bold' },
    });
    title.x = 15;
    entry.addChild(title);

    const text = new PIXI.Text({
      text: lore.text,
      style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xa89888, lineHeight: 20, wordWrap: true, wordWrapWidth: width - 30 },
    });
    text.x = 15;
    text.y = 30;
    entry.addChild(text);

    // Divider
    const divider = new PIXI.Graphics();
    divider.moveTo(15, text.y + text.height + 10);
    divider.lineTo(width - 15, text.y + text.height + 10);
    divider.stroke({ color: 0x3a302a, width: 1 });
    entry.addChild(divider);

    entry.height = text.y + text.height + 20;
    container.addChild(entry);
    y += entry.height;
  });

  if (y === 0) {
    const empty = new PIXI.Text({
      text: 'No lore discovered yet. Explore the world and speak with its inhabitants.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 30 },
    });
    empty.y = y;
    container.addChild(empty);
  }

  container.height = y;
}

function drawThreads(container: PIXI.Container, width: number, height: number, state: any): void {
  let y = 0;

  const allThreads = [
    { id: 'thread_lumina_1', region: 'Lumina', name: 'First Weaving', type: 'Memory', desc: 'The memory of the first thread spun.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_lumina_1') },
    { id: 'thread_lumina_2', region: 'Lumina', name: 'Broken Loom', type: 'Object', desc: 'A loom shattered by the Unraveling.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_lumina_2') },
    { id: 'thread_lumina_3', region: 'Lumina', name: 'Tide Pools', type: 'Place', desc: 'Where threads reflect like starlight.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_lumina_3') },
    { id: 'thread_umbra_1', region: 'Umbra', name: 'Forgotten Promise', type: 'Memory', desc: 'A vow made in darkness.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_umbra_1') },
    { id: 'thread_umbra_2', region: 'Umbra', name: 'Shadow Beast', type: 'Creature', desc: 'A creature woven from fear.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_umbra_2') },
    { id: 'thread_verdant_1', region: 'Verdant', name: 'Root Memory', type: 'Memory', desc: 'The first seed planted.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_verdant_1') },
    { id: 'thread_verdant_2', region: 'Verdant', name: 'Singing Grove', type: 'Place', desc: 'Where trees remember every song.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_verdant_2') },
    { id: 'thread_cinder_1', region: 'Cinder', name: 'The Great Burn', type: 'Event', desc: 'When the sky fell as ash.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_cinder_1') },
    { id: 'thread_cinder_2', region: 'Cinder', name: 'Ember Core', type: 'Object', desc: 'Heart of the volcano.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_cinder_2') },
    { id: 'thread_aether_1', region: 'Aether', name: 'Starfall', type: 'Memory', desc: 'When stars walked the earth.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_aether_1') },
    { id: 'thread_aether_2', region: 'Aether', name: 'Cloud Anchor', type: 'Place', desc: 'Where islands were tethered.', discovered: state.signatureMechanic.discoveredThreads.includes('thread_aether_2') },
  ];

  const discoveredThreads = allThreads.filter(t => t.discovered);

  if (discoveredThreads.length === 0) {
    const empty = new PIXI.Text({
      text: 'No threads discovered. Use Unravel to reveal hidden threads in the world.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 30 },
    });
    empty.y = y;
    container.addChild(empty);
  } else {
    // Group by region
    const byRegion: Record<string, typeof discoveredThreads> = {};
    discoveredThreads.forEach(t => {
      if (!byRegion[t.region]) byRegion[t.region] = [];
      byRegion[t.region].push(t);
    });

    Object.entries(byRegion).forEach(([region, threads]) => {
      const regionHeader = new PIXI.Text({
        text: region.toUpperCase(),
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0x4a9eff, fontWeight: 'bold' },
      });
      regionHeader.y = y;
      container.addChild(regionHeader);
      y += 30;

      threads.forEach((thread, index) => {
        const entry = new PIXI.Container();
        entry.y = y;

        // Type icon
        const typeColors: Record<string, number> = {
          Memory: 0x4a9eff,
          Object: 0xffd74a,
          Creature: 0xff6b6b,
          Place: 0x4aff4a,
          Event: 0xc84aff,
        };

        const typeIcon = new PIXI.Graphics();
        typeIcon.circle(15, 10, 6);
        typeIcon.fill(typeColors[thread.type] || 0x8a7a6a);
        entry.addChild(typeIcon);

        const name = new PIXI.Text({
          text: thread.name,
          style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0xe8dcc8, fontWeight: 'bold' },
        });
        name.x = 30;
        name.y = 2;
        entry.addChild(name);

        const desc = new PIXI.Text({
          text: thread.desc,
          style: { fontFamily: 'Georgia, serif', fontSize: 12, fill: 0x8a7a6a },
        });
        desc.x = 30;
        desc.y = 22;
        entry.addChild(desc);

        entry.height = 40;
        container.addChild(entry);
        y += entry.height + 5;
      });

      y += 10;
    });
  }

  container.height = y;
}

function drawRelationships(container: PIXI.Container, width: number, height: number, state: any): void {
  let y = 0;

  const npcs = Object.entries(state.relationships.npcs);

  if (npcs.length === 0) {
    const empty = new PIXI.Text({
      text: 'No relationships formed yet. Speak with the people you meet.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 30 },
    });
    empty.y = y;
    container.addChild(empty);
  } else {
    npcs.forEach(([id, rel]: [string, any]) => {
      const entry = new PIXI.Container();
      entry.y = y;

      // Name
      const name = new PIXI.Text({
        text: formatNPCName(id),
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xffd74a, fontWeight: 'bold' },
      });
      name.x = 15;
      entry.addChild(name);

      // Disposition bar
      const dispBg = new PIXI.Graphics();
      dispBg.roundRect(15, 30, 200, 8, 4);
      dispBg.fill({ color: 0x1a1510, alpha: 1 });
      entry.addChild(dispBg);

      const dispFill = new PIXI.Graphics();
      const dispPct = (rel.disposition + 100) / 200;
      dispFill.roundRect(15, 30, 200 * dispPct, 8, 4);
      const dispColor = rel.disposition > 20 ? 0x4aff4a : (rel.disposition < -20 ? 0xff6b6b : 0xffd74a);
      dispFill.fill(dispColor);
      entry.addChild(dispFill);

      const dispLabel = new PIXI.Text({
        text: `Disposition: ${rel.disposition}`,
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x8a7a6a },
      });
      dispLabel.x = 230;
      dispLabel.y = 28;
      entry.addChild(dispLabel);

      // Trust
      const trustLabel = new PIXI.Text({
        text: `Trust: ${rel.trust}/100`,
        style: { fontFamily: 'monospace', fontSize: 10, fill: 0x8a7a6a },
      });
      trustLabel.x = 15;
      trustLabel.y = 45;
      entry.addChild(trustLabel);

      // Known facts
      if (rel.knownFacts.length > 0) {
        const facts = new PIXI.Text({
          text: `Known: ${rel.knownFacts.join(', ')}`,
          style: { fontFamily: 'Georgia, serif', fontSize: 11, fill: 0x6a5a4a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 30 },
        });
        facts.x = 15;
        facts.y = 65;
        entry.addChild(facts);
        entry.height = facts.y + facts.height + 10;
      } else {
        entry.height = 80;
      }

      // Divider
      const divider = new PIXI.Graphics();
      divider.moveTo(15, entry.height - 5);
      divider.lineTo(width - 15, entry.height - 5);
      divider.stroke({ color: 0x3a302a, width: 1 });
      entry.addChild(divider);

      container.addChild(entry);
      y += entry.height;
    });
  }

  container.height = y;
}

function drawSongs(container: PIXI.Container, width: number, height: number, state: any): void {
  let y = 0;

  const songs = [
    { id: 'song_lumina', title: 'Tide\'s Lullaby', region: 'Lumina', lyrics: 'Where silver threads kiss the shore...', discovered: state.flags.song_lumina || false },
    { id: 'song_umbra', title: 'Shadow\'s Hymn', region: 'Umbra', lyrics: 'In darkness deep, a promise sleeps...', discovered: state.flags.song_umbra || false },
    { id: 'song_verdant', title: 'Root Song', region: 'Verdant', lyrics: 'Deep below where memories grow...', discovered: state.flags.song_verdant || false },
    { id: 'song_cinder', title: 'Ember\'s Dirge', region: 'Cinder', lyrics: 'Ash to ash, and dust to flame...', discovered: state.flags.song_cinder || false },
    { id: 'song_aether', title: 'Star Weaver\'s Melody', region: 'Aether', lyrics: 'Above the clouds, the pattern turns...', discovered: state.flags.song_aether || false },
  ];

  const discoveredSongs = songs.filter(s => s.discovered);

  if (discoveredSongs.length === 0) {
    const empty = new PIXI.Text({
      text: 'No songs learned. Listen to the world\'s music - some NPCs may teach you.',
      style: { fontFamily: 'Georgia, serif', fontSize: 14, fill: 0x6a5a4a, fontStyle: 'italic', wordWrap: true, wordWrapWidth: width - 30 },
    });
    empty.y = y;
    container.addChild(empty);
  } else {
    discoveredSongs.forEach((song, index) => {
      const entry = new PIXI.Container();
      entry.y = y;

      const title = new PIXI.Text({
        text: song.title,
        style: { fontFamily: 'Georgia, serif', fontSize: 16, fill: 0xffd74a, fontWeight: 'bold' },
      });
      title.x = 15;
      entry.addChild(title);

      const region = new PIXI.Text({
        text: song.region,
        style: { fontFamily: 'Georgia, serif', fontSize: 11, fill: 0x4a9eff },
      });
      region.x = 15;
      region.y = 28;
      entry.addChild(region);

      const lyrics = new PIXI.Text({
        text: song.lyrics,
        style: { fontFamily: 'Georgia, serif', fontSize: 13, fill: 0xa89888, fontStyle: 'italic', lineHeight: 20, wordWrap: true, wordWrapWidth: width - 30 },
      });
      lyrics.x = 15;
      lyrics.y = 50;
      entry.addChild(lyrics);

      // Play button
      const playBtn = new PIXI.Graphics();
      playBtn.circle(width - 40, 30, 16);
      playBtn.fill({ color: 0x4a9eff, alpha: 0.3 });
      playBtn.stroke({ color: 0x4a9eff, width: 2 });
      playBtn.eventMode = 'static';
      playBtn.cursor = 'pointer';
      playBtn.name = `play_${song.id}`;
      entry.addChild(playBtn);

      const playIcon = new PIXI.Text({
        text: '▶',
        style: { fontSize: 14, fill: 0x4a9eff },
      });
      playIcon.anchor.set(0.5);
      playIcon.x = width - 40;
      playIcon.y = 26;
      entry.addChild(playIcon);

      playBtn.on('pointerdown', () => {
        emit('audio:playSong', { songId: song.id });
        emit('ui:sfx', { id: 'menu_confirm' });
      });

      entry.height = lyrics.y + lyrics.height + 20;

      // Divider
      const divider = new PIXI.Graphics();
      divider.moveTo(15, entry.height - 5);
      divider.lineTo(width - 15, entry.height - 5);
      divider.stroke({ color: 0x3a302a, width: 1 });
      entry.addChild(divider);

      container.addChild(entry);
      y += entry.height;
    });
  }

  container.height = y;
}

function formatQuestName(questId: string): string {
  return questId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatNPCName(npcId: string): string {
  const names: Record<string, string> = {
    elara: 'Elara - Weaver',
    finnegan: 'Finnegan - Fisher',
    maris: 'Maris - Lorekeeper',
    varyn: 'Varyn - Shadow Walker',
    nyx: 'Nyx - Dream Weaver',
    sylas: 'Sylas - Root Warden',
    lyra: 'Lyra - Song Weaver',
    kael: 'Kael - Ash Seeker',
    ember: 'Ember - Flame Keeper',
    astrid: 'Astrid - Star Reader',
    orion: 'Orion - Sky Navigator',
  };
  return names[npcId] || npcId;
}

let inputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  inputUnsubscribers = [
    on('input:action:menuLeft', onTabLeft),
    on('input:action:menuRight', onTabRight),
    on('input:action:menuUp', onScrollUp),
    on('input:action:menuDown', onScrollDown),
    on('input:action:confirm', onConfirm),
    on('input:action:back', onBack),
    on('input:action:journal', onBack),
  ];
}

function cleanupInput(): void {
  inputUnsubscribers.forEach(unsub => unsub());
  inputUnsubscribers = [];
}

function onTabLeft(): void {
  currentTab = (currentTab - 1 + tabs.length) % tabs.length;
  scrollOffset = 0;
  selectedEntry = -1;
  updateTabs();
  drawContent(getRenderer()!, 0, 0, 900, 600);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onTabRight(): void {
  currentTab = (currentTab + 1) % tabs.length;
  scrollOffset = 0;
  selectedEntry = -1;
  updateTabs();
  drawContent(getRenderer()!, 0, 0, 900, 600);
  emit('ui:sfx', { id: 'menu_navigate' });
}

function onScrollUp(): void {
  scrollOffset = Math.max(0, scrollOffset - 40);
  const content = journalContainer?.getChildByName('contentContainer');
  if (content) content.y = (getRenderer()!.app.screen.height - 600) / 2 + 140 - scrollOffset;
}

function onScrollDown(): void {
  const content = journalContainer?.getChildByName('contentContainer');
  if (content) {
    const maxScroll = Math.max(0, content.height - 420);
    scrollOffset = Math.min(maxScroll, scrollOffset + 40);
    content.y = (getRenderer()!.app.screen.height - 600) / 2 + 140 - scrollOffset;
  }
}

function onConfirm(): void {
  // Could expand quest details, play song, etc.
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onBack(): void {
  emit('scene:pop', { transition: Transitions.fade(200) });
}