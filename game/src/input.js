// Mouse + keyboard input for Gravity Yard: toolbar clicks, the 12 tools,
// dragging bodies with a mouse spring, two-click ropes/springs/hinges, and
// the keyboard shortcuts shown in the hint bar.
import { TOOLS, uiLayout } from './config.js';
import {
  spawnCrate, spawnBall, spawnWheel, spawnWeight, spawnGlass, spawnBomb,
  spawnBeam, addRope, addSpring, addHinge, eraseAt, presetTower,
  presetBridge, presetCar, clearAll, pushUndo, undo, pickBodyAt, addToast,
} from './world.js';

function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * 1280,
    y: ((event.clientY - rect.top) / rect.height) * 720,
  };
}

function hit(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function createInput(canvas, world, ui) {
  const layout = uiLayout();
  let dragging = false;

  function selectTool(id) {
    ui.tool = id;
    ui.pendingAnchor = null;
    ui.beamStart = null;
  }

  function pressButton(x, y) {
    for (let i = 0; i < layout.tools.length; i += 1) {
      if (hit(layout.tools[i], x, y)) {
        selectTool(TOOLS[i].id);
        return true;
      }
    }
    for (const p of layout.presets) {
      if (hit(p, x, y)) {
        if (p.id === 'tower') presetTower(world);
        else if (p.id === 'bridge') presetBridge(world);
        else presetCar(world);
        return true;
      }
    }
    for (const c of layout.controls) {
      if (hit(c, x, y)) {
        if (c.id === 'play') world.paused = !world.paused;
        else if (c.id === 'slow') world.slowMo = !world.slowMo;
        else if (c.id === 'undo') undo(world);
        else if (c.id === 'clear') clearAll(world);
        return true;
      }
    }
    if (hit(layout.flip, x, y)) {
      world.motorDir *= -1;
      addToast(world, world.motorDir > 0 ? 'Motors forward' : 'Motors reversed');
      return true;
    }
    return false;
  }

  canvas.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    const { x, y } = canvasPoint(canvas, event);
    ui.mouse = { x, y };
    if (x < layout.panel.w && y >= layout.panel.y) {
      pressButton(x, y);
      return;
    }
    if (y < 44) return;
    if (ui.tool === 'drag') {
      const body = pickBodyAt(world, x, y, 30);
      if (body && !body.isStatic) {
        const cos = Math.cos(-body.angle);
        const sin = Math.sin(-body.angle);
        const dx = x - body.x;
        const dy = y - body.y;
        world.mouseJoint = {
          body,
          lx: dx * cos - dy * sin,
          ly: dx * sin + dy * cos,
          tx: x,
          ty: y,
        };
        dragging = true;
      }
      return;
    }
    if (ui.tool === 'beam') {
      ui.beamStart = { x, y };
      return;
    }
    if (ui.tool === 'rope' || ui.tool === 'spring' || ui.tool === 'hinge') {
      if (!ui.pendingAnchor) {
        ui.pendingAnchor = { x, y };
      } else {
        pushUndo(world);
        const a = ui.pendingAnchor;
        if (ui.tool === 'rope') addRope(world, a.x, a.y, x, y);
        else if (ui.tool === 'spring') addSpring(world, a.x, a.y, x, y);
        else addHinge(world, a.x, a.y, x, y);
        ui.pendingAnchor = null;
      }
      return;
    }
    if (ui.tool === 'erase') {
      pushUndo(world);
      eraseAt(world, x, y);
      return;
    }
    pushUndo(world);
    if (ui.tool === 'crate') spawnCrate(world, x, y);
    else if (ui.tool === 'ball') spawnBall(world, x, y);
    else if (ui.tool === 'wheel') spawnWheel(world, x, y);
    else if (ui.tool === 'weight') spawnWeight(world, x, y);
    else if (ui.tool === 'glass') spawnGlass(world, x, y);
    else if (ui.tool === 'bomb') spawnBomb(world, x, y);
  });

  canvas.addEventListener('mousemove', (event) => {
    const { x, y } = canvasPoint(canvas, event);
    ui.mouse = { x, y };
    if (dragging && world.mouseJoint) {
      world.mouseJoint.tx = x;
      world.mouseJoint.ty = y;
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (ui.beamStart) {
      const { x, y } = canvasPoint(canvas, event);
      const dx = x - ui.beamStart.x;
      const dy = y - ui.beamStart.y;
      const len = Math.hypot(dx, dy);
      pushUndo(world);
      if (len < 20) spawnBeam(world, ui.beamStart.x, ui.beamStart.y, ui.beamStart.x + 130, ui.beamStart.y);
      else spawnBeam(world, ui.beamStart.x, ui.beamStart.y, x, y);
      ui.beamStart = null;
    }
    if (dragging) {
      dragging = false;
      world.mouseJoint = null;
    }
  });

  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    ui.pendingAnchor = null;
    ui.beamStart = null;
  });

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
    if (tool && !event.metaKey && !event.ctrlKey) {
      selectTool(tool.id);
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      world.paused = !world.paused;
    } else if (key === 's') {
      world.slowMo = !world.slowMo;
    } else if (key === 'u') {
      undo(world);
    } else if (key === 'f') {
      world.motorDir *= -1;
      addToast(world, world.motorDir > 0 ? 'Motors forward' : 'Motors reversed');
    } else if (key === '-') {
      world.gravity = Math.max(0, world.gravity - 100);
    } else if (key === '=') {
      world.gravity = Math.min(2000, world.gravity + 100);
    } else if (key === ',') {
      world.wind = Math.max(-300, world.wind - 40);
    } else if (key === '.') {
      world.wind = Math.min(300, world.wind + 40);
    } else if (key === 'escape') {
      ui.pendingAnchor = null;
      ui.beamStart = null;
    }
  });
}
