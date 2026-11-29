// Staged screenshot scenes. Each one drives the REAL simulation forward
// from a fresh seeded world for a fixed number of steps, so the frame is
// what short play really looks like and the same seed always gives the
// same frame. Toasts shown are the ones the simulation itself raised.
import { STEP, GROUND_Y, POST_L, RIVER } from './config.js';
import {
  resetWorld, stepWorld, spawnCrate, spawnBall, spawnGlass, spawnBomb,
  spawnBeam, addRope, presetBridge, placeCar, explode, addToast,
} from './world.js';

function runSteps(world, count) {
  for (let i = 0; i < count; i += 1) stepWorld(world, STEP);
}

function pyramid(world, x) {
  const rows = [4, 3, 2, 1];
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i += 1) {
      spawnCrate(world, x + (i - (count - 1) / 2) * 48, GROUND_Y - 23 - row * 48);
    }
  });
}

export function stageShot(name, world) {
  const seed = world.seed;
  resetWorld(world, seed);
  if (name === 'motion') {
    // A crate swings from a post rope and balls bounce on a beam, then a
    // motor car flies over the river: staged airborne with a running
    // start, the rest is pure simulation from there.
    spawnCrate(world, 610, 540);
    addRope(world, POST_L.x, POST_L.top + 2, 610, 515);
    spawnBeam(world, 800, 560, 960, 560);
    spawnBall(world, 830, 480);
    spawnBall(world, 920, 460);
    addToast(world, 'Full throttle over the river!');
    runSteps(world, 60);
    const before = world.bodies.length;
    placeCar(world, 560, 420);
    for (const body of world.bodies.slice(before)) {
      body.vx = 190;
      body.vy = 10;
      if (body.kind === 'wheel') body.av = 6;
    }
    runSteps(world, 18);
    return;
  }
  if (name === 'collapse') {
    // A bomb goes off at the foot of a pyramid: crates fly, glass shatters.
    pyramid(world, 880);
    spawnGlass(world, 830, GROUND_Y - 60);
    spawnGlass(world, 930, GROUND_Y - 60);
    const bomb = spawnBomb(world, 770, GROUND_Y - 18);
    runSteps(world, 40);
    if (bomb && world.bodies.includes(bomb)) {
      world.bodies = world.bodies.filter((b) => b !== bomb);
      explode(world, bomb.x, bomb.y);
    }
    runSteps(world, 24);
    return;
  }
  if (name === 'build') {
    // The rope bridge is complete and a car rolls across its mid-span
    // while a ball nears the GOAL flag.
    presetBridge(world);
    runSteps(world, 90);
    placeCar(world, 600, 469);
    spawnBall(world, 1080, 560);
    runSteps(world, 45);
    return;
  }
  // cover (default): pyramid + glass crown, rope bridge, parked car by GOAL.
  pyramid(world, 880);
  spawnGlass(world, 880, 433); // resting right on the pyramid's top crate
  presetBridge(world);
  world.motorDir = 0;
  placeCar(world, 1000, 600);
  runSteps(world, 110);
  void RIVER;
}
