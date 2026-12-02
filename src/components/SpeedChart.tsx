import { formatSpeed } from '../utils/format';

interface SpeedChartProps {
  samples: number[];
  currentSpeedBps: number;
}

export function SpeedChart({ samples, currentSpeedBps }: SpeedChartProps) {
  const width = 420;
  const height = 84;
  const maxVal = Math.max(1024 * 64, ...samples, currentSpeedBps);
  const count = Math.max(2, samples.length);

  const points = samples.map((val, idx) => {
    const x = (idx / (count - 1)) * width;
    const y = height - 8 - (val / maxVal) * (height - 18);
    return { x, y };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-xs font-medium text-[#9AAFC8]">Real-time Throughput</span>
        <span className="font-mono text-xs text-[#00D5FF] tabular-nums">
          Peak: {formatSpeed(Math.max(0, ...samples))}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[76px] overflow-visible"
        role="img"
        aria-label="Live download throughput chart"
      >
        <defs>
          <linearGradient id="harmonaiSpeedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D5FF" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#087BFF" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#087BFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="harmonaiSpeedStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#087BFF" />
            <stop offset="60%" stopColor="#00D5FF" />
            <stop offset="100%" stopColor="#853EFF" />
          </linearGradient>
        </defs>
        <line x1="0" y1={height - 1} x2={width} y2={height - 1} stroke="rgba(154,175,200,0.12)" strokeWidth="1" />
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="rgba(154,175,200,0.07)" strokeDasharray="4 4" strokeWidth="1" />
        <path d={areaPath} fill="url(#harmonaiSpeedFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="url(#harmonaiSpeedStroke)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
