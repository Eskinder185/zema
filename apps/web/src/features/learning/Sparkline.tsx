import type { SeriesPoint } from '@zema/music-engine';

/** Tiny dependency-free trend line. The data is also exposed as text by the caller (non-visual alternative). */
export function Sparkline({ points, min, max, label }: { points: SeriesPoint[]; min?: number; max?: number; label: string }) {
  const w = 220;
  const h = 48;
  if (points.length < 2) return null;
  const vs = points.map((p) => p.value);
  const lo = min ?? Math.min(...vs);
  const hi = max ?? Math.max(...vs);
  const span = hi - lo || 1;
  const pts = points.map((p, i) => `${((i / (points.length - 1)) * (w - 8) + 4).toFixed(1)},${(h - 4 - ((p.value - lo) / span) * (h - 8)).toFixed(1)}`);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${w} ${h}`} className="h-12 w-56 text-accent-strong">
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <circle key={i} cx={p.split(',')[0]} cy={p.split(',')[1]} r="2.5" fill="currentColor" />
      ))}
    </svg>
  );
}
