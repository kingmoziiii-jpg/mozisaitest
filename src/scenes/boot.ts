/**
 * Boot Scene - Initial loading, asset generation, system checks
 */

import { Scene, SceneType } from '../core/sceneManager.js';
import { eventBus, emit, on } from '../core/eventBus.js';
import { getRenderer, RenderLayer } from '../render/renderer.js';
import { RNG, createRNG } from '../core/rng.js';
import * as PIXI from 'pixi.js';

export function createBootScene(): Scene {
  let progress = 0;
  let currentStep = 'Initializing...';
  const steps = [
    { name: 'RNG', weight: 5 },
    { name: 'Renderer', weight: 10 },
    { name: 'Procedural Assets', weight: 30 },
    { name: 'World Data', weight: 20 },
    { name: 'Audio Engine', weight: 10 },
    { name: 'UI Systems', weight: 10 },
    { name: 'Finalizing', weight: 15 },
  ];
  let currentStepIndex = 0;
  let stepProgress = 0;

  const scene: Scene = {
    type: SceneType.BOOT,
    blocksLower: true,
    rendersOverLower: false,

    async init() {
      const renderer = getRenderer();
      if (!renderer) return;

      // Create loading UI
      const loadingContainer = new PIXI.Container();
      renderer.addToLayer(RenderLayer.UI, loadingContainer);

      // Background
      const bg = new PIXI.Graphics();
      bg.rect(0, 0, renderer.app.screen.width, renderer.app.screen.height);
      bg.fill(0x0a0a12);
      loadingContainer.addChild(bg);

      // Title
      const title = new PIXI.Text({
        text: 'A PERFECT WORLD',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 48,
          fontWeight: 'bold',
          fill: 0xe8dcc8,
          align: 'center',
        },
      });
      title.anchor.set(0.5);
      title.x = renderer.app.screen.width / 2;
      title.y = renderer.app.screen.height / 2 - 100;
      loadingContainer.addChild(title);

      // Subtitle
      const subtitle = new PIXI.Text({
        text: 'A hand-crafted journey through woven reality',
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 18,
          fill: 0x8a7a6a,
          align: 'center',
        },
      });
      subtitle.anchor.set(0.5);
      subtitle.x = renderer.app.screen.width / 2;
      subtitle.y = title.y + 60;
      loadingContainer.addChild(subtitle);

      // Progress bar background
      const barWidth = 400;
      const barHeight = 8;
      const barX = (renderer.app.screen.width - barWidth) / 2;
      const barY = renderer.app.screen.height / 2 + 50;

      const barBg = new PIXI.Graphics();
      barBg.roundRect(barX, barY, barWidth, barHeight, 4);
      barBg.fill(0x1a1a2e);
      loadingContainer.addChild(barBg);

      // Progress bar fill
      const barFill = new PIXI.Graphics();
      loadingContainer.addChild(barFill);

      // Progress text
      const progressText = new PIXI.Text({
        text: '0%',
        style: {
          fontFamily: 'monospace',
          fontSize: 14,
          fill: 0x8a7a6a,
        },
      });
      progressText.anchor.set(0.5);
      progressText.x = renderer.app.screen.width / 2;
      progressText.y = barY + 30;
      loadingContainer.addChild(progressText);

      // Step text
      const stepText = new PIXI.Text({
        text: currentStep,
        style: {
          fontFamily: 'Georgia, serif',
          fontSize: 14,
          fill: 0x6a5a4a,
        },
      });
      stepText.anchor.set(0.5);
      stepText.x = renderer.app.screen.width / 2;
      stepText.y = barY - 30;
      loadingContainer.addChild(stepText);

      // Version
      const versionText = new PIXI.Text({
        text: `v${import.meta.env.GAME_VERSION || '1.0.0'} | Seed: ${new URLSearchParams(window.location.search).get('seed') || 'random'}`,
        style: {
          fontFamily: 'monospace',
          fontSize: 11,
          fill: 0x4a3a2a,
        },
      });
      versionText.anchor.set(1, 0);
      versionText.x = renderer.app.screen.width - 20;
      versionText.y = 20;
      loadingContainer.addChild(versionText);

      // Start loading simulation
      await simulateLoading(renderer, loadingContainer, barFill, progressText, stepText, steps);
    },

    async enter() {
      // Transition to main menu
      emit('scene:push', { scene: SceneType.MAIN_MENU, transition: { type: 'fade', duration: 500, color: 0x0a0a12 } });
    },

    destroy() {
      const renderer = getRenderer();
      if (renderer) {
        renderer.clearLayer(RenderLayer.UI);
      }
    },
  };

  return scene;
}

async function simulateLoading(
  renderer: ReturnType<typeof getRenderer>,
  container: PIXI.Container,
  barFill: PIXI.Graphics,
  progressText: PIXI.Text,
  stepText: PIXI.Text,
  steps: Array<{ name: string; weight: number }>
): Promise<void> {
  return new Promise((resolve) => {
    let currentStepIndex = 0;
    const totalWeight = steps.reduce((sum, s) => sum + s.weight, 0);
    let accumulatedWeight = 0;

    function nextStep() {
      if (currentStepIndex >= steps.length) {
        // Done
        progressText.text = '100%';
        stepText.text = 'Ready!';
        fillBar(1);
        setTimeout(resolve, 500);
        return;
      }

      const step = steps[currentStepIndex];
      stepText.text = step.name + '...';

      const stepDuration = (step.weight / totalWeight) * 2000; // 2 seconds total
      const startTime = performance.now();
      const stepStartProgress = accumulatedWeight / totalWeight;
      const stepEndProgress = (accumulatedWeight + step.weight) / totalWeight;

      function animateStep() {
        const elapsed = performance.now() - startTime;
        const t = Math.min(1, elapsed / stepDuration);
        const eased = 1 - (1 - t) * (1 - t); // easeOutQuad

        const currentProgress = stepStartProgress + (stepEndProgress - stepStartProgress) * eased;
        fillBar(currentProgress);
        progressText.text = Math.round(currentProgress * 100) + '%';

        if (t < 1) {
          requestAnimationFrame(animateStep);
        } else {
          accumulatedWeight += step.weight;
          currentStepIndex++;
          nextStep();
        }
      }

      animateStep();
    }

    function fillBar(p: number) {
      if (!renderer) return;
      const barWidth = 400;
      const barHeight = 8;
      const barX = (renderer.app.screen.width - barWidth) / 2;
      const barY = renderer.app.screen.height / 2 + 50;

      barFill.clear();
      barFill.roundRect(barX, barY, Math.max(0, barWidth * p), barHeight, 4);

      // Simple color based on progress
      const hue = 140 + p * 60; // Green to yellow
      barFill.fill({ color: `hsl(${hue}, 70%, 50%)`, alpha: 1 });
    }

    nextStep();
  });
}