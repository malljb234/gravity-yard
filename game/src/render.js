// Canvas rendering for Gravity Yard: painted golden-hour backdrop, the
// terrain, every body by its material, constraints, particles, and the
// toolbar / HUD / toast overlays. Everything animates from the simulation's
// own step count, so staged screenshots are reproducible.
import { VIEW_W, VIEW_H, GROUND_Y, RIVER, RAMP, POST_L, POST_R, GOAL, COLORS, TOOLS, uiLayout } from './config.js';
import { hash2, clamp } from './random.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function polyPath(verts) {
    ctx.beginPath();
    ctx.moveTo(verts[0][0], verts[0][1]);
    for (let i = 1; i < verts.length; i += 1) ctx.lineTo(verts[i][0], verts[i][1]);
    ctx.closePath();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSky(t) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, COLORS.skyTop);
    g.addColorStop(0.55, COLORS.skyMid);
    g.addColorStop(1, COLORS.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Sun with a soft glow, low on the right.
    const sunX = 1050;
    const sunY = 150;
    const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 190);
    glow.addColorStop(0, 'rgba(255, 217, 138, 0.85)');
    glow.addColorStop(1, 'rgba(255, 217, 138, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 190, sunY - 190, 380, 380);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 52, 0, Math.PI * 2);
    ctx.fill();
    // Drifting clouds: soft ellipses with a lavender underside.
    ctx.fillStyle = 'rgba(255, 214, 196, 0.85)';
    for (let i = 0; i < 4; i += 1) {
      const cx = ((i * 340 + t * (6 + i * 2)) % (VIEW_W + 320)) - 160;
      const cy = 70 + i * 38;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 90, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 50, cy + 8, 55, 15, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 55, cy + 8, 60, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(190, 150, 200, 0.5)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, 88, 10, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 214, 196, 0.85)';
    }
    // Distant hills, two soft ridges.
    ctx.fillStyle = COLORS.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, 470);
    for (let x = 0; x <= VIEW_W; x += 40) ctx.lineTo(x, 470 - 60 * Math.sin((x / VIEW_W) * Math.PI * 1.4 + 0.6));
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, 540);
    for (let x = 0; x <= VIEW_W; x += 40) ctx.lineTo(x, 540 - 42 * Math.sin((x / VIEW_W) * Math.PI * 2.1 + 2.2));
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.closePath();
    ctx.fill();
  }

  function drawTerrain(world, t) {
    // Dirt ground with a grass lip on both banks.
    for (const body of world.bodies) {
      if (body.kind !== 'terrain') continue;
      const v = body.worldVerts;
      if (!v) continue;
      polyPath(v);
      ctx.fillStyle = body.color;
      ctx.fill();
      // Grass strip along the top edge of flat-topped ground (not the
      // sloped ramp: its grass is the diagonal line drawn below).
      const topY = Math.min(...v.map((p) => p[1]));
      const leftX = Math.min(...v.map((p) => p[0]));
      const rightX = Math.max(...v.map((p) => p[0]));
      if (body.label !== 'ramp' && topY < GROUND_Y + 70) {
        ctx.fillStyle = COLORS.grass;
        ctx.fillRect(Math.max(0, leftX), topY, Math.min(VIEW_W, rightX) - Math.max(0, leftX), 10);
        ctx.fillStyle = COLORS.grassLight;
        ctx.fillRect(Math.max(0, leftX), topY, Math.min(VIEW_W, rightX) - Math.max(0, leftX), 4);
      }
      // Deterministic dirt speckles (flat ground only, not the ramp).
      if (body.label !== 'ramp') {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let i = 0; i < 26; i += 1) {
          const sx = leftX + hash2(i, body.id) * (rightX - leftX);
          const sy = topY + 16 + hash2(body.id, i) * 70;
          if (sx >= 0 && sx <= VIEW_W) ctx.fillRect(sx, sy, 4, 3);
        }
      }
    }
    // The ramp's grassy slope, drawn along its top face.
    ctx.strokeStyle = COLORS.grass;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(RAMP.x0, GROUND_Y);
    ctx.lineTo(RAMP.x1 - 16, RAMP.top);
    ctx.stroke();
    // River water with a shimmering surface.
    const wob = Math.sin(t * 0.08) * 3;
    ctx.fillStyle = 'rgba(63, 127, 184, 0.88)';
    ctx.fillRect(RIVER.x0, RIVER.top, RIVER.x1 - RIVER.x0, 64);
    ctx.fillStyle = COLORS.waterLight;
    ctx.fillRect(RIVER.x0, RIVER.top + wob * 0.4, RIVER.x1 - RIVER.x0, 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i += 1) {
      const yy = RIVER.top + 18 + i * 16;
      ctx.beginPath();
      for (let x = RIVER.x0 + 6; x < RIVER.x1 - 6; x += 18) {
        ctx.lineTo(x, yy + Math.sin(x * 0.09 + t * 0.12 + i * 2) * 2.5);
      }
      ctx.stroke();
    }
    // GOAL flag: checkered pole + waving flag.
    const wave = Math.sin(t * 0.15) * 4;
    ctx.strokeStyle = '#e8e0d0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(GOAL.x + 40, GROUND_Y);
    ctx.lineTo(GOAL.x + 40, GROUND_Y - 130);
    ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(GOAL.x + 40, GROUND_Y - 130);
    ctx.quadraticCurveTo(GOAL.x + 75, GROUND_Y - 126 + wave, GOAL.x + 96, GROUND_Y - 118 + wave);
    ctx.lineTo(GOAL.x + 40, GROUND_Y - 100);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e1a52';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GOAL', GOAL.x + 40, GROUND_Y - 140);
  }

  function drawBody(world, body, t) {
    const v = body.worldVerts;
    ctx.save();
    if (body.shape === 'circle') {
      ctx.translate(body.x, body.y);
      ctx.rotate(body.angle);
      if (body.kind === 'ball') {
        ctx.fillStyle = body.color;
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.arc(0, 6, body.r - 3, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, body.r - 7, Math.PI * 1.05, Math.PI * 1.5);
        ctx.stroke();
      } else if (body.kind === 'wheel') {
        ctx.fillStyle = '#22242b';
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a4d58';
        ctx.lineWidth = 3;
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
          ctx.lineTo(Math.cos(a) * (body.r - 4), Math.sin(a) * (body.r - 4));
          ctx.stroke();
        }
        ctx.fillStyle = '#c8ccd8';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (body.kind === 'weight') {
        ctx.fillStyle = body.color;
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#6a6e7a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-6, -7, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.arc(-8, -9, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (body.kind === 'bomb') {
        ctx.fillStyle = '#23232a';
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(-6, -6, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#8a8a96';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(8, -14);
        ctx.quadraticCurveTo(18, -24, 24, -18);
        ctx.stroke();
        const blink = body.fuse !== null && body.fuse < 25 ? (Math.floor(t / 4) % 2 === 0) : false;
        ctx.fillStyle = blink ? '#ff5040' : '#ffb347';
        ctx.beginPath();
        ctx.arc(24, -18, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = body.color;
        ctx.beginPath();
        ctx.arc(0, 0, body.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (v) {
      polyPath(v);
      if (body.kind === 'glass' || body.kind === 'shard') {
        ctx.fillStyle = COLORS.glass;
        ctx.fill();
        ctx.strokeStyle = COLORS.glassEdge;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (body.kind === 'glass' && body.damage > 0.25) {
          // Crack lines fan out from the middle, seeded by the body id.
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = 1.5;
          const cx = (v[0][0] + v[2][0]) / 2;
          const cy = (v[0][1] + v[2][1]) / 2;
          for (let i = 0; i < 3; i += 1) {
            const a = hash2(body.id, i) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 10);
            ctx.stroke();
          }
        }
      } else if (body.kind === 'post') {
        ctx.fillStyle = body.color;
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(v[0][0], v[0][1], 14, 8);
        ctx.strokeStyle = COLORS.woodDark;
        ctx.lineWidth = 2;
        ctx.stroke();
        // Rope wrap at the top.
        ctx.strokeStyle = COLORS.rope;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(v[0][0] - 2, v[0][1] + 10);
        ctx.lineTo(v[1][0] + 2, v[0][1] + 10);
        ctx.moveTo(v[0][0] - 2, v[0][1] + 18);
        ctx.lineTo(v[1][0] + 2, v[0][1] + 18);
        ctx.stroke();
      } else {
        ctx.fillStyle = body.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (body.kind === 'crate' || body.kind === 'beam') {
          // Cross-bracing + grain: the wood reads as built, not dumped.
          ctx.strokeStyle = 'rgba(0,0,0,0.28)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(v[0][0] + 3, v[0][1] + 3);
          ctx.lineTo(v[2][0] - 3, v[2][1] - 3);
          ctx.moveTo(v[1][0] - 3, v[1][1] + 3);
          ctx.lineTo(v[3][0] + 3, v[3][1] - 3);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.25)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(v[0][0] + 4, v[0][1] + 4);
          ctx.lineTo(v[1][0] - 4, v[1][1] + 4);
          ctx.stroke();
        }
        if (body.kind === 'chassis') {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(v[0][0] + 8, v[0][1] + 5, 26, 10);
          ctx.fillRect(v[0][0] + 44, v[0][1] + 5, 26, 10);
          ctx.fillStyle = '#ffb347';
          ctx.beginPath();
          ctx.arc(v[1][0] - 6, v[1][1] - 6, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function drawConstraint(c) {
    const { a, b } = c;
    // Anchor points are recomputed here from local coords (same math as physics).
    const aw = (body, lx, ly) => {
      const cos = Math.cos(body.angle);
      const sin = Math.sin(body.angle);
      return [body.x + lx * cos - ly * sin, body.y + lx * sin + ly * cos];
    };
    const [ax, ay] = aw(a, c.ax, c.ay);
    const [bx, by] = aw(b, c.bx, c.by);
    if (c.type === 'rope') {
      const slack = Math.max(0, Math.hypot(bx - ax, by - ay) - c.rest);
      const sag = Math.min(26, 4 + slack * 0.5);
      ctx.strokeStyle = COLORS.rope;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
      ctx.stroke();
    } else if (c.type === 'spring') {
      ctx.strokeStyle = '#d8d8e0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const coils = 7;
      for (let i = 0; i <= coils * 2; i += 1) {
        const t = i / (coils * 2);
        const px = ax + (bx - ax) * t;
        const py = ay + (by - ay) * t + (i % 2 === 0 ? 0 : 7);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (c.type === 'pin') {
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc((ax + bx) / 2, (ay + by) / 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a3a1a';
      ctx.beginPath();
      ctx.arc((ax + bx) / 2, (ay + by) / 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      const fade = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * fade + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawToolbar(world, ui) {
    const L = uiLayout();
    ctx.fillStyle = COLORS.panel;
    roundRect(L.panel.x, L.panel.y, L.panel.w, L.panel.h, 10);
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GRAVITY YARD', L.panel.x + L.panel.w / 2, L.panel.y + 20);
    for (let i = 0; i < L.tools.length; i += 1) {
      const r = L.tools[i];
      const tool = TOOLS[i];
      const selected = ui.tool === tool.id;
      ctx.fillStyle = selected ? '#ffb347' : 'rgba(255,255,255,0.10)';
      roundRect(r.x, r.y, r.w, r.h, 7);
      ctx.fill();
      ctx.strokeStyle = selected ? '#fff6e8' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.stroke();
      // Mini glyph per tool.
      const gx = r.x + r.w / 2;
      const gy = r.y + 20;
      ctx.strokeStyle = selected ? '#3a2410' : COLORS.text;
      ctx.fillStyle = selected ? '#3a2410' : COLORS.text;
      ctx.lineWidth = 2;
      if (tool.id === 'crate' || tool.id === 'beam') {
        ctx.strokeRect(gx - 11, gy - 8, 22, 16);
        ctx.beginPath();
        ctx.moveTo(gx - 11, gy - 8);
        ctx.lineTo(gx + 11, gy + 8);
        ctx.moveTo(gx + 11, gy - 8);
        ctx.lineTo(gx - 11, gy + 8);
        ctx.stroke();
      } else if (tool.id === 'ball' || tool.id === 'weight' || tool.id === 'bomb') {
        ctx.beginPath();
        ctx.arc(gx, gy, 10, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tool.id === 'wheel') {
        ctx.beginPath();
        ctx.arc(gx, gy, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(gx, gy, 4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tool.id === 'rope' || tool.id === 'spring') {
        ctx.beginPath();
        ctx.moveTo(gx - 12, gy - 8);
        ctx.quadraticCurveTo(gx, gy + 12, gx + 12, gy - 8);
        ctx.stroke();
      } else if (tool.id === 'hinge') {
        ctx.beginPath();
        ctx.arc(gx, gy, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (tool.id === 'glass') {
        ctx.strokeRect(gx - 13, gy - 6, 26, 12);
      } else if (tool.id === 'drag') {
        ctx.beginPath();
        ctx.moveTo(gx - 8, gy + 8);
        ctx.lineTo(gx, gy - 10);
        ctx.lineTo(gx + 8, gy + 8);
        ctx.stroke();
      } else if (tool.id === 'erase') {
        ctx.beginPath();
        ctx.moveTo(gx - 8, gy - 8);
        ctx.lineTo(gx + 8, gy + 8);
        ctx.moveTo(gx + 8, gy - 8);
        ctx.lineTo(gx - 8, gy + 8);
        ctx.stroke();
      }
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tool.name, gx, r.y + r.h - 8);
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillStyle = selected ? '#3a2410' : COLORS.textDim;
      ctx.fillText(tool.key, r.x + r.w - 10, r.y + 12);
    }
    // Presets.
    for (const p of L.presets) {
      ctx.fillStyle = 'rgba(127, 174, 76, 0.35)';
      roundRect(p.x, p.y, p.w, p.h, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = COLORS.text;
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x + p.w / 2, p.y + 20);
    }
    // Gravity / wind steppers.
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const sy = L.sliders.y;
    ctx.fillText(`Gravity ${Math.round(world.gravity)}`, L.sliders.x, sy + 12);
    ctx.fillText(`Wind ${world.wind > 0 ? '+' : ''}${Math.round(world.wind)}`, L.sliders.x, sy + 40);
    ctx.textAlign = 'right';
    ctx.fillText('[-] [+]', L.sliders.x + L.sliders.w, sy + 12);
    ctx.fillText('[,] [.]', L.sliders.x + L.sliders.w, sy + 40);
    // Controls.
    for (const c of L.controls) {
      const active = (c.id === 'play' && world.paused) || (c.id === 'slow' && world.slowMo);
      ctx.fillStyle = active ? '#ffb347' : 'rgba(255,255,255,0.10)';
      roundRect(c.x, c.y, c.w, c.h, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = active ? '#3a2410' : COLORS.text;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = c.id === 'play' ? (world.paused ? 'Play' : 'Pause') : c.label;
      ctx.fillText(label, c.x + c.w / 2, c.y + 20);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(L.flip.x, L.flip.y, L.flip.w, L.flip.h, 7);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(L.flip.label, L.flip.x + L.flip.w / 2, L.flip.y + 18);
    // Motors direction indicator.
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(world.motorDir > 0 ? 'motors: forward' : world.motorDir < 0 ? 'motors: reverse' : 'motors: stopped', L.panel.x + L.panel.w / 2, L.flip.y + 42);
  }

  function drawHud(world) {
    ctx.fillStyle = 'rgba(24, 16, 44, 0.72)';
    ctx.fillRect(0, 0, VIEW_W, 44);
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Score  ${world.score}`, 190, 28);
    ctx.fillText(`Tallest  ${Math.round(world.tallest)} px`, 330, 28);
    ctx.fillText(`Splashes  ${world.splashes}`, 520, 28);
    ctx.fillText(`Glass  ${world.glassBroken}`, 660, 28);
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('build with the toolbar — drag bodies, break glass, cross the river', VIEW_W - 16, 28);
    // Toasts, centre-top, fading.
    ctx.textAlign = 'center';
    let ty = 62;
    for (const toast of world.toasts) {
      const age = world.stepCount - toast.born;
      const alpha = age > toast.ttl - 40 ? Math.max(0, (toast.ttl - age) / 40) : 1;
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 19px system-ui, sans-serif';
      const w = ctx.measureText(toast.text).width + 30;
      ctx.fillStyle = 'rgba(24, 16, 44, 0.78)';
      roundRect(VIEW_W / 2 - w / 2, ty, w, 32, 16);
      ctx.fill();
      ctx.fillStyle = '#ffe9b8';
      ctx.fillText(toast.text, VIEW_W / 2, ty + 22);
      ty += 38;
    }
    ctx.globalAlpha = 1;
    // Hint bar along the bottom.
    ctx.fillStyle = 'rgba(24, 16, 44, 0.55)';
    ctx.fillRect(190, VIEW_H - 26, VIEW_W - 200, 22);
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('1-9 0 Q X tools  •  Space pause  •  S slow-mo  •  U undo  •  F flip motors  •  drag = move bodies', 190 + (VIEW_W - 200) / 2, VIEW_H - 11);
  }

  function drawPreview(ui) {
    if (!ui.mouse) return;
    const { x, y } = ui.mouse;
    if (ui.pendingAnchor) {
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ui.pendingAnchor.x, ui.pendingAnchor.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ui.pendingAnchor.x, ui.pendingAnchor.y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (ui.beamStart && (ui.tool === 'beam')) {
      ctx.strokeStyle = 'rgba(255, 217, 138, 0.8)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(ui.beamStart.x, ui.beamStart.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      return;
    }
    if (x < 178) return;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#fff6e8';
    ctx.lineWidth = 2;
    if (ui.tool === 'crate') ctx.strokeRect(x - 23, y - 23, 46, 46);
    else if (ui.tool === 'ball') {
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ui.tool === 'wheel') {
      ctx.beginPath();
      ctx.arc(x, y, 24, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ui.tool === 'weight') {
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ui.tool === 'glass') ctx.strokeRect(x - 35, y - 5, 70, 10);
    else if (ui.tool === 'bomb') {
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function draw(world, ui) {
    const t = world.stepCount;
    let sx = 0;
    let sy = 0;
    if (world.shake > 0) {
      sx = (hash2(t, 11) - 0.5) * world.shake * 0.9;
      sy = (hash2(t, 23) - 0.5) * world.shake * 0.9;
    }
    ctx.save();
    ctx.translate(sx, sy);
    drawSky(t);
    drawTerrain(world, t);
    for (const c of world.constraints) drawConstraint(c);
    for (const body of world.bodies) {
      if (body.kind === 'terrain') continue;
      drawBody(world, body, t);
    }
    drawParticles(world);
    ctx.restore();
    drawToolbar(world, ui);
    drawHud(world);
    drawPreview(ui);
    // Soft vignette to focus the eye.
    const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(20,8,32,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  return { draw };
}

export { RAMP, POST_L, POST_R };
