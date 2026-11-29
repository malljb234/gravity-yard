// Gravity Yard's own 2D rigid-body engine, written from scratch: circles and
// convex polygons, SAT + face clipping manifolds, sequential impulses with
// Coulomb friction and restitution, and rope / spring / pin / motor
// constraints. Fixed substeps keep stacks stable when things get chaotic.
import { clamp } from './random.js';

let nextBodyId = 1;
let nextConstraintId = 1;

function polyAreaInertia(verts, mass) {
  let area2 = 0;
  let inertiaSum = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = a[0] * b[1] - b[0] * a[1];
    area2 += cross;
    inertiaSum += cross * (a[0] * a[0] + a[0] * b[0] + b[0] * b[0] + a[1] * a[1] + a[1] * b[1] + b[1] * b[1]);
  }
  const area = area2 / 2;
  const inertia = (mass / (6 * area)) * (inertiaSum / 2);
  return Math.abs(inertia);
}

function rotate(x, y, cos, sin) {
  return [x * cos - y * sin, x * sin + y * cos];
}

/** A dynamic or static rigid body. `verts` are local coords, CCW, for polygons. */
export function makeBody(opts) {
  const body = {
    id: nextBodyId,
    kind: opts.kind || 'crate',
    shape: opts.shape,
    x: opts.x,
    y: opts.y,
    angle: opts.angle || 0,
    vx: opts.vx || 0,
    vy: opts.vy || 0,
    av: opts.av || 0,
    restitution: opts.restitution ?? 0.15,
    friction: opts.friction ?? 0.55,
    color: opts.color || '#b5773a',
    label: opts.label || '',
    isStatic: !!opts.isStatic,
    motor: !!opts.motor,
    motorDir: 1,
    targetAv: opts.targetAv || 0,
    damage: 0,
    fuse: opts.fuse ?? null,
    scored: false,
    splashed: false,
    r: 0,
    verts: null,
    worldVerts: null,
    invMass: 0,
    invI: 0,
    mass: 0,
    fx: 0,
    fy: 0,
    torque: 0,
  };
  nextBodyId += 1;
  const density = opts.density ?? 0.001;
  if (body.shape === 'circle') {
    body.r = opts.r;
    body.mass = Math.PI * body.r * body.r * density;
    body.invI = body.isStatic ? 0 : 1 / (0.5 * body.mass * body.r * body.r);
  } else {
    body.verts = opts.verts;
    let area2 = 0;
    for (let i = 0; i < body.verts.length; i += 1) {
      const a = body.verts[i];
      const b = body.verts[(i + 1) % body.verts.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    body.mass = Math.abs(area2 / 2) * density;
    body.invI = body.isStatic ? 0 : 1 / polyAreaInertia(body.verts, body.mass);
  }
  body.invMass = body.isStatic ? 0 : 1 / body.mass;
  body.worldVerts = body.verts ? body.verts.map(() => [0, 0]) : null;
  updateWorldVerts(body);
  return body;
}

export function boxBody(x, y, w, h, opts = {}) {
  return makeBody({
    ...opts,
    shape: 'poly',
    x,
    y,
    verts: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
  });
}

export function circleBody(x, y, r, opts = {}) {
  return makeBody({ ...opts, shape: 'circle', x, y, r });
}

function updateWorldVerts(body) {
  if (!body.verts) return;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  for (let i = 0; i < body.verts.length; i += 1) {
    const [rx, ry] = rotate(body.verts[i][0], body.verts[i][1], cos, sin);
    body.worldVerts[i][0] = body.x + rx;
    body.worldVerts[i][1] = body.y + ry;
  }
}

function applyImpulse(body, jx, jy, px, py) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invI * (rx * jy - ry * jx);
}

function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return [body.vx - body.av * ry, body.vy + body.av * rx];
}

// ---- collision detection ----

function projectPoly(verts, ax, ay) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of verts) {
    const d = x * ax + y * ay;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return [lo, hi];
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const pen = a.r + b.r - dist;
  if (pen <= 0) return [];
  const nx = dist > 1e-6 ? dx / dist : 1;
  const ny = dist > 1e-6 ? dy / dist : 0;
  return [{ a, b, px: a.x + nx * a.r, py: a.y + ny * a.r, nx, ny, pen }];
}

function collideCirclePoly(circle, poly) {
  // Closest point on the polygon to the circle centre, in world space.
  const cos = Math.cos(-poly.angle);
  const sin = Math.sin(-poly.angle);
  const lx = circle.x - poly.x;
  const ly = circle.y - poly.y;
  const local = rotate(lx, ly, cos, sin);
  let best = null;
  let bestDist2 = Infinity;
  let inside = true;
  const verts = poly.verts;
  for (let i = 0; i < verts.length; i += 1) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const len2 = ex * ex + ey * ey;
    let t = len2 > 0 ? ((local[0] - p[0]) * ex + (local[1] - p[1]) * ey) / len2 : 0;
    t = clamp(t, 0, 1);
    const cx = p[0] + ex * t;
    const cy = p[1] + ey * t;
    const dx = local[0] - cx;
    const dy = local[1] - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      best = [cx, cy];
    }
    // Inside test: centre must be left of every CCW edge.
    if ((local[0] - p[0]) * ey - (local[1] - p[1]) * ex < 0) inside = false;
  }
  if (inside) {
    // Push out along the least-penetration face normal.
    let minPen = Infinity;
    let axis = null;
    for (let i = 0; i < verts.length; i += 1) {
      const p = verts[i];
      const q = verts[(i + 1) % verts.length];
      const ex = q[0] - p[0];
      const ey = q[1] - p[1];
      const len = Math.hypot(ex, ey) || 1;
      const nx = ey / len;
      const ny = -ex / len;
      const d = (local[0] - p[0]) * nx + (local[1] - p[1]) * ny;
      if (d < minPen) {
        minPen = d;
        axis = [nx, ny];
      }
    }
    const [wx, wy] = rotate(axis[0], axis[1], Math.cos(poly.angle), Math.sin(poly.angle));
    return [{ a: poly, b: circle, px: circle.x, py: circle.y, nx: wx, ny: wy, pen: circle.r + minPen }];
  }
  const dist = Math.sqrt(bestDist2);
  if (dist >= circle.r) return [];
  const [bx, by] = rotate(best[0], best[1], Math.cos(poly.angle), Math.sin(poly.angle));
  const wx = poly.x + bx;
  const wy = poly.y + by;
  let nx = circle.x - wx;
  let ny = circle.y - wy;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  return [{ a: poly, b: circle, px: wx, py: wy, nx, ny, pen: circle.r - dist }];
}

function collidePolyPoly(a, b) {
  // SAT: least-penetration axis over both polygons' edge normals.
  let minOverlap = Infinity;
  let refBody = a;
  let refIndex = 0;
  let flip = false;
  const axesOf = (poly, other) => {
    const verts = poly.worldVerts;
    for (let i = 0; i < verts.length; i += 1) {
      const p = verts[i];
      const q = verts[(i + 1) % verts.length];
      const ex = q[0] - p[0];
      const ey = q[1] - p[1];
      const len = Math.hypot(ex, ey) || 1;
      const nx = ey / len;
      const ny = -ex / len;
      const [loA, hiA] = projectPoly(poly.worldVerts, nx, ny);
      const [loB, hiB] = projectPoly(other.worldVerts, nx, ny);
      const overlap = Math.min(hiA, hiB) - Math.max(loA, loB);
      if (overlap <= 0) return false;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        refBody = poly;
        refIndex = i;
        // Normal must point from ref body toward the other body.
        const cx = other.x - poly.x;
        const cy = other.y - poly.y;
        flip = cx * nx + cy * ny < 0;
        refBody._axis = flip ? [-nx, -ny] : [nx, ny];
      }
    }
    return true;
  };
  if (!axesOf(a, b)) return [];
  if (!axesOf(b, a)) return [];
  const ref = refBody;
  const inc = ref === a ? b : a;
  const [rnx, rny] = ref._axis;
  // Reference face: the ref edge most anti-parallel to the axis.
  let refFace = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < ref.worldVerts.length; i += 1) {
    const p = ref.worldVerts[i];
    const q = ref.worldVerts[(i + 1) % ref.worldVerts.length];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const len = Math.hypot(ex, ey) || 1;
    const dot = (ey / len) * rnx + (-ex / len) * rny;
    if (dot > bestDot) {
      bestDot = dot;
      refFace = i;
    }
  }
  const v1 = ref.worldVerts[refFace];
  const v2 = ref.worldVerts[(refFace + 1) % ref.worldVerts.length];
  // Incident face: the incident edge most parallel to the axis.
  let incFace = 0;
  let worstDot = Infinity;
  for (let i = 0; i < inc.worldVerts.length; i += 1) {
    const p = inc.worldVerts[i];
    const q = inc.worldVerts[(i + 1) % inc.worldVerts.length];
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const len = Math.hypot(ex, ey) || 1;
    const dot = (ey / len) * rnx + (-ex / len) * rny;
    if (dot < worstDot) {
      worstDot = dot;
      incFace = i;
    }
  }
  let segment = [inc.worldVerts[incFace], inc.worldVerts[(incFace + 1) % inc.worldVerts.length]];
  // Clip the incident segment against the reference face's side planes.
  const tx = v2[0] - v1[0];
  const ty = v2[1] - v1[1];
  const tLen = Math.hypot(tx, ty) || 1;
  const tangent = [tx / tLen, ty / tLen];
  const clip = (pts, nx, ny, offset) => {
    const out = [];
    for (let i = 0; i < pts.length; i += 1) {
      const cur = pts[i];
      const prev = pts[(i + pts.length - 1) % pts.length];
      const dCur = (cur[0] - v1[0]) * nx + (cur[1] - v1[1]) * ny - offset;
      const dPrev = (prev[0] - v1[0]) * nx + (prev[1] - v1[1]) * ny - offset;
      if (dCur <= 0) {
        if (dPrev > 0) {
          const t = dPrev / (dPrev - dCur);
          out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
        }
        out.push(cur);
      } else if (dPrev <= 0) {
        const t = dPrev / (dPrev - dCur);
        out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
      }
    }
    return out;
  };
  segment = clip(segment, -tangent[0], -tangent[1], 0);
  if (segment.length === 0) return [];
  segment = clip(segment, tangent[0], tangent[1], tLen);
  if (segment.length === 0) return [];
  const contacts = [];
  for (const [px, py] of segment) {
    const sep = (px - v1[0]) * rnx + (py - v1[1]) * rny;
    if (sep > 0.5) continue;
    contacts.push({ a: ref, b: inc, px, py, nx: rnx, ny: rny, pen: -sep });
  }
  // Normal must point from a to b for the solver.
  if (ref !== a) {
    for (const c of contacts) {
      const tmp = c.a;
      c.a = c.b;
      c.b = tmp;
      c.nx = -c.nx;
      c.ny = -c.ny;
    }
  }
  return contacts;
}

function detectContacts(bodies) {
  const contacts = [];
  for (const body of bodies) updateWorldVerts(body);
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i];
      const b = bodies[j];
      if (a.invMass === 0 && b.invMass === 0) continue;
      // AABB reject.
      const aMinX = a.shape === 'circle' ? a.x - a.r : Math.min(...a.worldVerts.map((v) => v[0]));
      const aMaxX = a.shape === 'circle' ? a.x + a.r : Math.max(...a.worldVerts.map((v) => v[0]));
      const aMinY = a.shape === 'circle' ? a.y - a.r : Math.min(...a.worldVerts.map((v) => v[1]));
      const aMaxY = a.shape === 'circle' ? a.y + a.r : Math.max(...a.worldVerts.map((v) => v[1]));
      const bMinX = b.shape === 'circle' ? b.x - b.r : Math.min(...b.worldVerts.map((v) => v[0]));
      const bMaxX = b.shape === 'circle' ? b.x + b.r : Math.max(...b.worldVerts.map((v) => v[0]));
      const bMinY = b.shape === 'circle' ? b.y - b.r : Math.min(...b.worldVerts.map((v) => v[1]));
      const bMaxY = b.shape === 'circle' ? b.y + b.r : Math.max(...b.worldVerts.map((v) => v[1]));
      if (aMaxX < bMinX || bMaxX < aMinX || aMaxY < bMinY || bMaxY < aMinY) continue;
      let found = [];
      if (a.shape === 'circle' && b.shape === 'circle') found = collideCircleCircle(a, b);
      else if (a.shape === 'circle') found = collideCirclePoly(a, b);
      else if (b.shape === 'circle') {
        found = collideCirclePoly(b, a);
        for (const c of found) {
          const tmp = c.a;
          c.a = c.b;
          c.b = tmp;
          c.nx = -c.nx;
          c.ny = -c.ny;
        }
      } else found = collidePolyPoly(a, b);
      contacts.push(...found);
    }
  }
  return contacts;
}

// ---- constraints ----

export function makeConstraint(type, a, b, opts = {}) {
  return {
    id: nextConstraintId,
    type,
    a,
    b,
    ax: opts.ax || 0,
    ay: opts.ay || 0,
    bx: opts.bx || 0,
    by: opts.by || 0,
    rest: opts.rest || 0,
    stiffness: opts.stiffness || 60,
    damping: opts.damping || 4,
    broken: false,
  };
}

function anchorWorld(body, lx, ly) {
  if (!body) return [lx, ly];
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const [rx, ry] = rotate(lx, ly, cos, sin);
  return [body.x + rx, body.y + ry];
}

function solvePin(c, dt) {
  const { a, b } = c;
  const [pax, pay] = anchorWorld(a, c.ax, c.ay);
  const [pbx, pby] = anchorWorld(b, c.bx, c.by);
  const cx = pbx - pax;
  const cy = pby - pay;
  if (Math.abs(cx) < 1e-9 && Math.abs(cy) < 1e-9) return;
  const beta = 0.2;
  const biasX = (beta / dt) * cx;
  const biasY = (beta / dt) * cy;
  const [vax, vay] = pointVelocity(a, pax, pay);
  const [vbx, vby] = pointVelocity(b, pbx, pby);
  const rvx = vbx - vax + biasX;
  const rvy = vby - vay + biasY;
  const rax = pax - a.x;
  const ray = pay - a.y;
  const rbx = pbx - b.x;
  const rby = pby - b.y;
  const k11 = a.invMass + b.invMass + a.invI * ray * ray + b.invI * rby * rby;
  const k12 = -a.invI * rax * ray - b.invI * rbx * rby;
  const k22 = a.invMass + b.invMass + a.invI * rax * rax + b.invI * rbx * rbx;
  const det = k11 * k22 - k12 * k12;
  if (Math.abs(det) < 1e-9) return;
  const jx = (-rvx * k22 + rvy * k12) / det;
  const jy = (rvx * k12 - rvy * k11) / det;
  applyImpulse(a, -jx, -jy, pax, pay);
  applyImpulse(b, jx, jy, pbx, pby);
}

function solveRope(c, dt) {
  const { a, b } = c;
  const [pax, pay] = anchorWorld(a, c.ax, c.ay);
  const [pbx, pby] = anchorWorld(b, c.bx, c.by);
  let dx = pbx - pax;
  let dy = pby - pay;
  const dist = Math.hypot(dx, dy);
  if (dist <= c.rest || dist < 1e-6) return;
  dx /= dist;
  dy /= dist;
  const [vax, vay] = pointVelocity(a, pax, pay);
  const [vbx, vby] = pointVelocity(b, pbx, pby);
  const rv = (vbx - vax) * dx + (vby - vay) * dy;
  const bias = (0.15 / dt) * (dist - c.rest);
  const rax = pax - a.x;
  const ray = pay - a.y;
  const rbx = pbx - b.x;
  const rby = pby - b.y;
  const crossA = rax * dy - ray * dx;
  const crossB = rbx * dy - rby * dx;
  const mass = a.invMass + b.invMass + a.invI * crossA * crossA + b.invI * crossB * crossB;
  if (mass < 1e-9) return;
  let lambda = -(rv + bias) / mass;
  // A rope only pulls: a positive lambda would push the ends apart.
  if (lambda > 0) lambda = 0;
  applyImpulse(a, -lambda * dx, -lambda * dy, pax, pay);
  applyImpulse(b, lambda * dx, lambda * dy, pbx, pby);
}

// ---- one physics step ----

/**
 * Advance bodies + constraints by dt seconds. `hooks` carries world-level
 * forces and events: gravity, wind, springs, motors, mouse drag, and a
 * callback that sees every contact (for break/impact effects).
 */
export function stepPhysics(bodies, constraints, dt, hooks) {
  const substeps = 2;
  const sdt = dt / substeps;
  const iterations = 10;
  for (let s = 0; s < substeps; s += 1) {
    for (const body of bodies) {
      body.fx = 0;
      body.fy = 0;
      body.torque = 0;
    }
    hooks.applyForces(sdt);
    for (const body of bodies) {
      if (body.invMass === 0) continue;
      body.vx += (body.fx * body.invMass + hooks.gravityX) * sdt;
      body.vy += (body.fy * body.invMass + hooks.gravity) * sdt;
      body.vx += hooks.wind * sdt;
      body.av += body.torque * body.invI * sdt;
      // Gentle damping: keeps tall stacks from jittering forever.
      body.vx *= 0.9995;
      body.vy *= 0.9995;
      body.av *= 0.999;
      body.x += body.vx * sdt;
      body.y += body.vy * sdt;
      body.angle += body.av * sdt;
    }
    hooks.afterIntegrate(sdt);
    const contacts = detectContacts(bodies);
    for (const contact of contacts) {
      const { a, b } = contact;
      const [vax, vay] = pointVelocity(a, contact.px, contact.py);
      const [vbx, vby] = pointVelocity(b, contact.px, contact.py);
      contact.vn0 = (vbx - vax) * contact.nx + (vby - vay) * contact.ny;
      contact.jn = 0;
      contact.jt = 0;
      contact.mu = Math.sqrt(a.friction * b.friction);
      contact.restitution = Math.max(a.restitution, b.restitution);
      hooks.onContact(contact);
    }
    const live = constraints.filter((c) => !c.broken);
    for (let iter = 0; iter < iterations; iter += 1) {
      for (const contact of contacts) {
        const { a, b } = contact;
        const rax = contact.px - a.x;
        const ray = contact.py - a.y;
        const rbx = contact.px - b.x;
        const rby = contact.py - b.y;
        const [vax, vay] = pointVelocity(a, contact.px, contact.py);
        const [vbx, vby] = pointVelocity(b, contact.px, contact.py);
        const rvx = vbx - vax;
        const rvy = vby - vay;
        const vn = rvx * contact.nx + rvy * contact.ny;
        const crossA = rax * contact.ny - ray * contact.nx;
        const crossB = rbx * contact.ny - rby * contact.nx;
        const massN = a.invMass + b.invMass + a.invI * crossA * crossA + b.invI * crossB * crossB;
        if (massN < 1e-9) continue;
        const bias = (0.2 / sdt) * Math.max(0, contact.pen - 0.5);
        let restBias = 0;
        if (contact.vn0 < -60) restBias = -contact.restitution * contact.vn0;
        let lambda = (-vn + bias + restBias) / massN;
        const oldJn = contact.jn;
        contact.jn = Math.max(0, oldJn + lambda);
        lambda = contact.jn - oldJn;
        applyImpulse(a, -lambda * contact.nx, -lambda * contact.ny, contact.px, contact.py);
        applyImpulse(b, lambda * contact.nx, lambda * contact.ny, contact.px, contact.py);
        // Friction, clamped by the accumulated normal impulse.
        const tx = -contact.ny;
        const ty = contact.nx;
        const [vax2, vay2] = pointVelocity(a, contact.px, contact.py);
        const [vbx2, vby2] = pointVelocity(b, contact.px, contact.py);
        const vt = (vbx2 - vax2) * tx + (vby2 - vay2) * ty;
        const crossAt = rax * ty - ray * tx;
        const crossBt = rbx * ty - rby * tx;
        const massT = a.invMass + b.invMass + a.invI * crossAt * crossAt + b.invI * crossBt * crossBt;
        if (massT < 1e-9) continue;
        let lambdaT = -vt / massT;
        const maxFriction = contact.mu * contact.jn;
        const oldJt = contact.jt;
        contact.jt = clamp(oldJt + lambdaT, -maxFriction, maxFriction);
        lambdaT = contact.jt - oldJt;
        applyImpulse(a, -lambdaT * tx, -lambdaT * ty, contact.px, contact.py);
        applyImpulse(b, lambdaT * tx, lambdaT * ty, contact.px, contact.py);
      }
      for (const c of live) {
        if (c.type === 'pin') solvePin(c, sdt);
        else if (c.type === 'rope') solveRope(c, sdt);
      }
    }
  }
}

export { anchorWorld };
