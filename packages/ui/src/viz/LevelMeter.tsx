import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useCanvasLoop } from './useCanvasLoop';
import type { DrawContext } from './useCanvasLoop';

export interface MeterSample {
  rmsDbfs: number;
  peakDbfs: number;
  clipping: boolean;
  /** Audio-clock time of the reading (s). */
  time: number;
}

const MIN_DB = -72;
const MAX_DB = 0;
const RELEASE_DB_PER_S = 30;
const PEAK_HOLD_S = 1.2;

function dbToX(db: number, width: number) {
  const clamped = Math.min(MAX_DB, Math.max(MIN_DB, db));
  return ((clamped - MIN_DB) / (MAX_DB - MIN_DB)) * width;
}

/**
 * Horizontal RMS level meter with peak-hold and clip indicator.
 * `read()` returns the latest reading from the audio thread; ballistics are
 * computed on the audio-clock timestamps carried by each reading.
 */
export function LevelMeter({
  read,
  active,
  label,
  className,
}: {
  read: () => MeterSample | null;
  active: boolean;
  label: string;
  className?: string;
}) {
  const state = useRef({ shown: MIN_DB, peak: MIN_DB, peakTime: 0, lastTime: 0, clipUntil: 0 });
  const [announce, setAnnounce] = useState<number | null>(null);

  const draw = useCallback(
    ({ ctx, width, height, colors }: DrawContext) => {
      const s = state.current;
      const sample = read();
      if (sample && sample.time !== s.lastTime) {
        const dt = s.lastTime ? Math.max(0, sample.time - s.lastTime) : 0;
        s.shown = sample.rmsDbfs >= s.shown ? sample.rmsDbfs : Math.max(sample.rmsDbfs, s.shown - RELEASE_DB_PER_S * dt);
        if (sample.peakDbfs >= s.peak || sample.time - s.peakTime > PEAK_HOLD_S) {
          s.peak = sample.peakDbfs;
          s.peakTime = sample.time;
        }
        if (sample.clipping) s.clipUntil = sample.time + 1.5;
        s.lastTime = sample.time;
      }
      if (!active) s.shown = MIN_DB;
      ctx.fillStyle = colors.surface;
      ctx.fillRect(0, 0, width, height);
      const x = dbToX(s.shown, width);
      const grad = ctx.createLinearGradient(0, 0, width, 0);
      grad.addColorStop(0, colors.low);
      grad.addColorStop(dbToX(-18, 1), colors.low);
      grad.addColorStop(dbToX(-9, 1), colors.mid);
      grad.addColorStop(1, colors.high);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, x, height);
      // dB scale ticks every 12 dB
      ctx.fillStyle = colors.grid;
      for (let db = MIN_DB + 12; db < MAX_DB; db += 12) ctx.fillRect(dbToX(db, width), 0, 1, height);
      if (active && s.peak > MIN_DB) {
        ctx.fillStyle = colors.line;
        ctx.fillRect(Math.min(width - 2, dbToX(s.peak, width)), 0, 2, height);
      }
      if (active && s.lastTime < s.clipUntil) {
        ctx.fillStyle = colors.high;
        ctx.fillRect(width - 6, 0, 6, height);
      }
    },
    [read, active],
  );

  const canvasRef = useCanvasLoop(draw, active);

  // Screen-reader friendly value, throttled to 1 Hz.
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setAnnounce(Math.round(state.current.shown)), 1000);
    return () => clearInterval(id);
  }, [active]);
  const announced = active ? announce : null;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={MIN_DB}
      aria-valuemax={MAX_DB}
      aria-valuenow={announced ?? MIN_DB}
      aria-valuetext={announced === null ? undefined : `${announced} dBFS`}
      className={cn('overflow-hidden rounded-md border border-border', className)}
    >
      <canvas ref={canvasRef} className="block h-6 w-full" />
    </div>
  );
}
