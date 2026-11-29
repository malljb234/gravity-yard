// Fixed world + layout constants for Gravity Yard. The canvas is always 1280x720
// logical pixels, so screenshots and play look identical.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const STEP = 1 / 60;
export const GRAVITY_DEFAULT = 900;
export const WIND_DEFAULT = 0;

// Terrain: dirt ground with a river gap in the middle, a launch ramp on the
// left, two rope posts over the river, and the GOAL flag on the right.
export const GROUND_Y = 620;
export const RIVER = { x0: 560, x1: 720, top: 636 };
export const RAMP = { x0: 300, x1: 490, top: GROUND_Y - 92 };
export const POST_L = { x: 548, top: 430 };
export const POST_R = { x: 732, top: 430 };
export const GOAL = { x: 1140, w: 90 };

// Golden-hour palette: warm light, cool violet shadows.
export const COLORS = {
  skyTop: '#2e1a52',
  skyMid: '#7a3f7d',
  skyLow: '#ff9e66',
  sun: '#ffd98a',
  hillFar: '#4a2a63',
  hillNear: '#5d3566',
  dirt: '#6b4a2f',
  dirtDark: '#54381f',
  grass: '#7fae4c',
  grassLight: '#a4cc6a',
  water: '#3f7fb8',
  waterLight: '#7db8e0',
  wood: '#b5773a',
  woodDark: '#8a5424',
  woodLight: '#d29a55',
  rope: '#e8d9a8',
  steel: '#3c3f4a',
  glass: 'rgba(178, 224, 245, 0.55)',
  glassEdge: '#dff3ff',
  panel: 'rgba(24, 16, 44, 0.82)',
  panelEdge: '#ffd98a',
  text: '#fff6e8',
  textDim: '#d8c9b8',
  accent: '#ffb347',
};

// The 12 build/spawn tools, in toolbar order. Keys 1-9, 0, Q, X.
export const TOOLS = [
  { id: 'drag', name: 'Drag', key: '1', hint: 'drag bodies' },
  { id: 'beam', name: 'Beam', key: '2', hint: 'drag to size' },
  { id: 'crate', name: 'Crate', key: '3', hint: 'click to place' },
  { id: 'ball', name: 'Ball', key: '4', hint: 'click to place' },
  { id: 'wheel', name: 'Wheel', key: '5', hint: 'motor wheel' },
  { id: 'rope', name: 'Rope', key: '6', hint: 'click 2 points' },
  { id: 'spring', name: 'Spring', key: '7', hint: 'click 2 points' },
  { id: 'hinge', name: 'Hinge', key: '8', hint: 'click 2 bodies' },
  { id: 'bomb', name: 'Bomb', key: '9', hint: 'click to place' },
  { id: 'weight', name: 'Weight', key: '0', hint: 'heavy ball' },
  { id: 'glass', name: 'Glass', key: 'Q', hint: 'breakable pane' },
  { id: 'erase', name: 'Erase', key: 'X', hint: 'click to remove' },
];

/** Pixel rectangles for every clickable UI element, shared by render + input. */
export function uiLayout() {
  const panel = { x: 0, y: 44, w: 172, h: VIEW_H - 44 };
  const tools = [];
  const cols = 2, bw = 78, bh = 54, gap = 6, x0 = panel.x + 6, y0 = panel.y + 30;
  for (let i = 0; i < TOOLS.length; i += 1) {
    const col = i % cols, row = Math.floor(i / cols);
    tools.push({ id: TOOLS[i].id, x: x0 + col * (bw + gap), y: y0 + row * (bh + gap), w: bw, h: bh });
  }
  const afterTools = y0 + 6 * (bh + gap) + 8;
  const presets = [
    { id: 'tower', label: 'Tower', x: x0, y: afterTools, w: 162, h: 30 },
    { id: 'bridge', label: 'Bridge', x: x0, y: afterTools + 36, w: 162, h: 30 },
    { id: 'car', label: 'Car', x: x0, y: afterTools + 72, w: 162, h: 30 },
  ];
  const sliders = { y: afterTools + 114, x: x0, w: 162 };
  const controls = [
    { id: 'play', label: 'Pause', x: x0, y: afterTools + 158, w: 78, h: 30 },
    { id: 'slow', label: 'Slow-mo', x: x0 + 84, y: afterTools + 158, w: 78, h: 30 },
    { id: 'undo', label: 'Undo', x: x0, y: afterTools + 194, w: 78, h: 30 },
    { id: 'clear', label: 'Clear', x: x0 + 84, y: afterTools + 194, w: 78, h: 30 },
  ];
  const flip = { id: 'flip', label: 'Flip motors (F)', x: x0, y: afterTools + 230, w: 162, h: 26 };
  return { panel, tools, presets, sliders, controls, flip };
}
