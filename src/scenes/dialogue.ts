/**
 * Dialogue Scene - NPC conversations with choices, relationships, branching
 */

import { Scene, SceneType } from '../core/sceneManager.js';
import { emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { getGameState } from '../main.js';
import * as PIXI from 'pixi.js';

type Unsubscribe = () => void;

export function createDialogueScene(): Scene {
  let currentDialogue: DialogueData | null = null;
  let currentNode: DialogueNode | null = null;
  let textIndex = 0;
  let isTyping = false;
  let typeSpeed = 30;
  let lastTypeTime = 0;
  let choiceIndex = 0;
  let dialogueContainer: PIXI.Container | null = null;
  let textObject: PIXI.Text | null = null;
  let nameObject: PIXI.Text | null = null;
  let portraitObject: PIXI.Container | null = null;
  let choiceContainer: PIXI.Container | null = null;
  let continueHint: PIXI.Text | null = null;
  let inputUnsubscribers: Unsubscribe[] = [];
  let activeScene: Scene | null = null;

  const scene: Scene = {
    type: SceneType.DIALOGUE,
    blocksLower: true,
    rendersOverLower: true,
    transparent: true,
    inputUnsubscribers: [],

    async init(data?: { npcId: string; npcName: string; npcRole: string }) {
      const renderer = getRenderer();
      if (!renderer || !data) return;

      activeScene = scene;

      currentDialogue = loadDialogue(data.npcId);
      if (!currentDialogue) {
        console.warn(`No dialogue found for NPC: ${data.npcId}`);
        emit('scene:pop');
        return;
      }

      currentNode = currentDialogue.nodes.start;
      if (!currentNode) {
        emit('scene:pop');
        return;
      }

      dialogueContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.OVERLAY, dialogueContainer);

      createDialogueUI(renderer, dialogueContainer, data);
      setupInput();

      showNode(currentNode);
    },

    update(dt: number) {
      if (isTyping) {
        const now = performance.now();
        if (now - lastTypeTime >= typeSpeed) {
          typeNextCharacter();
          lastTypeTime = now;
        }
      }

      if (continueHint && !isTyping && !currentNode?.choices?.length) {
        continueHint.alpha = 0.5 + Math.sin(performance.now() * 0.005) * 0.5;
      }
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) {
        renderer.clearLayer(RenderLayer.OVERLAY);
      }
      cleanupInput();
      currentDialogue = null;
      currentNode = null;
      activeScene = null;
      inputUnsubscribers = [];
    },
  };

  return scene;
}

function createDialogueUI(
  renderer: ReturnType<typeof getRenderer>,
  container: PIXI.Container,
  data: { npcId: string; npcName: string; npcRole: string }
): void {
  const width = renderer.app.screen.width;
  const height = renderer.app.screen.height;

  const panelHeight = 220;
  const panelY = height - panelHeight - 40;

  const bg = new PIXI.Graphics();
  bg.roundRect(40, panelY, width - 80, panelHeight, 16);
  bg.fill({ color: 0x0a0a12, alpha: 0.95 });
  bg.stroke({ color: 0x4a9eff, width: 2, alpha: 0.5 });
  bg.name = 'dialogueBg';
  container.addChild(bg);

  const portraitSize = 120;
  const portraitX = 60;
  const portraitY = panelY + (panelHeight - portraitSize) / 2;

  portraitObject = new PIXI.Container();
  portraitObject.x = portraitX;
  portraitObject.y = portraitY;
  portraitObject.name = 'portrait';
  container.addChild(portraitObject);

  drawPortrait(portraitObject, data.npcRole);

  nameObject = new PIXI.Text({
    text: data.npcName,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xffd74a,
    },
  });
  nameObject.x = portraitX + portraitSize + 20;
  nameObject.y = panelY + 20;
  nameObject.name = 'npcName';
  container.addChild(nameObject);

  const roleText = new PIXI.Text({
    text: data.npcRole,
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 12,
      fill: 0x8a7a6a,
      fontStyle: 'italic',
    },
  });
  roleText.x = nameObject.x;
  roleText.y = nameObject.y + 28;
  roleText.name = 'npcRole';
  container.addChild(roleText);

  textObject = new PIXI.Text({
    text: '',
    style: {
      fontFamily: 'Georgia, serif',
      fontSize: 18,
      fill: 0xe8dcc8,
      lineHeight: 26,
      wordWrap: true,
      wordWrapWidth: width - 280,
    },
  });
  textObject.x = nameObject.x;
  textObject.y = roleText.y + 30;
  textObject.name = 'dialogueText';
  container.addChild(textObject);

  choiceContainer = new PIXI.Container();
  choiceContainer.name = 'choices';
  choiceContainer.x = nameObject.x;
  choiceContainer.y = textObject.y + 100;
  container.addChild(choiceContainer);

  continueHint = new PIXI.Text({
    text: '▼ Press Enter to continue',
    style: {
      fontFamily: 'monospace',
      fontSize: 12,
      fill: 0x6a5a4a,
    },
  });
  continueHint.anchor.set(1, 0);
  continueHint.x = width - 60;
  continueHint.y = panelY + panelHeight - 30;
  continueHint.name = 'continueHint';
  continueHint.visible = false;
  container.addChild(continueHint);
}

function drawPortrait(container: PIXI.Container, role: string): void {
  const size = 120;
  const colors: Record<string, number> = {
    elder: 0xc8b8a8,
    fisher: 0xa89878,
    scholar: 0x8898a8,
    rogue: 0x685878,
    mystic: 0x887898,
    guardian: 0x789868,
    bard: 0x988868,
    survivor: 0x887868,
    firekeeper: 0xa86848,
    seer: 0x8898b8,
    pilot: 0x7888a8,
    weaver: 0x88a8c8,
    lorekeeper: 0x9898a8,
  };

  const color = colors[role] || 0xa8a8a8;

  const bg = new PIXI.Graphics();
  bg.circle(size / 2, size / 2, size / 2 - 4);
  bg.fill({ color: 0x1a1a2e, alpha: 1 });
  bg.stroke({ color: color, width: 3 });
  container.addChild(bg);

  const head = new PIXI.Graphics();
  head.circle(size / 2, size / 3, size / 5);
  head.fill(color);
  container.addChild(head);

  const shoulders = new PIXI.Graphics();
  shoulders.ellipse(size / 2, size * 0.85, size / 3, size / 6);
  shoulders.fill(color);
  container.addChild(shoulders);
}

function loadDialogue(npcId: string): DialogueData | null {
  const dialogues: Record<string, DialogueData> = {
    elara: {
      npcId: 'elara',
      nodes: {
        start: {
          id: 'start',
          text: 'Ah, a new thread approaches. I am Elara, keeper of the First Loom. The Unraveling has touched us all, but you... you carry something different.',
          speaker: 'elara',
          choices: [
            { id: 'who', text: 'Who are you?', next: 'intro_who' },
            { id: 'unraveling', text: 'What is the Unraveling?', next: 'intro_unraveling' },
            { id: 'loom', text: 'The First Loom?', next: 'intro_loom' },
            { id: 'leave', text: 'I must go.', next: 'exit' },
          ],
        },
        intro_who: {
          id: 'intro_who',
          text: 'I was the first to hear the threads sing. Before the Unraveling, I wove the patterns that held Lumina together. Now I simply... remember.',
          speaker: 'elara',
          choices: [
            { id: 'back', text: 'Tell me about the Unraveling.', next: 'intro_unraveling' },
            { id: 'back2', text: 'What is the First Loom?', next: 'intro_loom' },
            { id: 'leave', text: 'I must go.', next: 'exit' },
          ],
        },
        intro_unraveling: {
          id: 'intro_unraveling',
          text: 'The Unraveling... a tear in the fabric of reality itself. Threads that once bound the world together snapped. Memories lost. Places forgotten. People... undone. You have the Sight. You can see the threads. You can *pull* them.',
          speaker: 'elara',
          choices: [
            { id: 'sight', text: 'How do I use this Sight?', next: 'intro_sight' },
            { id: 'fix', text: 'Can it be fixed?', next: 'intro_fix' },
            { id: 'leave', text: 'I must go.', next: 'exit' },
          ],
        },
        intro_loom: {
          id: 'intro_loom',
          text: 'The First Loom sits at the heart of Lumina. It was the anchor for all weaving in this world. When the Unraveling came, the Loom shattered. Its pieces scattered across the regions. Finding them... that is your path.',
          speaker: 'elara',
          choices: [
            { id: 'pieces', text: 'Where are the pieces?', next: 'intro_pieces' },
            { id: 'back', text: 'What is the Unraveling?', next: 'intro_unraveling' },
            { id: 'leave', text: 'I must go.', next: 'exit' },
          ],
        },
        intro_sight: {
          id: 'intro_sight',
          text: 'Press the Unravel key to see the threads. They glow with a pale light. Move closer to hear their whispers. Some threads can be Rewoven - changed, restored, or severed. But each choice costs thread energy. Use it wisely.',
          speaker: 'elara',
          choices: [
            { id: 'energy', text: 'Thread energy?', next: 'intro_energy' },
            { id: 'try', text: 'Let me try.', next: 'exit' },
          ],
          effects: { grantAbility: 'unravel_basic' },
        },
        intro_energy: {
          id: 'intro_energy',
          text: 'Your connection to the threads. It regenerates slowly, or you can find thread wisps in the world. The more you Unravel, the stronger your connection grows. But beware - pulling too hard can snap a thread forever.',
          speaker: 'elara',
          choices: [
            { id: 'try', text: 'I understand. Let me try.', next: 'exit' },
          ],
        },
        intro_fix: {
          id: 'intro_fix',
          text: 'Perhaps. The Loom pieces hold the pattern of a perfect world. Reassemble them, and you choose what pattern to weave. But each piece requires a choice. A sacrifice. A Reweaving. The ending you create... depends on which threads you pull.',
          speaker: 'elara',
          choices: [
            { id: 'endings', text: 'Endings?', next: 'intro_endings' },
            { id: 'try', text: "I'll find the pieces.", next: 'exit' },
          ],
        },
        intro_endings: {
          id: 'intro_endings',
          text: 'Four paths. Restoration - the world as it was. Transformation - the world as it could be. Severance - cut the threads, end the suffering. Unity - bind all threads into one. Your choices write the final pattern.',
          speaker: 'elara',
          choices: [
            { id: 'try', text: "I'll decide when the time comes.", next: 'exit' },
          ],
        },
        intro_pieces: {
          id: 'intro_pieces',
          text: 'One lies in Umbra, the Shadowed Vale. Another in Verdant, the Living Forest. The third in Cinder, the Ash Wastes. The final in Aether, the Sky Islands. Each region holds its own threads, its own secrets.',
          speaker: 'elara',
          choices: [
            { id: 'try', text: "I'll seek them out.", next: 'exit' },
          ],
          effects: { addQuest: 'find_loom_pieces' },
        },
        exit: {
          id: 'exit',
          text: 'Go then. The threads await your touch. Return when you have found a piece, or when you need guidance.',
          speaker: 'elara',
          choices: [],
          effects: { addQuest: 'meet_elara' },
          onEnd: () => emit('scene:pop'),
        },
      },
    },
    finnegan: {
      npcId: 'finnegan',
      nodes: {
        start: {
          id: 'start',
          text: "Well well! A fresh face in Lumina! Name's Finnegan. Best fisher on the coast - present company excluded, of course. The tide's been strange lately. Fish swimming in patterns. Like they're *following* something.",
          speaker: 'finnegan',
          choices: [
            { id: 'patterns', text: 'Patterns?', next: 'patterns' },
            { id: 'unraveling', text: 'Heard of the Unraveling?', next: 'unraveling' },
            { id: 'leave', text: "Nice meeting you.", next: 'exit' },
          ],
        },
        patterns: {
          id: 'patterns',
          text: "Aye. Silver threads in the water, visible only at dawn. My nets catch nothing but old memories - a child's toy, a wedding ring, a letter never sent. The sea remembers what the land forgets.",
          speaker: 'finnegan',
          choices: [
            { id: 'thread', text: "That sounds like a thread.", next: 'thread_hint' },
            { id: 'leave', text: 'Interesting. Goodbye.', next: 'exit' },
          ],
        },
        thread_hint: {
          id: 'thread_hint',
          text: "A thread? Ha! You speak like Elara. She's the only one who uses that word. If you've got the Sight, check the tide pools at dawn. The big one by the old pier. Something's *calling* from down there.",
          speaker: 'finnegan',
          choices: [
            { id: 'thanks', text: 'Thanks for the tip.', next: 'exit' },
          ],
          effects: { revealThread: 'thread_lumina_3' },
        },
        unraveling: {
          id: 'unraveling',
          text: "The Unraveling? That's what the elders call it. Me? I call it 'the great tangle.' My nets come up knotted in ways no knot should hold. The fish... they swim backwards sometimes. Time's got loose stitches.",
          speaker: 'finnegan',
          choices: [
            { id: 'back', text: 'Tell me about the patterns.', next: 'patterns' },
            { id: 'leave', text: 'Goodbye.', next: 'exit' },
          ],
        },
        exit: {
          id: 'exit',
          text: "Safe travels, thread-walker. If you catch anything strange in your travels - bring it to Finnegan. I'll trade you a good meal for a good story.",
          speaker: 'finnegan',
          choices: [],
          onEnd: () => emit('scene:pop'),
        },
      },
    },
  };

  return dialogues[npcId] || null;
}

interface DialogueData {
  npcId: string;
  nodes: Record<string, DialogueNode>;
}

interface DialogueNode {
  id: string;
  text: string;
  speaker: string;
  choices: DialogueChoice[];
  effects?: DialogueEffects;
  onEnd?: () => void;
}

interface DialogueChoice {
  id: string;
  text: string;
  next: string;
  condition?: (state: any) => boolean;
}

interface DialogueEffects {
  grantAbility?: string;
  addQuest?: string;
  revealThread?: string;
  changeRelationship?: { npcId: string; disposition: number; trust: number };
  setFlag?: { flag: string; value: boolean };
  giveItem?: string;
}

function showNode(node: DialogueNode): void {
  if (!textObject || !choiceContainer || !continueHint) return;

  currentNode = node;
  textIndex = 0;
  isTyping = true;
  lastTypeTime = performance.now();

  choiceContainer.removeChildren();

  continueHint.visible = false;

  if (node.effects) {
    applyEffects(node.effects);
  }
}

function typeNextCharacter(): void {
  if (!textObject || !currentNode) return;

  const fullText = currentNode.text;
  if (textIndex < fullText.length) {
    textObject.text = fullText.substring(0, textIndex + 1);
    textIndex++;
  } else {
    isTyping = false;
    onTextComplete();
  }
}

function onTextComplete(): void {
  if (!currentNode || !choiceContainer || !continueHint) return;

  if (currentNode.choices.length > 0) {
    createChoices(currentNode.choices);
  } else {
    continueHint.visible = true;
    continueHint.text = '▼ Press Enter to continue';
  }
}

function createChoices(choices: DialogueChoice[]): void {
  if (!choiceContainer) return;

  const state = getGameState();
  choiceIndex = 0;

  let validIndex = 0;
  for (let i = 0; i < choices.length; i++) {
    const choice = choices[i];
    if (choice.condition && !choice.condition(state)) continue;
    validIndex = i;
    break;
  }

  for (let i = 0; i < choices.length; i++) {
    const choice = choices[i];

    if (choice.condition && !choice.condition(state)) continue;

    const y = i * 40;

    const bg = new PIXI.Graphics();
    bg.roundRect(-10, y - 5, 500, 34, 6);
    bg.fill({ color: 0x1a1a2e, alpha: 0 });
    bg.name = `choice_bg_${choice.id}`;
    bg.eventMode = 'static';
    bg.cursor = 'pointer';
    choiceContainer.addChild(bg);

    const text = new PIXI.Text({
      text: choice.text,
      style: {
        fontFamily: 'Georgia, serif',
        fontSize: 16,
        fill: 0xc8b8a8,
      },
    });
    text.x = 0;
    text.y = y;
    text.name = `choice_text_${choice.id}`;
    choiceContainer.addChild(text);

    const indicator = new PIXI.Graphics();
    indicator.circle(-20, y + 10, 5);
    indicator.fill(0x4a9eff);
    indicator.alpha = 0;
    indicator.name = `choice_indicator_${choice.id}`;
    choiceContainer.addChild(indicator);

    bg.on('pointerover', () => {
      choiceIndex = i;
      updateChoiceSelection(choices);
    });
    bg.on('pointerdown', () => {
      selectChoice(choice);
    });
  }

  updateChoiceSelection(choices);
}

function updateChoiceSelection(choices: DialogueChoice[]): void {
  if (!choiceContainer || !currentNode) return;

  let visibleIndex = 0;
  choices.forEach((choice, index) => {
    if (choice.condition && !choice.condition(getGameState())) return;

    const bg = choiceContainer.getChildByName(`choice_bg_${choice.id}`) as PIXI.Graphics;
    const text = choiceContainer.getChildByName(`choice_text_${choice.id}`) as PIXI.Text;
    const indicator = choiceContainer.getChildByName(`choice_indicator_${choice.id}`) as PIXI.Graphics;

    if (visibleIndex === choiceIndex && index === choiceIndex) {
      if (bg) {
        bg.clear();
        bg.roundRect(-10, visibleIndex * 40 - 5, 500, 34, 6);
        bg.fill({ color: 0x4a9eff, alpha: 0.2 });
      }
      if (text) text.style.fill = 0x4a9eff;
      if (indicator) indicator.alpha = 1;
    } else {
      if (bg) {
        bg.clear();
        bg.roundRect(-10, visibleIndex * 40 - 5, 500, 34, 6);
        bg.fill({ color: 0x1a1a2e, alpha: 0 });
      }
      if (text) text.style.fill = 0xc8b8a8;
      if (indicator) indicator.alpha = 0;
    }

    visibleIndex++;
  });
}

function selectChoice(choice: DialogueChoice): void {
  if (!currentDialogue) return;

  const nextNode = currentDialogue.nodes[choice.next];
  if (nextNode) {
    showNode(nextNode);
  } else if (choice.next === 'exit') {
    if (currentNode?.onEnd) currentNode.onEnd();
    emit('scene:pop');
  }
}

function applyEffects(effects: DialogueEffects): void {
  const state = getGameState();

  if (effects.grantAbility) {
    if (!state.abilities.unlocked.includes(effects.grantAbility)) {
      state.abilities.unlocked.push(effects.grantAbility);
      emit('ui:notification', { message: `Ability unlocked: ${effects.grantAbility}`, type: 'success' });
    }
  }

  if (effects.addQuest) {
    emit('quest:add', { questId: effects.addQuest });
  }

  if (effects.revealThread) {
    if (!state.signatureMechanic.discoveredThreads.includes(effects.revealThread)) {
      state.signatureMechanic.discoveredThreads.push(effects.revealThread);
      emit('ui:notification', { message: 'Thread discovered!', type: 'success' });
    }
  }

  if (effects.changeRelationship) {
    const rel = state.relationships.npcs[effects.changeRelationship.npcId];
    if (rel) {
      rel.disposition += effects.changeRelationship.disposition;
      rel.trust += effects.changeRelationship.trust;
    }
  }

  if (effects.giveItem) {
    emit('inventory:add', { itemId: effects.giveItem });
  }
}

let dialogueInputUnsubscribers: Unsubscribe[] = [];

function setupInput(): void {
  dialogueInputUnsubscribers = [
    on('input:action:confirm', onConfirm),
    on('input:action:menuUp', onMenuUp),
    on('input:action:menuDown', onMenuDown),
    on('input:action:back', onBack),
  ];
}

function cleanupInput(): void {
  dialogueInputUnsubscribers.forEach(unsub => unsub());
  dialogueInputUnsubscribers = [];
}

function onConfirm(): void {
  if (isTyping) {
    if (textObject && currentNode) {
      textObject.text = currentNode.text;
      isTyping = false;
      onTextComplete();
    }
    return;
  }

  if (currentNode?.choices.length) {
    const validChoices = currentNode.choices.filter(c => !c.condition || c.condition(getGameState()));
    if (validChoices[choiceIndex]) {
      selectChoice(validChoices[choiceIndex]);
    }
  } else {
    if (currentNode?.onEnd) currentNode.onEnd();
    emit('scene:pop');
  }
  emit('ui:sfx', { id: 'menu_confirm' });
}

function onMenuUp(): void {
  if (currentNode?.choices.length) {
    const validChoices = currentNode.choices.filter(c => !c.condition || c.condition(getGameState()));
    choiceIndex = (choiceIndex - 1 + validChoices.length) % validChoices.length;
    updateChoiceSelection(validChoices);
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onMenuDown(): void {
  if (currentNode?.choices.length) {
    const validChoices = currentNode.choices.filter(c => !c.condition || c.condition(getGameState()));
    choiceIndex = (choiceIndex + 1) % validChoices.length;
    updateChoiceSelection(validChoices);
    emit('ui:sfx', { id: 'menu_navigate' });
  }
}

function onBack(): void {
  if (isTyping) {
    if (textObject && currentNode) {
      textObject.text = currentNode.text;
      isTyping = false;
      onTextComplete();
    }
  } else if (!currentNode?.choices.length) {
    if (currentNode?.onEnd) currentNode.onEnd();
    emit('scene:pop');
  }
}