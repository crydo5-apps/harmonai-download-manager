import { useEffect, useRef } from 'react';
import { formatSpeed } from '../utils/format';

export type VisualizerMode = 'terrain' | 'orbital';

interface WireframeTerrainCanvasProps {
  mode: VisualizerMode;
  speedHistory: number[];
  currentSpeedBps: number;
  activeCount: number;
  queuedCount: number;
  connectionsPerDownload: number;
}

export function WireframeTerrainCanvas({
  mode,
  speedHistory,
  currentSpeedBps,
  activeCount,
  queuedCount,
  connectionsPerDownload,
}: WireframeTerrainCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const metricsRef = useRef({
    speedHistory,
    currentSpeedBps,
    activeCount,
    queuedCount,
    connectionsPerDownload,
  });

  useEffect(() => {
    metricsRef.current = {
      speedHistory,
      currentSpeedBps,
      activeCount,
      queuedCount,
      connectionsPerDownload,
    };
  }, [speedHistory, currentSpeedBps, activeCount, queuedCount, connectionsPerDownload]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let phase = 0;

    const render = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const {
        speedHistory: history,
        currentSpeedBps: speed,
        activeCount: active,
      } = metricsRef.current;

      const peak = Math.max(64 * 1024, ...history, speed);
      const energy = active > 0 ? Math.min(1.4, 0.45 + (speed / peak) * 0.95) : 0.35;

      if (!prefersReduced) {
        phase += active > 0 ? 0.022 + (speed / peak) * 0.025 : 0.008;
      }

      if (mode === 'terrain') {
        drawWireframeTerrain(ctx, width, height, phase, history, peak, energy);
      } else {
        drawOrbitalCore(ctx, width, height, phase, active, energy);
      }

      if (!prefersReduced) {
        animId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [mode]);

  const peakSpeed = Math.max(0, ...speedHistory, currentSpeedBps);

  return (
    <div className="relative w-full h-[225px] rounded-xl bg-[#020A17]/80 border border-[#00D5FF]/15 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        aria-label={
          mode === 'terrain'
            ? '3D Wireframe Throughput Mesh'
            : 'Orbital Network Core Telemetry'
        }
      />

      {/* Precision HUD telemetry callouts matching ref1 */}
      <div className="pointer-events-none absolute top-3 left-4 right-4 flex items-start justify-between text-[11px] font-mono tabular-nums">
        <div className="space-y-0.5">
          <div className="text-[#9AAFC8]">Peak Bandwidth</div>
          <div className="text-[#12E6C8] font-semibold">{formatSpeed(peakSpeed)}</div>
        </div>
        <div className="text-center space-y-0.5">
          <div className="text-[#9AAFC8]">Parallel Segments</div>
          <div className="text-[#00D5FF] font-semibold">
            {activeCount > 0 ? `${activeCount * connectionsPerDownload} threads` : 'Standby'}
          </div>
        </div>
        <div className="text-right space-y-0.5">
          <div className="text-[#9AAFC8]">Queue Depth</div>
          <div className="text-[#F5F8FF] font-semibold">{queuedCount} waiting</div>
        </div>
      </div>
    </div>
  );
}

function drawWireframeTerrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: number,
  history: number[],
  peak: number,
  energy: number
) {
  const rows = 20;
  const cols = 44;
  const baseBottom = height * 0.94;
  const horizonY = height * 0.34;

  // Ambient cyan glow underneath terrain
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.72,
    10,
    width * 0.5,
    height * 0.72,
    width * 0.55
  );
  bgGrad.addColorStop(0, 'rgba(18, 230, 200, 0.14)');
  bgGrad.addColorStop(0.55, 'rgba(8, 123, 255, 0.06)');
  bgGrad.addColorStop(1, 'rgba(2, 8, 19, 0)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const grid: Array<Array<{ x: number; y: number }>> = [];

  for (let r = 0; r < rows; r++) {
    const rowT = r / (rows - 1); // 0 = back, 1 = front
    const yBase = horizonY + rowT * (baseBottom - horizonY);
    const spread = 0.72 + rowT * 0.34;
    const rowPts: Array<{ x: number; y: number }> = [];

    for (let c = 0; c < cols; c++) {
      const colT = c / (cols - 1);
      const x = width * 0.5 + (colT - 0.5) * width * spread;

      // Sample real speed history across x-axis
      const histIdx = Math.min(history.length - 1, Math.floor(colT * (history.length - 1)));
      const histNorm = history.length > 0 ? (history[histIdx] || 0) / peak : 0;

      const wave1 = Math.sin(colT * 7.2 + phase + r * 0.28) * 14 * energy;
      const wave2 = Math.cos(colT * 13.5 - phase * 1.2 + r * 0.42) * 8 * energy;
      const ridge = Math.sin(colT * Math.PI) * (20 + histNorm * 42) * (0.45 + rowT * 0.55);

      const elevation = Math.max(0, ridge + wave1 + wave2) * (0.55 + rowT * 0.45);
      rowPts.push({ x, y: yBase - elevation });
    }
    grid.push(rowPts);
  }

  // Draw horizontal ridge lines
  for (let r = 0; r < rows; r++) {
    const rowT = r / (rows - 1);
    const pts = grid[r];
    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      if (c === 0) ctx.moveTo(pts[c].x, pts[c].y);
      else ctx.lineTo(pts[c].x, pts[c].y);
    }
    ctx.strokeStyle =
      r > rows - 5
        ? `rgba(0, 213, 255, ${(0.28 + rowT * 0.45).toFixed(2)})`
        : `rgba(18, 230, 200, ${(0.12 + rowT * 0.38).toFixed(2)})`;
    ctx.lineWidth = r > rows - 4 ? 1.25 : 0.85;
    ctx.stroke();
  }

  // Draw subtle vertical mesh ribs
  ctx.strokeStyle = 'rgba(0, 213, 255, 0.11)';
  ctx.lineWidth = 0.7;
  for (let c = 0; c < cols; c += 2) {
    ctx.beginPath();
    for (let r = 0; r < rows; r++) {
      const p = grid[r][c];
      if (r === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}

function drawOrbitalCore(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: number,
  activeCount: number,
  energy: number
) {
  const cx = width * 0.5;
  const cy = height * 0.56;
  const radius = Math.min(width, height) * 0.27;

  // Radial orbital glow
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * 2.2);
  glow.addColorStop(0, 'rgba(0, 213, 255, 0.36)');
  glow.addColorStop(0.45, 'rgba(8, 123, 255, 0.14)');
  glow.addColorStop(1, 'rgba(2, 8, 19, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer orbital platform rings (inspired by ref3)
  for (let i = 0; i < 3; i++) {
    const rx = radius * (1.45 + i * 0.38);
    const ry = rx * 0.32;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 16, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle =
      i === 0 ? 'rgba(0, 213, 255, 0.45)' : 'rgba(8, 123, 255, 0.22)';
    ctx.lineWidth = i === 0 ? 1.5 : 1;
    ctx.stroke();
  }

  // 4 Orbital beam pylons around the core
  const pylonCount = 4;
  for (let p = 0; p < pylonCount; p++) {
    const angle = phase * 0.6 + (p * Math.PI * 2) / pylonCount;
    const px = cx + Math.cos(angle) * radius * 1.9;
    const py = cy + 16 + Math.sin(angle) * radius * 0.55;

    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - 52 * energy);
    ctx.strokeStyle = 'rgba(0, 213, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py - 52 * energy, 3, 0, Math.PI * 2);
    ctx.fillStyle = activeCount > 0 ? '#12E6C8' : '#00D5FF';
    ctx.fill();
  }

  // 3D Projected Wireframe Sphere
  const latLines = 8;
  const lonLines = 12;
  ctx.strokeStyle = 'rgba(0, 213, 255, 0.42)';
  ctx.lineWidth = 0.9;

  for (let i = 1; i < latLines; i++) {
    const lat = (i / latLines) * Math.PI - Math.PI / 2;
    const rLat = Math.cos(lat) * radius;
    const yLat = cy + Math.sin(lat) * radius;
    ctx.beginPath();
    ctx.ellipse(cx, yLat, rLat, rLat * 0.26, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let j = 0; j < lonLines; j++) {
    const lon = (j / lonLines) * Math.PI + phase * 0.5;
    const rx = Math.abs(Math.cos(lon)) * radius;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, rx), radius, 0, 0, Math.PI * 2);
    ctx.strokeStyle =
      j % 3 === 0 ? 'rgba(133, 62, 255, 0.35)' : 'rgba(0, 213, 255, 0.28)';
    ctx.stroke();
  }

  // Crisp sphere rim
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0, 213, 255, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
