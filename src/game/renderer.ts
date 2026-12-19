import type { BlockColor, BlockState, GameState, GateDef, SolverStep } from '../engine/types';
import { BRICK_COLORS } from './colors';

export interface BoardMetrics {
  canvasW: number;
  canvasH: number;
  cellSize: number;
  originX: number;
  originY: number;
  framePad: number;
  boardPxW: number;
  boardPxH: number;
}

export interface DragVisual {
  blockId: string;
  row: number; // fractional grid row
  col: number; // fractional grid col
  scale: number;
}

export interface BlastAnimation {
  id: string;
  block: BlockState;
  gate: GateDef;
  startRow: number;
  startCol: number;
  startTime: number;
  duration: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  vRot: number;
  shape: 'rect' | 'circle' | 'shard' | 'star';
}

export interface FlyingKey {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  startTime: number;
  duration: number;
}

export interface ShakeEffect {
  blockId: string;
  startTime: number;
  duration: number;
}

export interface RenderContextData {
  state: GameState;
  metrics: BoardMetrics;
  now: number;
  drag: DragVisual | null;
  blasts: BlastAnimation[];
  particles: Particle[];
  flyingKeys: FlyingKey[];
  shakes: ShakeEffect[];
  hint: SolverStep | null;
  hintStartTime: number;
  flashBlocks: Map<string, number>; // blockId -> startTime for unfreeze/unlock flash
}

export function computeBoardMetrics(
  canvasW: number,
  canvasH: number,
  boardW: number,
  boardH: number
): BoardMetrics {
  // Reserve generous padding for raised cobalt-blue frame and embedded gates
  const sideMargin = Math.max(20, Math.min(canvasW, canvasH) * 0.04);
  const availW = Math.max(120, canvasW - sideMargin * 2);
  const availH = Math.max(120, canvasH - sideMargin * 2);

  // Frame padding equals ~0.48 cell on each side
  const cellW = availW / (boardW + 1.0);
  const cellH = availH / (boardH + 1.0);
  const cellSize = Math.floor(Math.max(36, Math.min(cellW, cellH, 112)));
  const framePad = Math.max(18, Math.round(cellSize * 0.44));

  const boardPxW = boardW * cellSize;
  const boardPxH = boardH * cellSize;
  const originX = Math.round((canvasW - boardPxW) / 2);
  const originY = Math.round((canvasH - boardPxH) / 2);

  return {
    canvasW,
    canvasH,
    cellSize,
    originX,
    originY,
    framePad,
    boardPxW,
    boardPxH,
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hasCell(set: Set<string>, r: number, c: number): boolean {
  return set.has(`${r},${c}`);
}

/**
 * Draws a connected polyomino silhouette path with rounded outer corners
 * and crisp seamless fills across internal seams.
 */
function traceBlockSilhouette(
  ctx: CanvasRenderingContext2D,
  block: Pick<BlockState, 'cells'>,
  baseX: number,
  baseY: number,
  cellSize: number,
  inset: number,
  cornerRadius: number
) {
  const set = new Set(block.cells.map((o) => `${o.dr},${o.dc}`));
  ctx.beginPath();
  for (const o of block.cells) {
    const r = o.dr;
    const c = o.dc;
    const x = baseX + c * cellSize;
    const y = baseY + r * cellSize;

    const top = hasCell(set, r - 1, c);
    const bot = hasCell(set, r + 1, c);
    const left = hasCell(set, r, c - 1);
    const right = hasCell(set, r, c + 1);

    const x0 = x + (left ? -1 : inset);
    const x1 = x + cellSize + (right ? 1 : -inset);
    const y0 = y + (top ? -1 : inset);
    const y1 = y + cellSize + (bot ? 1 : -inset);

    const tl = !top && !left ? cornerRadius : 0;
    const tr = !top && !right ? cornerRadius : 0;
    const br = !bot && !right ? cornerRadius : 0;
    const bl = !bot && !left ? cornerRadius : 0;

    ctx.moveTo(x0 + tl, y0);
    ctx.lineTo(x1 - tr, y0);
    if (tr > 0) ctx.arcTo(x1, y0, x1, y0 + tr, tr);
    ctx.lineTo(x1, y1 - br);
    if (br > 0) ctx.arcTo(x1, y1, x1 - br, y1, br);
    ctx.lineTo(x0 + bl, y1);
    if (bl > 0) ctx.arcTo(x0, y1, x0, y1 - bl, bl);
    ctx.lineTo(x0, y0 + tl);
    if (tl > 0) ctx.arcTo(x0, y0, x0 + tl, y0, tl);
    ctx.closePath();
  }
}

/**
 * Traces only the outer exposed perimeter edges (including rounded exterior corners)
 * so multi-cell polyomino blocks have zero internal white stroke seams.
 */
function strokeBlockOuterEdges(
  ctx: CanvasRenderingContext2D,
  block: Pick<BlockState, 'cells'>,
  baseX: number,
  baseY: number,
  cellSize: number,
  inset: number,
  cornerRadius: number
) {
  const set = new Set(block.cells.map((o) => `${o.dr},${o.dc}`));
  const rCorner = Math.min(cornerRadius, cellSize / 2 - inset);
  ctx.beginPath();
  for (const o of block.cells) {
    const r = o.dr;
    const c = o.dc;
    const x = baseX + c * cellSize;
    const y = baseY + r * cellSize;

    const top = hasCell(set, r - 1, c);
    const bot = hasCell(set, r + 1, c);
    const left = hasCell(set, r, c - 1);
    const right = hasCell(set, r, c + 1);

    const x0 = x + (left ? 0 : inset);
    const x1 = x + cellSize + (right ? 0 : -inset);
    const y0 = y + (top ? 0 : inset);
    const y1 = y + cellSize + (bot ? 0 : -inset);

    const tl = !top && !left ? rCorner : 0;
    const tr = !top && !right ? rCorner : 0;
    const br = !bot && !right ? rCorner : 0;
    const bl = !bot && !left ? rCorner : 0;

    if (!top) {
      ctx.moveTo(x0 + tl, y0);
      ctx.lineTo(x1 - tr, y0);
    }
    if (tr > 0) {
      ctx.moveTo(x1 - tr, y0);
      ctx.arcTo(x1, y0, x1, y0 + tr, tr);
    }
    if (!right) {
      ctx.moveTo(x1, y0 + tr);
      ctx.lineTo(x1, y1 - br);
    }
    if (br > 0) {
      ctx.moveTo(x1, y1 - br);
      ctx.arcTo(x1, y1, x1 - br, y1, br);
    }
    if (!bot) {
      ctx.moveTo(x1 - br, y1);
      ctx.lineTo(x0 + bl, y1);
    }
    if (bl > 0) {
      ctx.moveTo(x0 + bl, y1);
      ctx.arcTo(x0, y1, x0, y1 - bl, bl);
    }
    if (!left) {
      ctx.moveTo(x0, y1 - bl);
      ctx.lineTo(x0, y0 + tl);
    }
    if (tl > 0) {
      ctx.moveTo(x0, y0 + tl);
      ctx.arcTo(x0, y0, x0 + tl, y0, tl);
    }
  }
  ctx.stroke();
}

function drawPlayableBoard(ctx: CanvasRenderingContext2D, data: RenderContextData) {
  const { state, metrics } = data;
  const { originX, originY, cellSize, framePad, boardPxW, boardPxH } = metrics;

  const outerX = originX - framePad;
  const outerY = originY - framePad;
  const outerW = boardPxW + framePad * 2;
  const outerH = boardPxH + framePad * 2;
  const outerR = Math.max(18, Math.round(framePad * 0.85));

  // Heavy soft drop shadow under the plastic tray
  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 38, 0.52)';
  roundRect(ctx, outerX + 2, outerY + 14, outerW, outerH + 4, outerR);
  ctx.fill();
  ctx.restore();

  // Bottom 3D tray lip
  ctx.save();
  roundRect(ctx, outerX, outerY + 7, outerW, outerH, outerR);
  ctx.fillStyle = '#1f2b6f';
  ctx.fill();
  ctx.restore();

  // Main raised cobalt-blue tray body (matching Block Out! screenshot)
  ctx.save();
  const trayGrad = ctx.createLinearGradient(outerX, outerY, outerX, outerY + outerH);
  trayGrad.addColorStop(0, '#5a6fda');
  trayGrad.addColorStop(0.5, '#4154be');
  trayGrad.addColorStop(1, '#3142a1');
  roundRect(ctx, outerX, outerY, outerW, outerH, outerR);
  ctx.fillStyle = trayGrad;
  ctx.fill();

  // Glossy top-edge rim highlight
  ctx.strokeStyle = 'rgba(182, 200, 255, 0.45)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, outerX + 2, outerY + 2, outerW - 4, outerH - 4, outerR - 1);
  ctx.stroke();
  ctx.restore();

  // Recessed interior pit for playable cells + raised walls for non-playable cells
  const cellInset = 1.5;
  const innerR = Math.max(6, Math.round(cellSize * 0.14));

  for (let r = 0; r < state.height; r++) {
    for (let c = 0; c < state.width; c++) {
      const x = originX + c * cellSize;
      const y = originY + r * cellSize;
      if (state.cells[r][c]) {
        // Recessed checkerboard cell
        const isDark = (r + c) % 2 === 0;
        ctx.fillStyle = isDark ? '#1c2459' : '#263074';
        ctx.fillRect(x, y, cellSize + 0.5, cellSize + 0.5);

        // Subtle recessed inner grid groove
        ctx.strokeStyle = 'rgba(10, 14, 42, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);

        // Inner top shadow along walls directly above/left of playable cells
        if (r === 0 || !state.cells[r - 1][c]) {
          const sh = ctx.createLinearGradient(x, y, x, y + 10);
          sh.addColorStop(0, 'rgba(6, 10, 36, 0.55)');
          sh.addColorStop(1, 'rgba(6, 10, 36, 0)');
          ctx.fillStyle = sh;
          ctx.fillRect(x, y, cellSize + 0.5, 10);
        }
        if (c === 0 || !state.cells[r][c - 1]) {
          const sh = ctx.createLinearGradient(x, y, x + 8, y);
          sh.addColorStop(0, 'rgba(6, 10, 36, 0.45)');
          sh.addColorStop(1, 'rgba(6, 10, 36, 0)');
          ctx.fillStyle = sh;
          ctx.fillRect(x, y, 8, cellSize + 0.5);
        }
      } else {
        // Non-playable raised tray block (seamless with frame)
        const wallGrad = ctx.createLinearGradient(x, y, x, y + cellSize);
        wallGrad.addColorStop(0, '#5569d4');
        wallGrad.addColorStop(1, '#394bb0');
        roundRect(ctx, x + cellInset, y + cellInset, cellSize - cellInset * 2, cellSize - cellInset * 2, innerR);
        ctx.fillStyle = wallGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(182, 200, 255, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Subtle recessed diagonal bevel dot to show solid wall
        ctx.fillStyle = 'rgba(20, 30, 82, 0.22)';
        ctx.beginPath();
        ctx.arc(x + cellSize / 2, y + cellSize / 2, cellSize * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawGate(
  ctx: CanvasRenderingContext2D,
  gate: GateDef,
  metrics: BoardMetrics,
  highlightColor: BlockColor | null,
  now: number
) {
  const { originX, originY, cellSize, framePad } = metrics;
  const pal = BRICK_COLORS[gate.color];
  const isMatching = highlightColor === gate.color;
  const pulse = isMatching ? 0.5 + 0.5 * Math.sin(now * 0.012) : 0;

  const thickness = Math.max(16, Math.round(framePad * 0.8));
  const gap = 3;

  let gx = 0;
  let gy = 0;
  let gw = 0;
  let gh = 0;

  if (gate.side === 'top') {
    gx = originX + gate.col * cellSize + gap;
    gw = gate.length * cellSize - gap * 2;
    gh = thickness;
    gy = originY + gate.row * cellSize - thickness - 2;
  } else if (gate.side === 'bottom') {
    gx = originX + gate.col * cellSize + gap;
    gw = gate.length * cellSize - gap * 2;
    gh = thickness;
    gy = originY + (gate.row + 1) * cellSize + 2;
  } else if (gate.side === 'left') {
    gy = originY + gate.row * cellSize + gap;
    gh = gate.length * cellSize - gap * 2;
    gw = thickness;
    gx = originX + gate.col * cellSize - thickness - 2;
  } else {
    gy = originY + gate.row * cellSize + gap;
    gh = gate.length * cellSize - gap * 2;
    gw = thickness;
    gx = originX + (gate.col + 1) * cellSize + 2;
  }

  ctx.save();
  // Glow pulse when dragging a matching-color block
  if (isMatching) {
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 14 + pulse * 14;
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
  }

  const rad = Math.min(10, thickness * 0.36);

  // Dark bezel slot behind gate
  roundRect(ctx, gx - 2, gy - 2, gw + 4, gh + 4, rad + 2);
  ctx.fillStyle = '#141b4d';
  ctx.fill();

  // Gate brick body
  const gGrad = ctx.createLinearGradient(gx, gy, gx, gy + gh);
  gGrad.addColorStop(0, pal.light);
  gGrad.addColorStop(0.28, pal.base);
  gGrad.addColorStop(1, pal.dark);
  roundRect(ctx, gx, gy, gw, gh, rad);
  ctx.fillStyle = gGrad;
  ctx.fill();

  // Bright inner glow border when active
  ctx.lineWidth = isMatching ? 2.5 : 1.5;
  ctx.strokeStyle = isMatching
    ? `rgba(255, 255, 255, ${0.55 + pulse * 0.4})`
    : 'rgba(255, 255, 255, 0.32)';
  roundRect(ctx, gx + 1, gy + 1, gw - 2, gh - 2, Math.max(2, rad - 1));
  ctx.stroke();

  // Outward-pointing recessed white triangle chevron
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const cx = gx + gw / 2;
  const cy = gy + gh / 2;
  const arrowSize = Math.min(gw, gh) * 0.33;
  const bounce = isMatching ? pulse * 3 : 0;

  ctx.save();
  if (gate.side === 'top') ctx.translate(cx, cy - bounce);
  else if (gate.side === 'bottom') ctx.translate(cx, cy + bounce);
  else if (gate.side === 'left') ctx.translate(cx - bounce, cy);
  else ctx.translate(cx + bounce, cy);

  ctx.beginPath();
  if (gate.side === 'top') {
    ctx.moveTo(0, -arrowSize);
    ctx.lineTo(arrowSize * 1.15, arrowSize * 0.65);
    ctx.lineTo(-arrowSize * 1.15, arrowSize * 0.65);
  } else if (gate.side === 'bottom') {
    ctx.moveTo(0, arrowSize);
    ctx.lineTo(arrowSize * 1.15, -arrowSize * 0.65);
    ctx.lineTo(-arrowSize * 1.15, -arrowSize * 0.65);
  } else if (gate.side === 'left') {
    ctx.moveTo(-arrowSize, 0);
    ctx.lineTo(arrowSize * 0.65, -arrowSize * 1.15);
    ctx.lineTo(arrowSize * 0.65, arrowSize * 1.15);
  } else {
    ctx.moveTo(arrowSize, 0);
    ctx.lineTo(-arrowSize * 0.65, -arrowSize * 1.15);
    ctx.lineTo(-arrowSize * 0.65, arrowSize * 1.15);
  }
  ctx.closePath();
  ctx.fillStyle = pal.arrowOnGate;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawBrick(
  ctx: CanvasRenderingContext2D,
  block: BlockState,
  x: number,
  y: number,
  cellSize: number,
  isDragging: boolean,
  scale: number,
  now: number,
  flashAlpha: number
) {
  const pal = BRICK_COLORS[block.color];
  const inset = Math.max(2.5, cellSize * 0.045);
  const cornerR = Math.max(8, cellSize * 0.2);

  // Compute center of block for scale lift transform
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const o of block.cells) {
    if (o.dr < minR) minR = o.dr;
    if (o.dr > maxR) maxR = o.dr;
    if (o.dc < minC) minC = o.dc;
    if (o.dc > maxC) maxC = o.dc;
  }
  const cx = x + ((minC + maxC + 1) / 2) * cellSize;
  const cy = y + ((minR + maxR + 1) / 2) * cellSize;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // 1. Cast shadow
  ctx.save();
  const shadowOffY = isDragging ? 11 : 5;
  ctx.translate(0, shadowOffY);
  traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
  ctx.fillStyle = isDragging ? 'rgba(6, 10, 36, 0.45)' : 'rgba(6, 10, 36, 0.38)';
  ctx.fill();
  ctx.restore();

  // 2. Deep 3D bottom lip
  ctx.save();
  ctx.translate(0, isDragging ? 4.5 : 3.5);
  traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
  ctx.fillStyle = pal.deep;
  ctx.fill();
  ctx.restore();

  // 3. Main glossy brick body
  traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
  const bodyGrad = ctx.createLinearGradient(
    x + minC * cellSize,
    y + minR * cellSize,
    x + minC * cellSize,
    y + (maxR + 1) * cellSize
  );
  bodyGrad.addColorStop(0, pal.light);
  bodyGrad.addColorStop(0.22, pal.base);
  bodyGrad.addColorStop(0.88, pal.base);
  bodyGrad.addColorStop(1, pal.dark);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 4. Outer crisp plastic rim highlight (only exposed outer edges, zero internal seams)
  ctx.lineWidth = isDragging ? 2.4 : 1.6;
  ctx.strokeStyle = isDragging ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.34)';
  strokeBlockOuterEdges(ctx, block, x, y, cellSize, inset, cornerR);

  // 5. Raised circular LEGO studs on each cell
  const studR = cellSize * 0.255;
  for (const o of block.cells) {
    const sx = x + (o.dc + 0.5) * cellSize;
    const sy = y + (o.dr + 0.5) * cellSize;

    // Stud shadow
    ctx.beginPath();
    ctx.arc(sx, sy + cellSize * 0.036, studR * 1.03, 0, Math.PI * 2);
    ctx.fillStyle = pal.dark;
    ctx.fill();

    // Stud top cylinder
    const sg = ctx.createRadialGradient(
      sx - studR * 0.3,
      sy - studR * 0.35,
      studR * 0.08,
      sx,
      sy,
      studR
    );
    sg.addColorStop(0, pal.light);
    sg.addColorStop(0.55, pal.studTop);
    sg.addColorStop(1, pal.studRim);
    ctx.beginPath();
    ctx.arc(sx, sy, studR, 0, Math.PI * 2);
    ctx.fillStyle = sg;
    ctx.fill();

    // Specular glossy dot
    ctx.beginPath();
    ctx.arc(sx - studR * 0.28, sy - studR * 0.3, studR * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = block.color === 'white' ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.52)';
    ctx.fill();
  }

  // 6. Frost / Ice overlay shell
  if (block.ice > 0) {
    traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
    const iceGrad = ctx.createLinearGradient(
      x + minC * cellSize,
      y + minR * cellSize,
      x + (maxC + 1) * cellSize,
      y + (maxR + 1) * cellSize
    );
    iceGrad.addColorStop(0, 'rgba(218, 248, 255, 0.72)');
    iceGrad.addColorStop(0.5, 'rgba(138, 224, 255, 0.48)');
    iceGrad.addColorStop(1, 'rgba(182, 240, 255, 0.76)');
    ctx.fillStyle = iceGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.92)';
    strokeBlockOuterEdges(ctx, block, x, y, cellSize, inset, cornerR);

    // Diagonal shiny ice glint stripe
    ctx.save();
    traceBlockSilhouette(ctx, block, x, y, cellSize, inset + 2, cornerR);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.moveTo(x + minC * cellSize - 10, y + maxR * cellSize + cellSize);
    ctx.lineTo(x + minC * cellSize + cellSize * 0.55, y + minR * cellSize);
    ctx.lineTo(x + minC * cellSize + cellSize * 0.92, y + minR * cellSize);
    ctx.lineTo(x + minC * cellSize + cellSize * 0.28, y + maxR * cellSize + cellSize);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 7. Directional axis-lock embossed arrows
  if (block.axis !== 'none') {
    const bw = (maxC - minC + 1) * cellSize;
    const bh = (maxR - minR + 1) * cellSize;
    const arrowLen = Math.min(cellSize * 0.38, Math.min(bw, bh) * 0.42);
    const midX = x + ((minC + maxC + 1) / 2) * cellSize;
    const midY = y + ((minR + maxR + 1) / 2) * cellSize;
    drawAxisArrows(ctx, midX, midY, arrowLen, block.axis, block.color === 'white' || block.color === 'yellow');
  }

  // 8. Golden key icon badge
  if (block.hasKey) {
    const anchor = block.cells[0];
    const kx = x + (anchor.dc + 0.5) * cellSize;
    const ky = y + (anchor.dr + 0.5) * cellSize;
    const bob = Math.sin(now * 0.005) * 1.6;
    drawKeyIcon(ctx, kx, ky + bob, cellSize * 0.31);
  }

  // 9. Padlock icon overlay
  if (block.locked) {
    const midX = x + ((minC + maxC + 1) / 2) * cellSize;
    const midY = y + ((minR + maxR + 1) / 2) * cellSize;
    traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
    ctx.fillStyle = 'rgba(18, 22, 48, 0.32)';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(255, 220, 96, 0.85)';
    strokeBlockOuterEdges(ctx, block, x, y, cellSize, inset, cornerR);
    drawPadlockIcon(ctx, midX, midY, cellSize * 0.33);
  }

  // 10. Ice counter number badge (drawn on top so it's always super readable)
  if (block.ice > 0) {
    const midX = x + ((minC + maxC + 1) / 2) * cellSize;
    const midY = y + ((minR + maxR + 1) / 2) * cellSize;
    const br = Math.max(14, cellSize * 0.27);
    ctx.beginPath();
    ctx.arc(midX, midY, br, 0, Math.PI * 2);
    ctx.fillStyle = '#0f3f7a';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#d9f6ff';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(br * 1.25)}px -apple-system, BlinkMacSystemFont, "Rounded Mplus 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(block.ice), midX, midY + 1);
  }

  // 11. Unfreeze / unlock white sparkle flash
  if (flashAlpha > 0) {
    traceBlockSilhouette(ctx, block, x, y, cellSize, inset, cornerR);
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha * 0.78})`;
    ctx.fill();
  }

  ctx.restore();
}

function drawAxisArrows(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  axis: 'h' | 'v',
  darkStroke: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (axis === 'v') ctx.rotate(Math.PI / 2);

  // Dark pill backing for instant clarity
  ctx.fillStyle = darkStroke ? 'rgba(20, 28, 60, 0.26)' : 'rgba(0, 0, 0, 0.34)';
  roundRect(ctx, -len * 1.18, -len * 0.56, len * 2.36, len * 1.12, len * 0.56);
  ctx.fill();

  const w = len * 0.92;
  const tip = len * 0.44;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  // Left arrowhead + bar + right arrowhead
  ctx.moveTo(-w, 0);
  ctx.lineTo(-w + tip, -tip * 0.85);
  ctx.lineTo(-w + tip, -tip * 0.28);
  ctx.lineTo(w - tip, -tip * 0.28);
  ctx.lineTo(w - tip, -tip * 0.85);
  ctx.lineTo(w, 0);
  ctx.lineTo(w - tip, tip * 0.85);
  ctx.lineTo(w - tip, tip * 0.28);
  ctx.lineTo(-w + tip, tip * 0.28);
  ctx.lineTo(-w + tip, tip * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawKeyIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  // Shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  ctx.fillStyle = '#ffe159';
  ctx.strokeStyle = '#9c5d00';
  ctx.lineWidth = Math.max(1.8, size * 0.14);

  // Key shaft + teeth
  ctx.beginPath();
  ctx.rect(-size * 0.05, -size * 0.16, size * 0.98, size * 0.32);
  ctx.rect(size * 0.56, size * 0.12, size * 0.22, size * 0.36);
  ctx.rect(size * 0.28, size * 0.12, size * 0.18, size * 0.26);
  ctx.fill();
  ctx.stroke();

  // Key ring head
  ctx.beginPath();
  ctx.arc(-size * 0.38, 0, size * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.beginPath();
  ctx.arc(-size * 0.38, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#9c5d00';
  ctx.fill();
  ctx.restore();
}

function drawPadlockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  // Shackle arc
  ctx.beginPath();
  ctx.arc(0, -size * 0.25, size * 0.42, Math.PI, 0, false);
  ctx.lineWidth = Math.max(4, size * 0.26);
  ctx.strokeStyle = '#d7e2f5';
  ctx.stroke();
  ctx.lineWidth = Math.max(1.4, size * 0.07);
  ctx.strokeStyle = '#536280';
  ctx.stroke();

  // Body
  const bw = size * 1.15;
  const bh = size * 0.92;
  const lg = ctx.createLinearGradient(-bw / 2, -size * 0.18, bw / 2, bh);
  lg.addColorStop(0, '#ffef85');
  lg.addColorStop(0.45, '#ffc928');
  lg.addColorStop(1, '#c77f00');
  roundRect(ctx, -bw / 2, -size * 0.18, bw, bh, size * 0.22);
  ctx.fillStyle = lg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7a4900';
  ctx.stroke();

  // Keyhole
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#472a00';
  ctx.beginPath();
  ctx.arc(0, size * 0.18, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-size * 0.08, size * 0.2);
  ctx.lineTo(size * 0.08, size * 0.2);
  ctx.lineTo(size * 0.12, size * 0.52);
  ctx.lineTo(-size * 0.12, size * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHintOverlay(
  ctx: CanvasRenderingContext2D,
  hint: SolverStep,
  state: GameState,
  metrics: BoardMetrics,
  now: number,
  hintStartTime: number
) {
  const block = state.blocks.find((b) => b.id === hint.blockId);
  if (!block) return;

  const { originX, originY, cellSize } = metrics;
  const pulse = 0.5 + 0.5 * Math.sin((now - hintStartTime) * 0.008);

  // 1. Pulsing golden outline around hinted block
  ctx.save();
  ctx.strokeStyle = `rgba(255, 240, 102, ${0.6 + pulse * 0.4})`;
  ctx.lineWidth = 4.5 + pulse * 2;
  ctx.shadowColor = '#ffd83d';
  ctx.shadowBlur = 16;
  strokeBlockOuterEdges(
    ctx,
    block,
    originX + block.col * cellSize,
    originY + block.row * cellSize,
    cellSize,
    1.5,
    Math.max(8, cellSize * 0.2)
  );
  ctx.restore();

  // 2. Compute block center offset
  let sumR = 0;
  let sumC = 0;
  for (const o of block.cells) {
    sumR += o.dr;
    sumC += o.dc;
  }
  const offR = sumR / block.cells.length + 0.5;
  const offC = sumC / block.cells.length + 0.5;

  const pts = hint.path.map((p) => ({
    x: originX + (p.col + offC) * cellSize,
    y: originY + (p.row + offR) * cellSize,
  }));

  // Extend arrow into exit gate for clear steps
  if (hint.type === 'clear') {
    const gate = state.gates.find((g) => g.id === hint.gateId);
    if (gate) {
      const last = pts[pts.length - 1];
      if (gate.side === 'top')
        pts.push({ x: last.x, y: originY + gate.row * cellSize - metrics.framePad * 0.45 });
      else if (gate.side === 'bottom')
        pts.push({ x: last.x, y: originY + (gate.row + 1) * cellSize + metrics.framePad * 0.45 });
      else if (gate.side === 'left')
        pts.push({ x: originX + gate.col * cellSize - metrics.framePad * 0.45, y: last.y });
      else
        pts.push({ x: originX + (gate.col + 1) * cellSize + metrics.framePad * 0.45, y: last.y });
    }
  }

  if (pts.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(20, 26, 70, 0.5)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    ctx.strokeStyle = '#fff173';
    ctx.lineWidth = 5.5;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -((now - hintStartTime) * 0.045);
    ctx.shadowColor = '#ffd22b';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw arrowhead at end
    const p1 = pts[pts.length - 2];
    const p2 = pts[pts.length - 1];
    const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    ctx.translate(p2.x, p2.y);
    ctx.rotate(ang);
    ctx.fillStyle = '#fff173';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;

    if (p.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(0, -p.size * 0.7);
      ctx.lineTo(p.size * 0.55, p.size * 0.1);
      ctx.lineTo(-p.size * 0.1, p.size * 0.65);
      ctx.lineTo(-p.size * 0.55, -p.size * 0.1);
      ctx.closePath();
      ctx.fill();
    } else {
      roundRect(ctx, -p.size / 2, -p.size / 2, p.size, p.size, Math.max(2, p.size * 0.22));
      ctx.fill();
    }
    ctx.restore();
  }
}

export function renderScene(ctx: CanvasRenderingContext2D, data: RenderContextData) {
  const { state, metrics, drag, blasts, particles, flyingKeys, shakes, hint, hintStartTime, now, flashBlocks } =
    data;
  ctx.clearRect(0, 0, metrics.canvasW, metrics.canvasH);

  // 1. Raised plastic tray & checkerboard grid
  drawPlayableBoard(ctx, data);

  // 2. Highlighted matching gates when dragging a block
  let activeColor: BlockColor | null = null;
  if (drag) {
    const b = state.blocks.find((x) => x.id === drag.blockId);
    if (b) activeColor = b.color;
  }
  for (const g of state.gates) {
    drawGate(ctx, g, metrics, activeColor, now);
  }

  // 3. Blasting-out blocks (clipped nicely as they slide into their gate!)
  for (const blast of blasts) {
    const t = Math.min(1, (now - blast.startTime) / blast.duration);
    const eased = t * t; // accelerate into gate
    const dist = metrics.cellSize * 2.2 * eased;
    let dx = 0;
    let dy = 0;
    if (blast.gate.side === 'top') dy = -dist;
    else if (blast.gate.side === 'bottom') dy = dist;
    else if (blast.gate.side === 'left') dx = -dist;
    else dx = dist;

    ctx.save();
    // Clip to interior board edge on the gate side so it looks shredded into the slot
    const { originX, originY, boardPxW, boardPxH, cellSize } = metrics;
    const clipX = blast.gate.side === 'left' ? originX + blast.gate.col * cellSize : originX - 8;
    const clipY = blast.gate.side === 'top' ? originY + blast.gate.row * cellSize : originY - 8;
    const clipRight =
      blast.gate.side === 'right' ? originX + (blast.gate.col + 1) * cellSize : originX + boardPxW + 8;
    const clipBottom =
      blast.gate.side === 'bottom' ? originY + (blast.gate.row + 1) * cellSize : originY + boardPxH + 8;
    ctx.beginPath();
    ctx.rect(clipX, clipY, Math.max(0, clipRight - clipX), Math.max(0, clipBottom - clipY));
    ctx.clip();

    drawBrick(
      ctx,
      blast.block,
      originX + blast.startCol * cellSize + dx,
      originY + blast.startRow * cellSize + dy,
      cellSize,
      false,
      1,
      now,
      0
    );
    ctx.restore();
  }

  // 4. Static (non-dragged) blocks
  for (const b of state.blocks) {
    if (drag && b.id === drag.blockId) continue;

    let shakeX = 0;
    const sh = shakes.find((s) => s.blockId === b.id);
    if (sh) {
      const p = (now - sh.startTime) / sh.duration;
      if (p < 1) {
        shakeX = Math.sin(p * Math.PI * 5) * (1 - p) * 7;
      }
    }

    let flashAlpha = 0;
    const ft = flashBlocks.get(b.id);
    if (ft !== undefined) {
      const p = (now - ft) / 420;
      if (p < 1) flashAlpha = 1 - p;
    }

    drawBrick(
      ctx,
      b,
      metrics.originX + b.col * metrics.cellSize + shakeX,
      metrics.originY + b.row * metrics.cellSize,
      metrics.cellSize,
      false,
      1,
      now,
      flashAlpha
    );
  }

  // 5. Golden Hint trail overlay
  if (hint && !drag) {
    drawHintOverlay(ctx, hint, state, metrics, now, hintStartTime);
  }

  // 6. Active dragged block drawn on top with slight lift scale
  if (drag) {
    const b = state.blocks.find((x) => x.id === drag.blockId);
    if (b) {
      drawBrick(
        ctx,
        b,
        metrics.originX + drag.col * metrics.cellSize,
        metrics.originY + drag.row * metrics.cellSize,
        metrics.cellSize,
        true,
        drag.scale,
        now,
        0
      );
    }
  }

  // 7. Flying golden keys unlocking padlocks
  for (const fk of flyingKeys) {
    const t = Math.min(1, (now - fk.startTime) / fk.duration);
    const e = 1 - Math.pow(1 - t, 3);
    const x = fk.startX + (fk.endX - fk.startX) * e;
    const arc = Math.sin(t * Math.PI) * -70;
    const y = fk.startY + (fk.endY - fk.startY) * e + arc;
    drawKeyIcon(ctx, x, y, metrics.cellSize * (0.34 + 0.14 * Math.sin(t * Math.PI)));
  }

  // 8. Particles & confetti
  drawParticles(ctx, particles);
}
