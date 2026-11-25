import { useCallback, useRef } from 'react';
import { cn } from '../cn';
import { useCanvasLoop } from './useCanvasLoop';
import type { DrawContext } from './useCanvasLoop';

/** Oscilloscope view of the live time-domain signal from an AnalyserNode. */
export function WaveformView({ analyser, label, className }: { analyser: AnalyserNode | null; label: string; className?: string }) {
  const buf = useRef<Float32Array<ArrayBuffer> | null>(null);
  const draw = useCallback(
    ({ ctx, width, height, colors }: DrawContext) => {
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      if (!analyser) return;
      if (!buf.current || buf.current.length !== analyser.fftSize) buf.current = new Float32Array(analyser.fftSize);
      const data = buf.current;
      analyser.getFloatTimeDomainData(data);
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * width;
        const y = height / 2 - (data[i] ?? 0) * (height / 2) * 0.95;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
    [analyser],
  );
  const ref = useCanvasLoop(draw, !!analyser);
  return (
    <figure className={cn('m-0', className)}>
      <canvas ref={ref} role="img" aria-label={label} className="block h-28 w-full rounded-md bg-surface-2" />
    </figure>
  );
}

const F_MIN = 50;
const F_MAX = 8000;
const DB_MIN = -110;
const DB_MAX = -20;

/** Log-frequency magnitude spectrum (50 Hz – 8 kHz) from an AnalyserNode. */
export function SpectrumView({ analyser, label, className }: { analyser: AnalyserNode | null; label: string; className?: string }) {
  const buf = useRef<Float32Array<ArrayBuffer> | null>(null);
  const draw = useCallback(
    ({ ctx, width, height, colors }: DrawContext) => {
      const logMin = Math.log10(F_MIN);
      const logMax = Math.log10(F_MAX);
      const fx = (f: number) => ((Math.log10(f) - logMin) / (logMax - logMin)) * width;
      ctx.fillStyle = colors.grid;
      for (const f of [100, 200, 500, 1000, 2000, 5000]) ctx.fillRect(fx(f), 0, 1, height);
      ctx.fillStyle = colors.muted;
      ctx.font = '10px system-ui, sans-serif';
      for (const [f, t] of [[100, '100'], [1000, '1k'], [5000, '5k']] as const) ctx.fillText(t, fx(f) + 3, height - 4);
      if (!analyser) return;
      if (!buf.current || buf.current.length !== analyser.frequencyBinCount) buf.current = new Float32Array(analyser.frequencyBinCount);
      const data = buf.current;
      analyser.getFloatFrequencyData(data);
      const nyquist = analyser.context.sampleRate / 2;
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      for (let i = 1; i < data.length; i++) {
        const f = (i / data.length) * nyquist;
        if (f < F_MIN || f > F_MAX) continue;
        const db = Math.min(DB_MAX, Math.max(DB_MIN, data[i] ?? DB_MIN));
        const y = height - ((db - DB_MIN) / (DB_MAX - DB_MIN)) * height;
        if (!started) {
          ctx.moveTo(fx(f), y);
          started = true;
        } else ctx.lineTo(fx(f), y);
      }
      ctx.stroke();
    },
    [analyser],
  );
  const ref = useCanvasLoop(draw, !!analyser);
  return (
    <figure className={cn('m-0', className)}>
      <canvas ref={ref} role="img" aria-label={label} className="block h-28 w-full rounded-md bg-surface-2" />
    </figure>
  );
}
