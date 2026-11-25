import { useCallback, useEffect, useState } from 'react';
import type { MutableRefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { hzAt, midiToNote } from '@zema/music-engine';
import type { ReferenceMelody, VocalFrame } from '@zema/music-engine';
import { useCanvasLoop } from '@zema/ui';
import type { DrawContext as DrawContextLike } from '@zema/ui';
import { usePreferences } from '../../app/store';

const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/**
 * Scrolling pitch lane: target melody (band = tolerance) and the learner's
 * contour on one timeline. Continuous pitch — no snapping to notes. Accuracy
 * is shown by colour AND by shape (▲ too high / ▼ too low markers), and a
 * text alternative is announced separately (PitchFeedbackText).
 */
export function PitchLane({
  target,
  framesRef,
  now,
  active,
  toleranceCents,
  windowSeconds = 6,
  height = 260,
  label,
}: {
  target: ReferenceMelody | null;
  framesRef: MutableRefObject<VocalFrame[]>;
  now: () => number;
  active: boolean;
  toleranceCents: number;
  windowSeconds?: number;
  height?: number;
  label: string;
}) {
  const range = (() => {
    const v = target?.hz.filter((x): x is number => x != null).map(toMidi) ?? [];
    if (!v.length) return { lo: 45, hi: 72 };
    return { lo: Math.floor(Math.min(...v)) - 5, hi: Math.ceil(Math.max(...v)) + 5 };
  })();

  const draw = useCallback(
    ({ ctx, width, height: h, colors }: DrawContextLike) => {
      const t = now();
      const past = windowSeconds * 0.35;
      const x = (time: number) => ((time - (t - past)) / windowSeconds) * width;
      const y = (midi: number) => h - ((midi - range.lo) / (range.hi - range.lo)) * h;
      ctx.font = '10px system-ui, sans-serif';
      for (let m = Math.ceil(range.lo); m <= range.hi; m++) {
        const note = midiToNote(m);
        ctx.fillStyle = colors.grid;
        ctx.fillRect(0, y(m), width, note.name === 'C' ? 1.5 : 0.5);
        if (note.name === 'C' || note.name === 'G') {
          ctx.fillStyle = colors.muted;
          ctx.fillText(note.label, 4, y(m) - 2);
        }
      }
      if (target) {
        const tolSemis = toleranceCents / 100;
        ctx.fillStyle = colors.surface;
        ctx.globalAlpha = 0.9;
        for (let px = 0; px < width; px += 2) {
          const time = t - past + (px / width) * windowSeconds;
          const hz = hzAt(target, time);
          if (hz == null) continue;
          const m = toMidi(hz);
          ctx.fillRect(px, y(m + tolSemis), 2, y(m - tolSemis) - y(m + tolSemis));
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        let drawing = false;
        for (let px = 0; px < width; px += 2) {
          const time = t - past + (px / width) * windowSeconds;
          const hz = hzAt(target, time);
          if (hz == null) {
            drawing = false;
            continue;
          }
          if (!drawing) ctx.moveTo(px, y(toMidi(hz)));
          else ctx.lineTo(px, y(toMidi(hz)));
          drawing = true;
        }
        ctx.stroke();
      }
      // Learner contour.
      const frames = framesRef.current;
      ctx.lineWidth = 3;
      for (let i = frames.length - 1; i >= 1; i--) {
        const a = frames[i - 1]!;
        const b = frames[i]!;
        if (b.time < t - past) break;
        if (a.hz == null || b.hz == null || b.time - a.time > 0.06) continue;
        const ref = target ? hzAt(target, b.time) : null;
        const err = ref ? Math.abs(1200 * Math.log2(b.hz / ref)) : null;
        const folded = err === null ? null : Math.min(err, Math.abs(err - 1200));
        ctx.strokeStyle = folded === null ? colors.muted : folded <= toleranceCents ? colors.low : colors.high;
        ctx.beginPath();
        ctx.moveTo(x(a.time), y(toMidi(a.hz)));
        ctx.lineTo(x(b.time), y(toMidi(b.hz)));
        ctx.stroke();
      }
      // Playhead + direction marker.
      const px = x(t);
      ctx.fillStyle = colors.line;
      ctx.fillRect(px - 1, 0, 2, h);
      const last = frames[frames.length - 1];
      const ref = target ? hzAt(target, t) : null;
      if (last && last.hz && ref && t - last.time < 0.15) {
        const c = 1200 * Math.log2(last.hz / ref);
        const fc = c - 1200 * Math.round(c / 1200);
        if (Math.abs(fc) > toleranceCents) {
          ctx.fillStyle = colors.high;
          ctx.font = 'bold 18px system-ui, sans-serif';
          ctx.fillText(fc > 0 ? '▼' : '▲', px + 8, y(toMidi(last.hz)) + 6);
        }
      }
    },
    [now, windowSeconds, range.lo, range.hi, target, toleranceCents, framesRef],
  );
  const ref = useCanvasLoop(draw, active);
  return <canvas ref={ref} role="img" aria-label={label} className="block w-full rounded-xl bg-surface-2" style={{ height }} />;
}

/** Text alternative for visual pitch feedback, announced at most every 1.5 s. */
export function PitchFeedbackText({ target, framesRef, now, active, toleranceCents }: {
  target: ReferenceMelody | null;
  framesRef: MutableRefObject<VocalFrame[]>;
  now: () => number;
  active: boolean;
  toleranceCents: number;
}) {
  const { t } = useTranslation();
  const advanced = usePreferences((s) => s.detailMode === 'advanced');
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      const time = now();
      const last = framesRef.current[framesRef.current.length - 1];
      const ref = target ? hzAt(target, time) : null;
      if (!ref) return setText(t('practice.feedback.waiting'));
      if (!last || !last.hz || time - last.time > 0.3) return setText(t('practice.feedback.noVoice'));
      const c = 1200 * Math.log2(last.hz / ref);
      const fc = Math.round(c - 1200 * Math.round(c / 1200));
      const key = Math.abs(fc) <= toleranceCents ? 'onTarget' : fc < 0 ? 'low' : 'high';
      setText(t(`practice.feedback.${key}`) + (advanced ? ` (${fc > 0 ? '+' : ''}${fc} ¢)` : ''));
    }, 1500);
    return () => clearInterval(id);
  }, [active, now, framesRef, target, toleranceCents, t, advanced]);
  return (
    <p role="status" aria-live="polite" className="min-h-6 text-sm font-medium">
      {text}
    </p>
  );
}
