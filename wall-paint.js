const PANEL_W = 768;
const PANEL_H = 576;
export const WALL_PANELS = 3;

export function splitWallPanels(name) {
  const chars = [...(name || '')].slice(0, 6);
  const n = chars.length;
  if (n === 0) return ['', '', ''];
  if (n === 1) return [chars[0], '', ''];
  if (n === 2) return [chars[0], chars[1], ''];
  if (n === 3) return [chars[0], chars[1], chars[2]];
  if (n === 4) return [chars.slice(0, 2).join(''), chars.slice(2, 4).join(''), ''];
  if (n === 5) return [chars.slice(0, 2).join(''), chars[2], chars.slice(3, 5).join('')];
  return [chars.slice(0, 2).join(''), chars.slice(2, 4).join(''), chars.slice(4, 6).join('')];
}

function makeNoise(cols, rows, seedInit) {
  let seed = seedInit >>> 0;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const grid = new Float32Array((cols + 1) * (rows + 1));
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  return (x, y, w, h) => {
    const gx = (x / w) * cols;
    const gy = (y / h) * rows;
    const ix = Math.max(0, Math.min(cols - 1, Math.floor(gx)));
    const iy = Math.max(0, Math.min(rows - 1, Math.floor(gy)));
    const fx = gx - ix;
    const fy = gy - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const base = iy * (cols + 1) + ix;
    const top = grid[base] * (1 - sx) + grid[base + 1] * sx;
    const bot = grid[base + cols + 1] * (1 - sx) + grid[base + cols + 2] * sx;
    return top * (1 - sy) + bot * sy;
  };
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function wallPaint(name) {
  const atlas = document.createElement('canvas');
  atlas.width = PANEL_W * WALL_PANELS;
  atlas.height = PANEL_H;
  const groups = splitWallPanels(name);
  if (!groups[0]) return atlas;

  const atlasCtx = atlas.getContext('2d');
  const fontFamily = `Modeng, ${getComputedStyle(document.body).fontFamily}`;

  // Pick one unified font size across all active panels so multi-wall text
  // (including 2-1-2 five-character layouts) shares a crisp architectural baseline.
  const active = groups.filter(Boolean);
  const maxPerPanel = Math.max(...active.map(g => [...g].length));
  const maxW = PANEL_W * 0.84;
  const maxH = PANEL_H * 0.78;
  const gapRatio = maxPerPanel === 1 ? 0 : 0.30;
  let size = maxPerPanel === 1 ? 490 : 395;

  const probe = document.createElement('canvas').getContext('2d');
  const measureGroup = (text, s) => {
    probe.font = `${s}px ${fontFamily}`;
    const cs = [...text];
    const widths = cs.map(ch => probe.measureText(ch).width);
    const gap = s * gapRatio;
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, cs.length - 1);
    const box = probe.measureText(text);
    const ascent = box.actualBoundingBoxAscent || s * 0.76;
    const descent = box.actualBoundingBoxDescent || s * 0.18;
    return { cs, widths, gap, total, ascent, descent };
  };

  for (const text of active) {
    const m = measureGroup(text, size);
    if (m.total > maxW) size = Math.max(48, Math.floor(size * (maxW / m.total)));
  }
  for (const text of active) {
    const m = measureGroup(text, size);
    const vh = m.ascent + m.descent;
    if (vh > maxH) size = Math.max(48, Math.floor(size * (maxH / vh)));
  }

  const ref = measureGroup(active.join(''), size);
  const baselineY = (PANEL_H + ref.ascent - ref.descent) / 2;

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = PANEL_W;
  rawCanvas.height = PANEL_H;
  const rawCtx = rawCanvas.getContext('2d');

  const bleedCanvas = document.createElement('canvas');
  bleedCanvas.width = PANEL_W;
  bleedCanvas.height = PANEL_H;
  const bleedCtx = bleedCanvas.getContext('2d');

  for (let slot = 0; slot < WALL_PANELS; slot++) {
    const text = groups[slot];
    if (!text) continue;

    const layout = measureGroup(text, size);
    rawCtx.clearRect(0, 0, PANEL_W, PANEL_H);
    rawCtx.font = `${size}px ${fontFamily}`;
    rawCtx.textAlign = 'left';
    rawCtx.textBaseline = 'alphabetic';
    rawCtx.fillStyle = '#fff';
    rawCtx.strokeStyle = '#fff';
    rawCtx.lineWidth = Math.max(2, size * 0.028);
    rawCtx.lineJoin = 'miter';
    rawCtx.miterLimit = 2.5;

    let xCursor = (PANEL_W - layout.total) / 2;
    for (let i = 0; i < layout.cs.length; i++) {
      rawCtx.strokeText(layout.cs[i], xCursor, baselineY);
      rawCtx.fillText(layout.cs[i], xCursor, baselineY);
      xCursor += layout.widths[i] + layout.gap;
    }

    // Add subtle gravity paint drips (流挂) beneath heavy bottom stroke edges.
    const baseImg = rawCtx.getImageData(0, 0, PANEL_W, PANEL_H).data;
    let dSeed = (41871 + slot * 9173 + text.codePointAt(0) * 131) >>> 0;
    const dRand = () => ((dSeed = (Math.imul(dSeed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const candidates = [];
    for (let x = 24; x < PANEL_W - 24; x += 13) {
      let run = 0;
      for (let y = 20; y < PANEL_H - 36; y++) {
        const a = baseImg[(y * PANEL_W + x) * 4 + 3];
        if (a > 200) {
          run++;
        } else {
          if (run >= 18) candidates.push({ x, y });
          run = 0;
        }
      }
    }
    const maxDrips = Math.min(5, Math.max(2, layout.cs.length * 2 + 1));
    let placed = 0;
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(dRand() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const usedX = [];
    for (const c of candidates) {
      if (placed >= maxDrips) break;
      if (usedX.some(ux => Math.abs(ux - c.x) < 42)) continue;
      usedX.push(c.x);
      placed++;
      const len = 10 + dRand() * 20;
      const wTop = 1.6 + dRand() * 1.4;
      const wBot = wTop * (0.72 + dRand() * 0.4);
      const drift = (dRand() - 0.5) * 1.6;
      rawCtx.save();
      rawCtx.globalAlpha = 0.80 + dRand() * 0.16;
      rawCtx.fillStyle = '#fff';
      rawCtx.beginPath();
      rawCtx.moveTo(c.x - wTop, c.y - 2);
      rawCtx.lineTo(c.x + wTop, c.y - 2);
      rawCtx.lineTo(c.x + drift + wBot * 0.65, c.y + len - wBot);
      rawCtx.arc(c.x + drift, c.y + len, wBot, 0, Math.PI);
      rawCtx.lineTo(c.x - wTop, c.y - 2);
      rawCtx.fill();
      rawCtx.restore();
    }

    // Soft capillary bleed buffer (边缘渗色).
    bleedCtx.clearRect(0, 0, PANEL_W, PANEL_H);
    bleedCtx.filter = 'blur(2.8px)';
    bleedCtx.drawImage(rawCanvas, 0, 0);
    bleedCtx.filter = 'none';

    const rawData = rawCtx.getImageData(0, 0, PANEL_W, PANEL_H).data;
    const bleedData = bleedCtx.getImageData(0, 0, PANEL_W, PANEL_H).data;
    const out = atlasCtx.createImageData(PANEL_W, PANEL_H);
    const outData = out.data;

    // Multi-scale coherent weathering fields (unique per wall panel).
    const s0 = (slot + 1) * 7919;
    const nMacro = makeNoise(16, 12, 11317 + s0);
    const nMid = makeNoise(52, 40, 29411 + s0);
    const nMid2 = makeNoise(52, 40, 51203 + s0);
    const nFine = makeNoise(164, 124, 73121 + s0);
    const nRoller = makeNoise(110, 12, 91307 + s0);
    const nRain = makeNoise(84, 5, 104729 + s0);

    let gSeed = (6151 + s0) >>> 0;
    const microRand = () => ((gSeed = (Math.imul(gSeed, 1664525) + 1013904223) >>> 0) / 4294967296);

    for (let y = 0; y < PANEL_H; y++) {
      const ny = y / PANEL_H;
      const topRainBias = Math.pow(Math.max(0, 1 - ny * 1.45), 2.0);
      for (let x = 0; x < PANEL_W; x++) {
        const idx = (y * PANEL_W + x) * 4;
        const bCheck = bleedData[idx + 3];
        const rCheck = rawData[idx + 3];
        if (bCheck < 8 && rCheck < 4) continue;

        const mid1 = nMid(x, y, PANEL_W, PANEL_H);
        const mid2 = nMid2(x, y, PANEL_W, PANEL_H);
        const fine = nFine(x, y, PANEL_W, PANEL_H);

        // Coherent masonry surface warp breaks razor-sharp vector edges naturally.
        const dx = Math.round((mid1 - 0.5) * 4.4 + (fine - 0.5) * 1.8);
        const dy = Math.round((mid2 - 0.5) * 4.4 + (fine - 0.5) * 1.8);
        const sx = Math.max(0, Math.min(PANEL_W - 1, x + dx));
        const sy = Math.max(0, Math.min(PANEL_H - 1, y + dy));
        const sIdx = (sy * PANEL_W + sx) * 4;

        const coreA = rawData[sIdx + 3] / 255;
        const bleedA = bleedData[sIdx + 3] / 255;
        if (coreA < 0.01 && bleedA < 0.06) continue;

        const macro = nMacro(x, y, PANEL_W, PANEL_H);
        const roller = nRoller(x, y, PANEL_W, PANEL_H);
        const rain = nRain(x, y, PANEL_W, PANEL_H);
        const grain = microRand();

        // High-contrast flaking / concrete-pit mask: solid paint OR crisp chipped exposure.
        const nearEdge = 1 - smoothstep(0.55, 0.96, bleedA);
        const peelField = macro * 0.50 + mid1 * 0.34 + fine * 0.16
          - nearEdge * 0.14 - topRainBias * rain * 0.16;
        const flakeMask = smoothstep(0.22, 0.33, peelField);

        // Concrete-pit pinholes & dry-roller skips punching cleanly to raw cement.
        const pitField = fine * 0.62 + roller * 0.28 + grain * 0.10;
        const pitMask = smoothstep(0.20, 0.30, pitField);

        // Capillary ink soak around rough edges (slightly feathered pigment wick).
        const wick = smoothstep(0.08, 0.52, bleedA) * smoothstep(0.32, 0.72, fine) * 0.44;
        const solidA = coreA * flakeMask * pitMask;
        const finalA = Math.max(solidA * (0.94 + 0.06 * roller), wick * flakeMask);
        if (finalA < 0.02) continue;

        // Physical pigment color: thick brick-red, roller density, sun-chalking, & top rain wash.
        const chalk = smoothstep(0.58, 0.90, macro * 0.7 + mid2 * 0.3);
        const rainStreak = topRainBias * smoothstep(0.42, 0.78, rain);
        const isWick = solidA < 0.25 ? 1 : 0;

        let r = 176 + (roller - 0.5) * 18 + chalk * 20 - isWick * 18;
        let g = 33 + (roller - 0.5) * 6 + chalk * 22 - isWick * 4;
        let b = 27 + (roller - 0.5) * 5 + chalk * 18 - isWick * 3;

        // Dark dusty rainwater streaks running over upper strokes.
        const wash = rainStreak * 0.58;
        r = r * (1 - wash) + 64 * wash;
        g = g * (1 - wash) + 60 * wash;
        b = b * (1 - wash) + 56 * wash;

        const microTone = 0.95 + grain * 0.10;
        outData[idx] = Math.max(0, Math.min(255, Math.round(r * microTone)));
        outData[idx + 1] = Math.max(0, Math.min(255, Math.round(g * microTone)));
        outData[idx + 2] = Math.max(0, Math.min(255, Math.round(b * microTone)));
        outData[idx + 3] = Math.max(0, Math.min(255, Math.round(finalA * 255)));
      }
    }

    atlasCtx.putImageData(out, slot * PANEL_W, 0);
  }

  return atlas;
}
