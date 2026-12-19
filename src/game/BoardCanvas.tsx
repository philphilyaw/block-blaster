import React, { useEffect, useRef } from 'react';
import {
  buildOccupancy,
  canPlaceBlock,
  findMatchingExitGate,
  isBlockMovable,
} from '../engine/rules';
import type {
  BlockState,
  ClearResult,
  GameState,
  GateDef,
  SolverStep,
} from '../engine/types';
import { BRICK_COLORS } from './colors';
import {
  computeBoardMetrics,
  renderScene,
  type BlastAnimation,
  type BoardMetrics,
  type DragVisual,
  type FlyingKey,
  type Particle,
  type ShakeEffect,
} from './renderer';
import {
  playBlast,
  playBlocked,
  playIceCrack,
  playKeyUnlock,
  playPickup,
  playSlideTick,
  unlockAudio,
} from './sound';

interface BoardCanvasProps {
  gameState: GameState;
  hint: SolverStep | null;
  hintToken: number;
  celebrationToken: number;
  onMove: (blockId: string, toRow: number, toCol: number) => void;
  onClear: (blockId: string, gateId: string) => ClearResult;
  onFirstInteract?: () => void;
}

interface ActiveDrag {
  pointerId: number;
  blockId: string;
  startBlockRow: number;
  startBlockCol: number;
  grabOffsetX: number; // pointer - block top-left in px
  grabOffsetY: number;
  curRow: number; // fractional grid row
  curCol: number; // fractional grid col
  lastIntRow: number;
  lastIntCol: number;
  occ: Int16Array;
}

const EPS = 0.02;

function canOccupyFractional(
  state: GameState,
  block: BlockState,
  row: number,
  col: number,
  occ: Int16Array
): boolean {
  const minR = Math.floor(row + EPS);
  const maxR = Math.ceil(row - EPS);
  const minC = Math.floor(col + EPS);
  const maxC = Math.ceil(col - EPS);

  for (let br = minR; br <= maxR; br++) {
    for (let bc = minC; bc <= maxC; bc++) {
      for (const o of block.cells) {
        const cr = br + o.dr;
        const cc = bc + o.dc;
        if (cr < 0 || cr >= state.height || cc < 0 || cc >= state.width) return false;
        if (!state.cells[cr][cc]) return false;
        if (occ[cr * state.width + cc] !== -1) return false;
      }
    }
  }
  return true;
}

function getGateCenterPx(gate: GateDef, metrics: BoardMetrics): { x: number; y: number } {
  const { originX, originY, cellSize } = metrics;
  if (gate.side === 'top') {
    return {
      x: originX + (gate.col + gate.length / 2) * cellSize,
      y: originY + gate.row * cellSize - 6,
    };
  }
  if (gate.side === 'bottom') {
    return {
      x: originX + (gate.col + gate.length / 2) * cellSize,
      y: originY + (gate.row + 1) * cellSize + 6,
    };
  }
  if (gate.side === 'left') {
    return {
      x: originX + gate.col * cellSize - 6,
      y: originY + (gate.row + gate.length / 2) * cellSize,
    };
  }
  return {
    x: originX + (gate.col + 1) * cellSize + 6,
    y: originY + (gate.row + gate.length / 2) * cellSize,
  };
}

function getBlockCenterPx(
  block: BlockState,
  row: number,
  col: number,
  metrics: BoardMetrics
): { x: number; y: number } {
  let sr = 0;
  let sc = 0;
  for (const o of block.cells) {
    sr += o.dr;
    sc += o.dc;
  }
  return {
    x: metrics.originX + (col + sr * 0 + sc / block.cells.length + 0.5) * metrics.cellSize,
    y: metrics.originY + (row + sr / block.cells.length + 0.5) * metrics.cellSize,
  };
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  gameState,
  hint,
  hintToken,
  celebrationToken,
  onMove,
  onClear,
  onFirstInteract,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef<GameState>(gameState);
  stateRef.current = gameState;

  const hintRef = useRef<SolverStep | null>(hint);
  hintRef.current = hint;
  const hintStartRef = useRef<number>(performance.now());

  const dragRef = useRef<ActiveDrag | null>(null);
  const metricsRef = useRef<BoardMetrics>(computeBoardMetrics(400, 400, gameState.width, gameState.height));
  const blastsRef = useRef<BlastAnimation[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const flyingKeysRef = useRef<FlyingKey[]>([]);
  const shakesRef = useRef<ShakeEffect[]>([]);
  const flashBlocksRef = useRef<Map<string, number>>(new Map());
  const dprRef = useRef<number>(1);
  const lastFrameRef = useRef<number>(performance.now());

  useEffect(() => {
    hintStartRef.current = performance.now();
  }, [hintToken]);

  // Spawn joyful full-board confetti shower on win
  useEffect(() => {
    if (celebrationToken === 0) return;
    const m = metricsRef.current;
    const palette = Object.values(BRICK_COLORS).map((p) => p.particle);
    for (let i = 0; i < 65; i++) {
      const x = m.originX + Math.random() * m.boardPxW;
      const y = m.originY + m.boardPxH * 0.25 + (Math.random() - 0.5) * 80;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const speed = 220 + Math.random() * 340;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 7 + Math.random() * 8,
        color: palette[i % palette.length],
        alpha: 1,
        life: 0,
        maxLife: 1.2 + Math.random() * 0.7,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
        shape: Math.random() < 0.35 ? 'circle' : 'rect',
      });
    }
  }, [celebrationToken]);

  const spawnBlastParticles = (block: BlockState, gate: GateDef) => {
    const m = metricsRef.current;
    const gp = getGateCenterPx(gate, m);
    const pal = BRICK_COLORS[block.color];
    for (let i = 0; i < 28; i++) {
      const spread = (Math.random() - 0.5) * m.cellSize * 0.9 * gate.length;
      const px =
        gate.side === 'top' || gate.side === 'bottom' ? gp.x + spread : gp.x;
      const py =
        gate.side === 'left' || gate.side === 'right' ? gp.y + spread : gp.y;
      const speed = 130 + Math.random() * 260;
      let vx = (Math.random() - 0.5) * 200;
      let vy = (Math.random() - 0.5) * 200;
      if (gate.side === 'top') vy = -speed;
      else if (gate.side === 'bottom') vy = speed;
      else if (gate.side === 'left') vx = -speed;
      else vx = speed;

      particlesRef.current.push({
        x: px,
        y: py,
        vx,
        vy,
        size: 6 + Math.random() * 8,
        color: i % 5 === 0 ? pal.light : pal.particle,
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.38,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        shape: Math.random() < 0.3 ? 'circle' : 'rect',
      });
    }
  };

  const spawnIceShatter = (block: BlockState) => {
    const m = metricsRef.current;
    const center = getBlockCenterPx(block, block.row, block.col, m);
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 190;
      particlesRef.current.push({
        x: center.x + (Math.random() - 0.5) * m.cellSize * 0.6,
        y: center.y + (Math.random() - 0.5) * m.cellSize * 0.6,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
        size: 7 + Math.random() * 7,
        color: i % 2 === 0 ? '#e6fbff' : '#8ce4ff',
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.3,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 16,
        shape: 'shard',
      });
    }
  };

  const triggerClear = (
    block: BlockState,
    gate: GateDef,
    startRow: number,
    startCol: number
  ) => {
    const now = performance.now();
    blastsRef.current.push({
      id: `${block.id}-${now}`,
      block: { ...block },
      gate,
      startRow,
      startCol,
      startTime: now,
      duration: 210,
    });
    spawnBlastParticles(block, gate);
    playBlast();

    const prevState = stateRef.current;
    const result = onClear(block.id, gate.id);
    const m = metricsRef.current;

    // Ice crack flash & shatter
    if (result.unfrozenIds.length > 0) {
      playIceCrack();
      for (const uid of result.unfrozenIds) {
        const ub = prevState.blocks.find((b) => b.id === uid);
        if (ub) {
          spawnIceShatter(ub);
          flashBlocksRef.current.set(uid, now);
        }
      }
    }

    // Flying golden key arc to unlocked padlocks
    if (result.unlockedIds.length > 0) {
      playKeyUnlock();
      const startPt = getGateCenterPx(gate, m);
      for (const lid of result.unlockedIds) {
        const lb = prevState.blocks.find((b) => b.id === lid);
        if (lb) {
          const endPt = getBlockCenterPx(lb, lb.row, lb.col, m);
          flyingKeysRef.current.push({
            startX: startPt.x,
            startY: startPt.y,
            endX: endPt.x,
            endY: endPt.y,
            startTime: now,
            duration: 420,
          });
          setTimeout(() => {
            flashBlocksRef.current.set(lid, performance.now());
          }, 380);
        }
      }
    }
  };

  // Resize observer for crisp HiDPI rendering
  useEffect(() => {
    const updateSize = () => {
      const wrap = containerRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dprRef.current = dpr;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      const st = stateRef.current;
      metricsRef.current = computeBoardMetrics(rect.width, rect.height, st.width, st.height);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', updateSize);
    };
  }, [gameState.width, gameState.height]);

  // Main 60fps animation loop
  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // Prune finished blast animations
          blastsRef.current = blastsRef.current.filter((b) => now - b.startTime < b.duration);
          // Prune finished shakes
          shakesRef.current = shakesRef.current.filter((s) => now - s.startTime < s.duration);
          // Prune finished flying keys
          flyingKeysRef.current = flyingKeysRef.current.filter((k) => now - k.startTime < k.duration);
          // Prune finished flashes
          for (const [id, st] of flashBlocksRef.current) {
            if (now - st > 440) flashBlocksRef.current.delete(id);
          }

          // Update particles with playful gravity
          const nextParticles: Particle[] = [];
          for (const p of particlesRef.current) {
            p.life += dt;
            if (p.life >= p.maxLife) continue;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 460 * dt; // gravity
            p.vx *= 0.985;
            p.rotation += p.vRot * dt;
            p.alpha = 1 - p.life / p.maxLife;
            nextParticles.push(p);
          }
          particlesRef.current = nextParticles;

          const drag = dragRef.current;
          const dragVisual: DragVisual | null = drag
            ? {
                blockId: drag.blockId,
                row: drag.curRow,
                col: drag.curCol,
                scale: 1.045,
              }
            : null;

          ctx.save();
          ctx.setTransform(dprRef.current, 0, 0, dprRef.current, 0, 0);
          renderScene(ctx, {
            state: stateRef.current,
            metrics: metricsRef.current,
            now,
            drag: dragVisual,
            blasts: blastsRef.current,
            particles: particlesRef.current,
            flyingKeys: flyingKeysRef.current,
            shakes: shakesRef.current,
            hint: hintRef.current,
            hintStartTime: hintStartRef.current,
            flashBlocks: flashBlocksRef.current,
          });
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    lastFrameRef.current = performance.now();
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const hitTestBlock = (clientX: number, clientY: number): { block: BlockState; px: number; py: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const m = metricsRef.current;
    const st = stateRef.current;

    const col = Math.floor((px - m.originX) / m.cellSize);
    const row = Math.floor((py - m.originY) / m.cellSize);
    if (row < 0 || row >= st.height || col < 0 || col >= st.width) return null;

    for (const b of st.blocks) {
      for (const o of b.cells) {
        if (b.row + o.dr === row && b.col + o.dc === col) {
          return { block: b, px, py };
        }
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    unlockAudio();
    if (dragRef.current) return;
    const hit = hitTestBlock(e.clientX, e.clientY);
    if (!hit) return;

    const { block, px, py } = hit;
    if (!isBlockMovable(block)) {
      shakesRef.current.push({
        blockId: block.id,
        startTime: performance.now(),
        duration: 280,
      });
      playBlocked();
      return;
    }

    onFirstInteract?.();
    const m = metricsRef.current;
    const blockPxX = m.originX + block.col * m.cellSize;
    const blockPxY = m.originY + block.row * m.cellSize;

    dragRef.current = {
      pointerId: e.pointerId,
      blockId: block.id,
      startBlockRow: block.row,
      startBlockCol: block.col,
      grabOffsetX: px - blockPxX,
      grabOffsetY: py - blockPxY,
      curRow: block.row,
      curCol: block.col,
      lastIntRow: block.row,
      lastIntCol: block.col,
      occ: buildOccupancy(stateRef.current, block.id),
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    playPickup();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const m = metricsRef.current;
    const st = stateRef.current;
    const block = st.blocks.find((b) => b.id === drag.blockId);
    if (!block) {
      dragRef.current = null;
      return;
    }

    const desiredCol = (px - drag.grabOffsetX - m.originX) / m.cellSize;
    const desiredRow = (py - drag.grabOffsetY - m.originY) / m.cellSize;

    // Enforce axis lock smoothly
    const targetCol = block.axis === 'v' ? drag.startBlockCol : desiredCol;
    const targetRow = block.axis === 'h' ? drag.startBlockRow : desiredRow;

    // Sub-stepped axis-separated movement with gentle 0.35-cell corner assist
    const maxDelta = Math.max(Math.abs(targetCol - drag.curCol), Math.abs(targetRow - drag.curRow));
    const steps = Math.max(1, Math.min(28, Math.ceil(maxDelta / 0.08)));

    let curR = drag.curRow;
    let curC = drag.curCol;

    for (let s = 1; s <= steps; s++) {
      const stepR = curR + (targetRow - curR) / (steps - s + 1);
      const stepC = curC + (targetCol - curC) / (steps - s + 1);

      // Move X
      if (block.axis !== 'v' && Math.abs(stepC - curC) > 0.0001) {
        if (canOccupyFractional(st, block, curR, stepC, drag.occ)) {
          curC = stepC;
        } else {
          // Gentle corner-assist snap on Y if within 0.35 cell of integer row
          const snapR = Math.round(curR);
          if (
            Math.abs(curR - snapR) <= 0.35 &&
            canOccupyFractional(st, block, snapR, curC, drag.occ) &&
            canOccupyFractional(st, block, snapR, stepC, drag.occ)
          ) {
            curR = snapR;
            curC = stepC;
          }
        }
      }

      // Move Y
      if (block.axis !== 'h' && Math.abs(stepR - curR) > 0.0001) {
        if (canOccupyFractional(st, block, stepR, curC, drag.occ)) {
          curR = stepR;
        } else {
          // Gentle corner-assist snap on X if within 0.35 cell of integer col
          const snapC = Math.round(curC);
          if (
            Math.abs(curC - snapC) <= 0.35 &&
            canOccupyFractional(st, block, curR, snapC, drag.occ) &&
            canOccupyFractional(st, block, stepR, snapC, drag.occ)
          ) {
            curC = snapC;
            curR = stepR;
          }
        }
      }
    }

    drag.curRow = curR;
    drag.curCol = curC;

    // Tactile slide click tick when crossing integer grid cells
    const nearR = Math.round(curR);
    const nearC = Math.round(curC);
    if (nearR !== drag.lastIntRow || nearC !== drag.lastIntCol) {
      drag.lastIntRow = nearR;
      drag.lastIntCol = nearC;
      playSlideTick();
    }

    // Check immediate gate suction when player pulls ≥ 0.22 cell toward matching gate!
    if (canPlaceBlock(st, block.id, nearR, nearC, drag.occ)) {
      const gate = findMatchingExitGate(st, block.id, nearR, nearC, drag.occ);
      if (gate) {
        const pullOut =
          (gate.side === 'top' && targetRow < nearR - 0.22) ||
          (gate.side === 'bottom' && targetRow > nearR + 0.22) ||
          (gate.side === 'left' && targetCol < nearC - 0.22) ||
          (gate.side === 'right' && targetCol > nearC + 0.22);
        if (pullOut) {
          dragRef.current = null;
          triggerClear(block, gate, nearR, nearC);
        }
      }
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;

    const st = stateRef.current;
    const block = st.blocks.find((b) => b.id === drag.blockId);
    if (!block) return;

    const snapR = Math.round(drag.curRow);
    const snapC = Math.round(drag.curCol);

    const finalR = canPlaceBlock(st, block.id, snapR, snapC, drag.occ)
      ? snapR
      : drag.startBlockRow;
    const finalC = canPlaceBlock(st, block.id, snapR, snapC, drag.occ)
      ? snapC
      : drag.startBlockCol;

    // Auto-blast if dropped aligned against a matching exit gate
    const gate = findMatchingExitGate(st, block.id, finalR, finalC, drag.occ);
    if (gate) {
      triggerClear(block, gate, finalR, finalC);
      return;
    }

    if (finalR !== drag.startBlockRow || finalC !== drag.startBlockCol) {
      onMove(block.id, finalR, finalC);
    }
  };

  return (
    <div ref={containerRef} className="board-wrap">
      <canvas
        ref={canvasRef}
        className="board-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      />
    </div>
  );
};
