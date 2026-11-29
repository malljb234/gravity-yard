// World state for Gravity Yard: terrain, spawning, presets, scoring events
// (bombs, breakable glass, rope bridges, the GOAL flag, river splashes) and
// the undo history. All simulation state lives here; rendering and input
// only read and call these helpers.
import { GROUND_Y, RIVER, RAMP, POST_L, POST_R, GOAL, VIEW_W } from './config.js';
import { createRandom, clamp } from './random.js';
import { makeBody, boxBody, circleBody, makeConstraint, stepPhysics, anchorWorld } from './physics.js';

const MAX_BODIES = 150;
const RIVERBED_Y = 700;

export function createWorld(seed) {
  const world = {
    bodies: [],
    constraints: [],
    particles: [],
    toasts: [],
    rng: createRandom(seed),
    seed,
    stepCount: 0,
    score: 0,
    tallest: 0,
    splashes: 0,
    glassBroken: 0,
    gravity: 900,
    wind: 0,
    paused: false,
    slowMo: false,
    motorDir: 1,
    shake: 0,
    bridgeDone: false,
    mouseJoint: null,
    undoStack: [],
    pendingShatter: new Set(),
    ground: null,
    postL: null,
    postR: null,
  };
  resetWorld(world, seed);
  return world;
}

export function resetWorld(world, seed) {
  world.bodies = [];
  world.constraints = [];
  world.particles = [];
  world.toasts = [];
  world.rng = createRandom(seed);
  world.seed = seed;
  world.stepCount = 0;
  world.score = 0;
  world.tallest = 0;
  world.splashes = 0;
  world.glassBroken = 0;
  world.gravity = 900;
  world.wind = 0;
  world.paused = false;
  world.slowMo = false;
  world.motorDir = 1;
  world.shake = 0;
  world.bridgeDone = false;
  world.mouseJoint = null;
  world.undoStack = [];
  world.pendingShatter = new Set();
  buildTerrain(world);
  addToast(world, 'Welcome to Gravity Yard! Build, drive, break things.');
}

function buildTerrain(world) {
  // Ground left + right, a riverbed under the gap, a launch ramp, two posts.
  const groundL = boxBody((-200 + RIVER.x0) / 2, GROUND_Y + 60, RIVER.x0 + 200, 120, {
    kind: 'terrain', isStatic: true, friction: 0.8, color: '#6b4a2f',
  });
  const groundR = boxBody((RIVER.x1 + 1480) / 2, GROUND_Y + 60, 1480 - RIVER.x1, 120, {
    kind: 'terrain', isStatic: true, friction: 0.8, color: '#6b4a2f',
  });
  const bed = boxBody((RIVER.x0 + RIVER.x1) / 2, RIVERBED_Y + 40, RIVER.x1 - RIVER.x0 + 40, 80, {
    kind: 'terrain', isStatic: true, friction: 0.7, color: '#4a3421',
  });
  const ramp = makeBody({
    kind: 'terrain', shape: 'poly', isStatic: true, friction: 0.9, color: '#7a5a34', label: 'ramp',
    x: (RAMP.x0 + RAMP.x1) / 2, y: GROUND_Y - 46,
    // Slope up from the left, then a small chamfer at the lip: the wheel
    // rolls over the bevel and off the edge instead of catching the corner.
    verts: [[-95, 46], [95, 46], [95, -28], [79, -46]],
  });
  const postL = boxBody(POST_L.x, (POST_L.top + GROUND_Y) / 2, 14, GROUND_Y - POST_L.top, {
    kind: 'post', isStatic: true, friction: 0.6, color: '#8a5424',
  });
  const postR = boxBody(POST_R.x, (POST_R.top + GROUND_Y) / 2, 14, GROUND_Y - POST_R.top, {
    kind: 'post', isStatic: true, friction: 0.6, color: '#8a5424',
  });
  world.ground = groundL;
  world.postL = postL;
  world.postR = postR;
  world.bodies.push(groundL, groundR, bed, ramp, postL, postR);
}

// ---- spawning ----

function addBody(world, body) {
  if (world.bodies.length >= MAX_BODIES) return null;
  world.bodies.push(body);
  return body;
}

export function spawnCrate(world, x, y) {
  return addBody(world, boxBody(x, y, 46, 46, { kind: 'crate', friction: 0.6, restitution: 0.08, color: '#b5773a' }));
}

export function spawnBall(world, x, y) {
  return addBody(world, circleBody(x, y, 22, { kind: 'ball', friction: 0.4, restitution: 0.55, color: '#e8635c' }));
}

export function spawnWheel(world, x, y) {
  return addBody(world, circleBody(x, y, 24, {
    kind: 'wheel', friction: 1.2, restitution: 0.2, color: '#2e3138', motor: true, targetAv: 6 * world.motorDir,
  }));
}

export function spawnWeight(world, x, y) {
  return addBody(world, circleBody(x, y, 26, {
    kind: 'weight', friction: 0.5, restitution: 0.1, density: 0.004, color: '#3c3f4a',
  }));
}

export function spawnGlass(world, x, y) {
  return addBody(world, boxBody(x, y, 70, 10, {
    kind: 'glass', friction: 0.3, restitution: 0.05, density: 0.0004, color: '#b2e0f5',
  }));
}

export function spawnBomb(world, x, y) {
  return addBody(world, circleBody(x, y, 18, {
    kind: 'bomb', friction: 0.5, restitution: 0.3, color: '#23232a', fuse: 90,
  }));
}

export function spawnBeam(world, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let len = Math.hypot(dx, dy);
  len = clamp(len, 40, 320);
  const angle = Math.atan2(dy, dx);
  const cx = x1 + (Math.cos(angle) * len) / 2;
  const cy = y1 + (Math.sin(angle) * len) / 2;
  return addBody(world, boxBody(cx, cy, len, 14, {
    kind: 'beam', angle, friction: 0.6, restitution: 0.08, color: '#a06a2e',
  }));
}

function localAnchor(body, x, y) {
  if (!body || body.invMass === 0 && body.kind === 'terrain') {
    // Static terrain: local coords are just world offsets from the centre.
  }
  const cos = Math.cos(-body.angle);
  const sin = Math.sin(-body.angle);
  const dx = x - body.x;
  const dy = y - body.y;
  return [dx * cos - dy * sin, dx * sin + dy * cos];
}

/** Nearest body to a point (static terrain counts), within `radius` px. */
export function pickBodyAt(world, x, y, radius = 34, exclude = null) {
  let best = null;
  let bestD = radius;
  for (const body of world.bodies) {
    if (body === exclude) continue;
    let d;
    if (body.shape === 'circle') d = Math.hypot(x - body.x, y - body.y) - body.r;
    else {
      // Distance to the polygon: 0 inside, edge distance outside.
      d = pointToPolyDistance(x, y, body);
    }
    if (d < bestD) {
      bestD = d;
      best = body;
    }
  }
  return best;
}

function pointToPolyDistance(x, y, body) {
  const cos = Math.cos(-body.angle);
  const sin = Math.sin(-body.angle);
  const lx = x - body.x;
  const ly = y - body.y;
  const px = lx * cos - ly * sin;
  const py = lx * sin + ly * cos;
  const verts = body.verts;
  let inside = true;
  let minEdge = Infinity;
  for (let i = 0; i < verts.length; i += 1) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const len2 = ex * ex + ey * ey;
    let t = len2 > 0 ? ((px - p[0]) * ex + (py - p[1]) * ey) / len2 : 0;
    t = clamp(t, 0, 1);
    const cx = p[0] + ex * t;
    const cy = p[1] + ey * t;
    minEdge = Math.min(minEdge, Math.hypot(px - cx, py - cy));
    if ((px - p[0]) * ey - (py - p[1]) * ex < 0) inside = false;
  }
  return inside ? 0 : minEdge;
}

function anchorFor(world, x, y, exclude = null) {
  const body = pickBodyAt(world, x, y, 40, exclude) || world.ground;
  const [lx, ly] = localAnchor(body, x, y);
  return { body, lx, ly };
}

export function addRope(world, x1, y1, x2, y2) {
  const a = anchorFor(world, x1, y1);
  const b = anchorFor(world, x2, y2, a.body);
  const rest = Math.hypot(x2 - x1, y2 - y1);
  const c = makeConstraint('rope', a.body, b.body, { ax: a.lx, ay: a.ly, bx: b.lx, by: b.ly, rest });
  world.constraints.push(c);
  return c;
}

export function addSpring(world, x1, y1, x2, y2) {
  const a = anchorFor(world, x1, y1);
  const b = anchorFor(world, x2, y2, a.body);
  const rest = Math.hypot(x2 - x1, y2 - y1) * 0.9;
  const c = makeConstraint('spring', a.body, b.body, { ax: a.lx, ay: a.ly, bx: b.lx, by: b.ly, rest, stiffness: 50, damping: 3 });
  world.constraints.push(c);
  return c;
}

export function addHinge(world, x1, y1, x2, y2) {
  const a = anchorFor(world, x1, y1);
  const b = anchorFor(world, x2, y2, a.body);
  const c = makeConstraint('pin', a.body, b.body, { ax: a.lx, ay: a.ly, bx: b.lx, by: b.ly });
  world.constraints.push(c);
  return c;
}

export function eraseAt(world, x, y) {
  const body = pickBodyAt(world, x, y, 30);
  if (!body || body.isStatic) return false;
  world.bodies = world.bodies.filter((b) => b !== body);
  world.constraints = world.constraints.filter((c) => c.a !== body && c.b !== body);
  burst(world, x, y, 8, '#d8c9b8', 130);
  return true;
}

// ---- presets ----

export function presetTower(world, x = 900) {
  pushUndo(world);
  const rows = [4, 3, 2, 1];
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i += 1) {
      const px = x + (i - (count - 1) / 2) * 48;
      const py = GROUND_Y - 23 - row * 48;
      spawnCrate(world, px, py);
    }
  });
  spawnGlass(world, x, GROUND_Y - 23 - 4 * 48 - 8);
  addToast(world, 'Tower built. Knock it down!');
}

export function presetBridge(world) {
  pushUndo(world);
  const y = 500;
  // Deck spans just inside the posts (556..724): nothing overlaps at spawn.
  const xs = [556, 604, 676, 724];
  const beams = [];
  for (let i = 0; i < xs.length - 1; i += 1) {
    beams.push(spawnBeam(world, xs[i], y, xs[i + 1], y));
  }
  // Rope the beam joints together so the deck is one linked structure,
  // and hang every deck node from the nearest post top so it stays flat.
  const joints = [604, 676];
  joints.forEach((jx, i) => {
    const left = beams[i];
    const right = beams[i + 1];
    if (!left || !right) return;
    const [ax, ay] = localAnchor(left, jx, y);
    const [bx, by] = localAnchor(right, jx, y);
    world.constraints.push(makeConstraint('pin', left, right, { ax, ay, bx, by }));
  });
  addRope(world, POST_L.x, POST_L.top + 2, xs[0], y);
  addRope(world, POST_L.x, POST_L.top + 2, joints[0], y);
  addRope(world, POST_R.x, POST_R.top + 2, joints[1], y);
  addRope(world, POST_R.x, POST_R.top + 2, xs[xs.length - 1], y);
  addToast(world, 'Rope bridge ready. Drive a car across!');
}

/** A motor car: chassis + two pinned motor wheels, wheel centres at (x, y). */
export function placeCar(world, x, y) {
  // Chassis rides 11 px clear of the wheel tops so the shapes never overlap.
  const chassis = boxBody(x + 40, y - 48, 110, 26, { kind: 'chassis', friction: 0.5, restitution: 0.1, color: '#d84a3a' });
  addBody(world, chassis);
  const w1 = spawnWheel(world, x + 8, y);
  const w2 = spawnWheel(world, x + 72, y);
  if (w1 && w2) {
    const [ax1, ay1] = localAnchor(chassis, x + 8, y);
    const [ax2, ay2] = localAnchor(chassis, x + 72, y);
    world.constraints.push(makeConstraint('pin', chassis, w1, { ax: ax1, ay: ay1, bx: 0, by: 0 }));
    world.constraints.push(makeConstraint('pin', chassis, w2, { ax: ax2, ay: ay2, bx: 0, by: 0 }));
  }
  return chassis;
}

export function presetCar(world, x = 240) {
  pushUndo(world);
  placeCar(world, x, 600);
  addToast(world, 'Car ready! Press F to flip its motors.');
}

export function clearAll(world) {
  pushUndo(world);
  const statics = world.bodies.filter((b) => b.isStatic);
  world.bodies = statics;
  world.constraints = [];
  world.particles = [];
  world.score = 0;
  world.tallest = 0;
  world.splashes = 0;
  world.glassBroken = 0;
  world.bridgeDone = false;
  addToast(world, 'Cleared. Fresh yard!');
}

// ---- undo ----

function snapshot(world) {
  return {
    bodies: world.bodies.filter((b) => !b.isStatic).map((b) => ({
      id: b.id, kind: b.kind, shape: b.shape, x: b.x, y: b.y, angle: b.angle,
      vx: b.vx, vy: b.vy, av: b.av, r: b.r, verts: b.verts,
      restitution: b.restitution, friction: b.friction, color: b.color,
      motor: b.motor, targetAv: b.targetAv, damage: b.damage, fuse: b.fuse,
      density: b.shape === 'circle' ? b.mass / (Math.PI * b.r * b.r) : 0.001,
    })),
    constraints: world.constraints.map((c) => ({
      type: c.type, a: c.a.id, b: c.b.id, ax: c.ax, ay: c.ay, bx: c.bx, by: c.by,
      rest: c.rest, stiffness: c.stiffness, damping: c.damping,
    })),
    score: world.score, tallest: world.tallest, splashes: world.splashes, glassBroken: world.glassBroken,
  };
}

export function pushUndo(world) {
  world.undoStack.push(snapshot(world));
  if (world.undoStack.length > 40) world.undoStack.shift();
}

export function undo(world) {
  const snap = world.undoStack.pop();
  if (!snap) return false;
  const statics = world.bodies.filter((b) => b.isStatic);
  const byId = new Map();
  for (const s of snap.bodies) {
    const body = s.shape === 'circle'
      ? circleBody(s.x, s.y, s.r, { kind: s.kind, restitution: s.restitution, friction: s.friction, color: s.color, motor: s.motor, targetAv: s.targetAv, density: s.density })
      : makeBody({ kind: s.kind, shape: 'poly', x: s.x, y: s.y, angle: s.angle, verts: s.verts, restitution: s.restitution, friction: s.friction, color: s.color, density: s.density });
    body.id = s.id;
    body.vx = s.vx; body.vy = s.vy; body.av = s.av; body.angle = s.angle;
    body.damage = s.damage; body.fuse = s.fuse;
    byId.set(s.id, body);
  }
  world.bodies = [...statics, ...byId.values()];
  world.constraints = snap.constraints
    .map((c) => {
      const a = byId.get(c.a) || statics.find((b) => b.id === c.a);
      const b = byId.get(c.b) || statics.find((b) => b.id === c.b);
      if (!a || !b) return null;
      return makeConstraint(c.type, a, b, { ax: c.ax, ay: c.ay, bx: c.bx, by: c.by, rest: c.rest, stiffness: c.stiffness, damping: c.damping });
    })
    .filter(Boolean);
  world.score = snap.score;
  world.tallest = snap.tallest;
  world.splashes = snap.splashes;
  world.glassBroken = snap.glassBroken;
  world.particles = [];
  addToast(world, 'Undone.');
  return true;
}

// ---- effects ----

export function addToast(world, text) {
  world.toasts.push({ text, born: world.stepCount, ttl: 170 });
  if (world.toasts.length > 3) world.toasts.shift();
}

export function burst(world, x, y, count, color, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = world.rng() * Math.PI * 2;
    const sp = speed * (0.3 + world.rng() * 0.9);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 60,
      life: 0,
      maxLife: 30 + Math.floor(world.rng() * 30),
      size: 2 + world.rng() * 4,
      color,
    });
  }
}

function shatterGlass(world, glass) {
  world.bodies = world.bodies.filter((b) => b !== glass);
  world.constraints = world.constraints.filter((c) => c.a !== glass && c.b !== glass);
  for (let i = 0; i < 3; i += 1) {
    const shard = boxBody(glass.x + (world.rng() - 0.5) * 30, glass.y + (world.rng() - 0.5) * 8, 24, 6, {
      kind: 'shard', angle: world.rng() * Math.PI, friction: 0.6, restitution: 0.05,
      density: 0.0004, color: '#cfeefc',
      vx: glass.vx + (world.rng() - 0.5) * 260,
      vy: glass.vy - 60 - world.rng() * 140,
      av: (world.rng() - 0.5) * 10,
    });
    addBody(world, shard);
  }
  world.glassBroken += 1;
  world.score += 25;
  burst(world, glass.x, glass.y, 10, '#dff3ff', 150);
}

export function explode(world, x, y) {
  const RADIUS = 250;
  for (const body of [...world.bodies]) {
    if (body.isStatic) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) continue;
    const falloff = 1 - d / RADIUS;
    const kick = 120 + 420 * falloff;
    const nx = d > 1e-6 ? dx / d : 0;
    const ny = d > 1e-6 ? dy / d : -1;
    body.vx += nx * kick;
    body.vy += ny * kick - 60 * falloff;
    body.av += (world.rng() - 0.5) * 8;
    if (body.kind === 'glass') world.pendingShatter.add(body);
  }
  burst(world, x, y, 30, '#ffb347', 320);
  burst(world, x, y, 16, '#5a5a66', 200);
  world.score += 100;
  world.shake = 12;
  addToast(world, 'Boom! +100');
}

function bridgeConnected(world) {
  // Graph over constraints: is there a path from the left post to the
  // right post that crosses the river gap?
  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a.id)) adj.set(a.id, []);
    if (!adj.has(b.id)) adj.set(b.id, []);
    adj.get(a.id).push(b);
    adj.get(b.id).push(a);
  };
  for (const c of world.constraints) {
    if (c.broken) continue;
    link(c.a, c.b);
  }
  const seen = new Set([world.postL.id]);
  const stack = [world.postL];
  let crosses = false;
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === world.postR) {
      // Path found; check a body on it spans the gap.
      crosses = true;
      break;
    }
    for (const nb of adj.get(cur.id) || []) {
      if (seen.has(nb.id)) continue;
      seen.add(nb.id);
      stack.push(nb);
    }
  }
  if (!crosses) return false;
  // At least one linked body must sit over the river gap.
  for (const id of seen) {
    const body = world.bodies.find((b) => b.id === id);
    if (body && body.x > RIVER.x0 - 30 && body.x < RIVER.x1 + 30 && body.y < GROUND_Y) return true;
  }
  return false;
}

// ---- main step ----

export function stepWorld(world, dt) {
  const hooks = {
    gravity: world.gravity,
    gravityX: 0,
    wind: world.wind,
    applyForces(sdt) {
      // Springs pull their two anchors together / apart toward rest length.
      for (const c of world.constraints) {
        if (c.type !== 'spring' || c.broken) continue;
        const [pax, pay] = anchorWorld(c.a, c.ax, c.ay);
        const [pbx, pby] = anchorWorld(c.b, c.bx, c.by);
        let dx = pbx - pax;
        let dy = pby - pay;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-6) continue;
        dx /= dist;
        dy /= dist;
        const stretch = dist - c.rest;
        const [vax, vay] = [c.a.vx, c.a.vy];
        const [vbx, vby] = [c.b.vx, c.b.vy];
        const relV = (vbx - vax) * dx + (vby - vay) * dy;
        const f = c.stiffness * stretch + c.damping * relV;
        c.a.fx += f * dx;
        c.a.fy += f * dy;
        c.b.fx -= f * dx;
        c.b.fy -= f * dy;
      }
      // Motors drive wheels toward their target spin with a real torque.
      // The reaction torque on the chassis is deliberately omitted: with
      // it, the drive wheelies the car and unloads the drive wheels on
      // slopes. The pins still transmit the drive forces.
      for (const body of world.bodies) {
        if (!body.motor || body.invMass === 0) continue;
        body.targetAv = 6 * world.motorDir;
        const torque = clamp(20000 * (body.targetAv - body.av), -60000, 60000);
        body.torque += torque;
      }
      // The player's drag: a stiff spring from the grabbed point to the cursor.
      const mj = world.mouseJoint;
      if (mj && mj.body && mj.body.invMass !== 0) {
        const [px, py] = anchorWorld(mj.body, mj.lx, mj.ly);
        const dx = mj.tx - px;
        const dy = mj.ty - py;
        const dist = Math.hypot(dx, dy);
        const k = 26;
        const damp = 2.2;
        let fx = dx * k - mj.body.vx * damp;
        let fy = dy * k - mj.body.vy * damp;
        const mag = Math.hypot(fx, fy);
        if (mag > 6000) {
          fx = (fx / mag) * 6000;
          fy = (fy / mag) * 6000;
        }
        mj.body.fx += fx;
        mj.body.fy += fy;
        mj.body.torque += (px - mj.body.x) * fy - (py - mj.body.y) * fx;
        void dist;
      }
    },
    afterIntegrate() {
      // River: drag + splash on entry.
      for (const body of world.bodies) {
        if (body.isStatic) continue;
        const inWater = body.x > RIVER.x0 && body.x < RIVER.x1 && body.y > RIVER.top && body.y < RIVERBED_Y;
        if (inWater) {
          body.vx *= 0.93;
          body.vy *= 0.93;
          body.av *= 0.9;
          if (!body.splashed && body.vy > 40) {
            body.splashed = true;
            world.splashes += 1;
            world.score += 10;
            burst(world, body.x, RIVER.top, 12, '#7db8e0', 170);
          }
        } else if (body.y < RIVER.top - 12) {
          body.splashed = false;
        }
      }
    },
    onContact(contact) {
      // Glass takes damage from hard hits and shatters past the limit.
      const hard = Math.abs(contact.vn0 || 0);
      for (const body of [contact.a, contact.b]) {
        if (body.kind !== 'glass') continue;
        if (hard > 240) world.pendingShatter.add(body);
        else if (hard > 110) body.damage = Math.min(1, body.damage + 0.3);
      }
    },
  };

  stepPhysics(world.bodies, world.constraints, dt, hooks);
  world.stepCount += 1;

  // Bombs tick and blow; shattering happens after the solve, never inside it.
  for (const body of [...world.bodies]) {
    if (body.kind === 'bomb' && body.fuse !== null) {
      body.fuse -= 1;
      if (body.fuse <= 0) {
        world.bodies = world.bodies.filter((b) => b !== body);
        world.constraints = world.constraints.filter((c) => c.a !== body && c.b !== body);
        explode(world, body.x, body.y);
      }
    }
  }
  if (world.pendingShatter.size > 0) {
    for (const glass of world.pendingShatter) {
      if (world.bodies.includes(glass)) shatterGlass(world, glass);
    }
    world.pendingShatter.clear();
  }

  // GOAL flag: a loose part reaching it scores once per body.
  for (const body of world.bodies) {
    if (body.isStatic || body.scored) continue;
    if (body.x > GOAL.x && body.x < GOAL.x + GOAL.w && body.y < GROUND_Y && (body.kind === 'ball' || body.kind === 'crate' || body.kind === 'weight' || body.kind === 'glass')) {
      body.scored = true;
      world.score += 200;
      burst(world, body.x, body.y - 20, 18, '#ffd98a', 200);
      addToast(world, 'GOAL! +200');
    }
  }

  // Tallest structure: highest dynamic point above the ground.
  for (const body of world.bodies) {
    if (body.isStatic) continue;
    let top = body.y;
    if (body.shape === 'circle') top = body.y - body.r;
    else if (body.worldVerts) top = Math.min(...body.worldVerts.map((v) => v[1]));
    world.tallest = Math.max(world.tallest, GROUND_Y - top);
  }

  // Rope bridge spanning the river scores once, and re-arms if it breaks.
  const connected = bridgeConnected(world);
  if (connected && !world.bridgeDone) {
    world.bridgeDone = true;
    world.score += 150;
    addToast(world, 'Bridge complete! +150');
  } else if (!connected) {
    world.bridgeDone = false;
  }

  // Particles + toasts age; bodies that fall out of the world are removed.
  for (const p of world.particles) {
    p.life += 1;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 500 * dt;
  }
  world.particles = world.particles.filter((p) => p.life < p.maxLife);
  world.toasts = world.toasts.filter((t) => world.stepCount - t.born < t.ttl);
  if (world.shake > 0) world.shake -= 1;
  world.bodies = world.bodies.filter((b) => b.isStatic || b.y < 1100);
  world.constraints = world.constraints.filter((c) => world.bodies.includes(c.a) && world.bodies.includes(c.b));
  void VIEW_W;
}
