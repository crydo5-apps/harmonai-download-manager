import { formatBytes, formatSpeed } from '../utils/format';

interface HudCircularGaugesProps {
  currentSpeedBps: number;
  peakSpeedBps: number;
  activeCount: number;
  maxSimultaneous: number;
  overallProgressPct: number;
  freeBytes: number;
  totalDiskBytes: number;
  completedCount: number;
}

function DialRing({
  size,
  strokeWidth,
  percent,
  colorStart,
  colorEnd,
  showNeedle = false,
  ticks = 24,
}: {
  size: number;
  strokeWidth: number;
  percent: number;
  colorStart: string;
  colorEnd: string;
  showNeedle?: boolean;
  ticks?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth * 2) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  // 270-degree sweep starting from 135deg
  const arcFraction = 0.75;
  const maxArc = circumference * arcFraction;
  const filledArc = (clamped / 100) * maxArc;
  const gradId = `dial-grad-${size}-${colorStart.replace('#', '')}`;

  // Needle angle from 135deg to 405deg
  const needleDeg = 135 + (clamped / 100) * 270;
  const needleRad = (needleDeg * Math.PI) / 180;
  const needleLen = r - 10;
  const nx = cx + Math.cos(needleRad) * needleLen;
  const ny = cy + Math.sin(needleRad) * needleLen;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={colorStart} />
          <stop offset="100%" stopColor={colorEnd} />
        </linearGradient>
      </defs>

      {/* Radial tick marks */}
      {Array.from({ length: ticks }).map((_, idx) => {
        const angleDeg = 135 + (idx / (ticks - 1)) * 270;
        const rad = (angleDeg * Math.PI) / 180;
        const outerR = r + strokeWidth * 0.55;
        const innerR = outerR - (idx % 4 === 0 ? 5 : 2.5);
        return (
          <line
            key={idx}
            x1={cx + Math.cos(rad) * innerR}
            y1={cy + Math.sin(rad) * innerR}
            x2={cx + Math.cos(rad) * outerR}
            y2={cy + Math.sin(rad) * outerR}
            stroke={idx / (ticks - 1) <= clamped / 100 ? 'rgba(0, 213, 255, 0.7)' : 'rgba(154, 175, 200, 0.22)'}
            strokeWidth={idx % 4 === 0 ? 1.5 : 1}
          />
        );
      })}

      {/* Track arc */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="rgba(154, 175, 200, 0.12)"
        strokeWidth={strokeWidth}
        strokeDasharray={`${maxArc} ${circumference}`}
        strokeLinecap="round"
        transform={`rotate(135 ${cx} ${cy})`}
      />

      {/* Active progress arc */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth={strokeWidth}
        strokeDasharray={`${filledArc} ${circumference}`}
        strokeLinecap="round"
        transform={`rotate(135 ${cx} ${cy})`}
        style={{ transition: 'stroke-dasharray 240ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      />

      {showNeedle && (
        <>
          <line
            x1={cx}
            y1={cy}
            x2={nx}
            y2={ny}
            stroke="#00D5FF"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ transition: 'all 240ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
          <circle cx={cx} cy={cy} r="4.5" fill="#071528" stroke="#00D5FF" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}

export function HudCircularGauges({
  currentSpeedBps,
  peakSpeedBps,
  activeCount,
  maxSimultaneous,
  overallProgressPct,
  freeBytes,
  totalDiskBytes,
  completedCount,
}: HudCircularGaugesProps) {
  const speedScaleMax = Math.max(1024 * 1024, peakSpeedBps * 1.25, currentSpeedBps * 1.1);
  const speedPct = currentSpeedBps > 0 ? Math.max(4, (currentSpeedBps / speedScaleMax) * 100) : 0;

  const slotPct = maxSimultaneous > 0 ? (activeCount / maxSimultaneous) * 100 : 0;
  const centerPct = activeCount > 0 ? overallProgressPct || slotPct : slotPct;

  const freePct = totalDiskBytes > 0 ? (freeBytes / totalDiskBytes) * 100 : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 items-center justify-items-center gap-4 py-2">
      {/* Left Dial: Live Speed */}
      <div className="flex flex-col items-center">
        <div className="hud-dial-bezel rounded-full p-2 relative flex items-center justify-center">
          <DialRing
            size={126}
            strokeWidth={6}
            percent={speedPct}
            colorStart="#087BFF"
            colorEnd="#12E6C8"
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
            <span className="text-[10px] text-[#9AAFC8]">Throughput</span>
            <span className="font-mono text-base font-bold text-[#F5F8FF] tabular-nums leading-tight mt-0.5">
              {formatSpeed(currentSpeedBps)}
            </span>
            <span className="font-mono text-[10px] text-[#12E6C8] tabular-nums mt-0.5">
              Peak {formatSpeed(peakSpeedBps)}
            </span>
          </div>
        </div>
      </div>

      {/* Center Primary Dial: Performance & Slots */}
      <div className="flex flex-col items-center">
        <div className="hud-dial-bezel rounded-full p-2.5 relative flex items-center justify-center">
          <DialRing
            size={154}
            strokeWidth={7}
            percent={centerPct}
            colorStart="#087BFF"
            colorEnd="#00D5FF"
            showNeedle={activeCount > 0}
            ticks={32}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
            <span className="text-[10px] text-[#9AAFC8] mt-10">Engine Load</span>
            <span className="font-mono text-lg font-bold text-[#00D5FF] tabular-nums">
              {activeCount}/{maxSimultaneous}
            </span>
            <span className="font-mono text-[10px] text-[#9AAFC8] tabular-nums">
              {overallProgressPct.toFixed(0)}% Batch
            </span>
          </div>
        </div>
      </div>

      {/* Right Dial: Storage & Verified */}
      <div className="flex flex-col items-center">
        <div className="hud-dial-bezel rounded-full p-2 relative flex items-center justify-center">
          <DialRing
            size={126}
            strokeWidth={6}
            percent={freePct}
            colorStart="#853EFF"
            colorEnd="#00D5FF"
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
            <span className="text-[10px] text-[#9AAFC8]">Disk Free</span>
            <span className="font-mono text-base font-bold text-[#F5F8FF] tabular-nums leading-tight mt-0.5">
              {formatBytes(freeBytes)}
            </span>
            <span className="font-mono text-[10px] text-[#00D5FF] tabular-nums mt-0.5">
              {completedCount} Verified
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
