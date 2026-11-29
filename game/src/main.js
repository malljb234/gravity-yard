// Boot and the one loop: input every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there.
//
// ?seed=N fixes the world's random stream. ?shot=cover|motion|collapse|build
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const ui = { tool: 'drag', mouse: null, pendingAnchor: null, beamStart: null };

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  createInput(canvas, world, ui);
  let accumulator = 0;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (!world.paused) {
      // Slow motion runs the same fixed steps at a quarter of the rate.
      const stepSeconds = world.slowMo ? STEP * 4 : STEP;
      let n = 0;
      while (accumulator >= stepSeconds && n < 5) {
        stepWorld(world, STEP);
        accumulator -= stepSeconds;
        n += 1;
      }
      if (accumulator > MAX_FRAME) accumulator = 0;
    } else {
      accumulator = 0;
    }
    renderer.draw(world, ui);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !world.paused) {
      world.paused = true;
      announce('Paused.');
    }
  });

  announce('Gravity Yard. Pick a tool and build.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
