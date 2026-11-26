import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanvasLoop } from '@zema/ui';
import type { DrawContext } from '@zema/ui';
import type { DetectedEvent, EventScore, ExpectedEvent } from '@zema/music-engine';


function drawShape(ctx: CanvasRenderingContext2D, type: string, x: number, y: number, r: number) {
  ctx.beginPath();
  switch (type) {
    case 'left':
      ctx.arc(x, y, r, 0, Math.PI * 2);
      break;
    case 'right':
      ctx.rect(x - r, y - r, 2 * r, 2 * r);
      break;
    case 'shake':
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.2, y);
      ctx.lineTo(x, y + r * 1.2);
      ctx.lineTo(x - r * 1.2, y);
      ctx.closePath();
      break;
    case 'strum':
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      ctx.closePath();
      break;
    case 'mute':
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      break;
    default:
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

/**
 * Rhythm highway: expected events travel toward the marker. Event types differ by SHAPE and LABEL
 * (not colour alone). After a run, hits are filled, misses are outlined with ✕, extra detections are ticks.
 */
export function Highway({
  expected,
  taps,
  now,
  active,
  score,
  windowSeconds = 4,
  label,
}: {
  expected: ExpectedEvent[];
  taps: DetectedEvent[];
  now: () => number;
  active: boolean;
  score: EventScore | null;
  windowSeconds?: number;
  label: string;
}) {
  const { t } = useTranslation();
  const lanes = [...new Set(expected.map((e) => (e.type === 'string' ? `string:${e.string}` : e.type)))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const draw = useCallback(
    ({ ctx, width, height, colors }: DrawContext) => {
      const tNow = now();
      const markerX = width * 0.22;
      const pps = (width - markerX) / windowSeconds;
      const laneH = height / Math.max(1, lanes.length);
      const results = new Map(score?.results.map((r) => [r.expectedId, r]));
      ctx.strokeStyle = colors.grid;
      lanes.forEach((_, i) => {
        ctx.beginPath();
        ctx.moveTo(0, laneH * (i + 0.5));
        ctx.lineTo(width, laneH * (i + 0.5));
        ctx.stroke();
      });
      // timing marker
      ctx.fillStyle = colors.line;
      ctx.fillRect(markerX - 1.5, 0, 3, height);
      ctx.font = '12px system-ui, sans-serif';
      lanes.forEach((l, i) => {
        ctx.fillStyle = colors.muted;
        const text = l.startsWith('string:') ? `#${l.slice(7)}` : t(`inst.type.${l}`);
        ctx.fillText(text, 6, laneH * (i + 0.5) - 8);
      });
      for (const e of expected) {
        const x = markerX + (e.time - tNow) * pps;
        if (x < -20 || x > width + 20) continue;
        const lane = lanes.indexOf(e.type === 'string' ? `string:${e.string}` : e.type);
        const y = laneH * (lane + 0.5);
        const r = Math.min(14, laneH * 0.32) * (e.accent ? 1.25 : 0.95);
        const res = results.get(e.id);
        ctx.lineWidth = e.accent ? 3.5 : 2;
        ctx.strokeStyle = res ? (res.status === 'hit' ? colors.low : colors.high) : colors.line;
        ctx.fillStyle = res ? (res.status === 'hit' ? colors.low : 'transparent') : colors.line;
        drawShape(ctx, e.type, x, y, r);
        if (e.type === 'mute') ctx.stroke();
        else if (res?.status === 'missed') ctx.stroke();
        else {
          ctx.fill();
          if (e.accent) ctx.stroke();
        }
        if (res?.status === 'missed') {
          ctx.fillStyle = colors.high;
          ctx.font = 'bold 14px system-ui';
          ctx.fillText('✕', x - 5, y - r - 4);
        }
      }
      // taps / extras
      ctx.fillStyle = colors.mid;
      for (const d of score ? score.extraTimes.map((time) => ({ time })) : taps) {
        const x = markerX + (d.time - tNow) * pps;
        if (x < 0 || x > width) continue;
        ctx.fillRect(x - 1, 4, 2, height - 8);
      }
    },
    [expected, taps, now, score, windowSeconds, lanes, t],
  );
  const ref = useCanvasLoop(draw, active);
  return <canvas ref={ref} role="img" aria-label={label} className="block w-full rounded-xl bg-surface-2" style={{ height: Math.max(120, 44 * Math.max(1, lanes.length)) }} />;
}

