import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@zema/ui';
import { stringHz } from '@zema/music-engine';
import type { InstrumentId, TuningProfile } from '@zema/music-engine';

export interface PadHit {
  type: string;
  string?: number;
  /** Only set when the input device reports real pressure/velocity (not faked for touch). */
  velocity?: number;
}

const KEY_MAP: Record<string, PadHit> = { f: { type: 'left' }, j: { type: 'right' } };

function useFlash(duration = 140) {
  const [active, setActive] = useState<Record<string, number>>({});
  const flash = (k: string) => {
    setActive((a) => ({ ...a, [k]: (a[k] ?? 0) + 1 }));
    setTimeout(() => setActive((a) => ({ ...a, [k]: Math.max(0, (a[k] ?? 1) - 1) })), duration);
  };
  return { active, flash };
}

/** Pointer pressure is only meaningful for pen/mouse-with-pressure devices; touch pressure is not assumed. */
function velocityOf(e: ReactPointerEvent): number | undefined {
  return e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : undefined;
}

/** Kebero: two heads (generic left/right practice positions — not traditional stroke names). */
export function KeberoPad({ onHit, disabled }: { onHit: (h: PadHit) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const { active, flash } = useFlash();
  const hit = (type: string, velocity?: number) => {
    if (disabled) return;
    flash(type);
    onHit({ type, velocity });
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (/input|select|textarea/i.test(target.tagName)) return;
      const m = KEY_MAP[e.key.toLowerCase()];
      if (m) hit(m.type);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  });
  const head = (type: 'left' | 'right', cx: number, rx: number, ry: number) => (
    <g
      key={type}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={t(`inst.pad.${type}Head`)}
      aria-disabled={disabled}
      className="cursor-pointer outline-none focus-visible:[&>ellipse]:stroke-[var(--zema-focus)] focus-visible:[&>ellipse]:stroke-[5]"
      onPointerDown={(e) => {
        e.preventDefault();
        hit(type, velocityOf(e));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          hit(type);
        }
      }}
    >
      <ellipse cx={cx} cy={110} rx={rx} ry={ry} className={cn('fill-surface-2 stroke-primary transition-transform', active[type] && 'fill-accent-soft')} strokeWidth={3} style={{ transformOrigin: `${cx}px 110px`, transform: active[type] ? 'scale(0.95)' : 'scale(1)' }} />
      <text x={cx} y={116} textAnchor="middle" className="fill-fg text-[15px] font-semibold select-none">
        {type === 'left' ? 'L' : 'R'}
      </text>
    </g>
  );
  return (
    <figure className="m-0">
      <svg viewBox="0 0 420 220" className="mx-auto w-full max-w-xl touch-none" role="group" aria-label={t('inst.pad.keberoLabel')}>
        <path d="M120 30 H300 L330 190 H90 Z" className="fill-accent-soft stroke-accent-strong" strokeWidth={2} opacity={0.35} />
        {head('left', 105, 62, 82)}
        {head('right', 315, 46, 62)}
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted">{t('inst.pad.keberoHelp')}</figcaption>
    </figure>
  );
}

/**
 * Optional device-motion shake input. Requires explicit user action (and the iOS permission prompt where it exists).
 * It only detects acceleration spikes; it does NOT recognise hand direction or wrist angle.
 */
export function MotionToggle({ onHit }: { onHit: (h: PadHit) => void }) {
  const { t } = useTranslation();
  const supported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const hitRef = useRef(onHit);
  useEffect(() => {
    hitRef.current = onHit;
  });
  useEffect(() => {
    if (!on) return;
    let last = 0;
    const handler = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const mag = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
      const now = performance.now();
      if (Math.abs(mag - 9.81) > 9 && now - last > 160) {
        last = now;
        hitRef.current({ type: 'shake' });
      }
    };
    window.addEventListener('devicemotion', handler);
    return () => window.removeEventListener('devicemotion', handler);
  }, [on]);
  const toggle = async () => {
    if (on) return setOn(false);
    const DM = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
    try {
      if (typeof DM.requestPermission === 'function' && (await DM.requestPermission()) !== 'granted') {
        setMsg(t('inst.motion.denied'));
        return;
      }
      setMsg(null);
      setOn(true);
    } catch {
      setMsg(t('inst.motion.denied'));
    }
  };
  return (
    <div className="mt-3 text-center text-sm">
      <button type="button" aria-pressed={on} disabled={!supported} onClick={() => void toggle()} className="min-h-11 rounded-lg border border-border-strong bg-surface px-4 font-medium disabled:opacity-50">
        {on ? t('inst.motion.off') : t('inst.motion.on')}
      </button>
      <p className="mt-1 text-xs text-muted" role="status">
        {!supported ? t('inst.motion.unsupported') : (msg ?? t('inst.motion.note'))}
      </p>
    </div>
  );
}

/** Tsenatsil: one shake control (click/touch/Space), with an animated sistrum. Motion input is separate and optional. */
export function TsenatsilPad({ onHit, disabled }: { onHit: (h: PadHit) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const { active, flash } = useFlash(220);
  const hit = () => {
    if (disabled) return;
    flash('shake');
    onHit({ type: 'shake' });
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== 'Space') return;
      if (/input|select|textarea|button|a/i.test((e.target as HTMLElement).tagName)) return;
      e.preventDefault();
      hit();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  });
  const on = !!active.shake;
  return (
    <figure className="m-0 text-center">
      <button
        type="button"
        disabled={disabled}
        aria-label={t('inst.pad.shake')}
        onPointerDown={(e) => {
          e.preventDefault();
          hit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') hit();
        }}
        className="mx-auto block min-h-44 w-full max-w-sm touch-none rounded-2xl border border-border-strong bg-surface-2 p-4 focus-visible:outline-3"
      >
        <svg viewBox="0 0 200 150" className="mx-auto h-36" aria-hidden="true">
          <g style={{ transformOrigin: '100px 130px', transform: on ? 'rotate(-12deg)' : 'rotate(0deg)', transition: 'transform 120ms' }}>
            <rect x="94" y="70" width="12" height="60" rx="5" className="fill-accent-strong" />
            <path d="M60 70 Q60 20 100 20 Q140 20 140 70" fill="none" strokeWidth={5} className="stroke-primary" />
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <line x1={72 + i * 4} y1={55 - i * 10} x2={128 - i * 4} y2={55 - i * 10} strokeWidth={3} className="stroke-primary" />
                {[0, 1, 2].map((d) => (
                  <circle key={d} cx={80 + d * 20 + (on ? (d % 2 ? 3 : -3) : 0)} cy={55 - i * 10} r={4.5} className="fill-accent" />
                ))}
              </g>
            ))}
          </g>
        </svg>
        <span className="mt-1 block text-sm font-medium">{t('inst.pad.shakeHint')}</span>
      </button>
    </figure>
  );
}

/** String board for begena (10) and krar (5/6): configurable count, numbering, keyboard 1–9/0. */
export function StringBoard({
  instrument,
  strings,
  profile,
  onHit,
  disabled,
  reversed,
  highlight,
}: {
  instrument: Extract<InstrumentId, 'begena' | 'krar'>;
  strings: number;
  profile: TuningProfile | null;
  onHit: (h: PadHit) => void;
  disabled?: boolean;
  reversed?: boolean;
  highlight?: number | null;
}) {
  const { t } = useTranslation();
  const { active, flash } = useFlash(260);
  const hitRef = useRef(onHit);
  useEffect(() => {
    hitRef.current = onHit;
  });
  const pluck = (n: number, velocity?: number) => {
    if (disabled) return;
    flash(String(n));
    hitRef.current({ type: 'string', string: n, velocity });
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || disabled) return;
      if (/input|select|textarea/i.test((e.target as HTMLElement).tagName)) return;
      const n = e.key === '0' ? 10 : /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      if (n >= 1 && n <= strings) {
        flash(String(n));
        hitRef.current({ type: 'string', string: n });
      } else if (e.key.toLowerCase() === 's') {
        flash('strum');
        hitRef.current({ type: 'strum' });
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  });
  const order = Array.from({ length: strings }, (_, i) => i + 1);
  if (reversed) order.reverse();
  return (
    <figure className="m-0">
      <div role="group" aria-label={t(`inst.pad.${instrument}Label`, { count: strings })} className="mx-auto flex max-w-2xl flex-col gap-1.5 rounded-2xl border border-border bg-surface-2 p-3">
        {order.map((n) => {
          const hz = profile ? stringHz(profile, n) : null;
          const on = !!active[String(n)];
          return (
            <button
              key={n}
              type="button"
              disabled={disabled}
              aria-label={t('inst.pad.string', { n }) + (hz ? ` — ${hz.toFixed(1)} Hz` : '')}
              onPointerDown={(e) => {
                e.preventDefault();
                pluck(n, velocityOf(e));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  pluck(n);
                }
              }}
              className={cn('group flex min-h-11 items-center gap-3 rounded-lg px-3 touch-none', highlight === n ? 'bg-accent-soft' : 'hover:bg-surface-3')}
            >
              <span className="w-6 text-sm font-semibold tabular-nums">{n}</span>
              <span className="relative block h-5 flex-1" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 bg-primary" style={{ height: `${1 + (n % 3)}px`, transform: `translateY(-50%) translateY(${on ? (n % 2 ? 3 : -3) : 0}px)`, transition: on ? 'none' : 'transform 260ms cubic-bezier(.2,2,.4,1)' }} />
              </span>
              <span className="w-20 text-right text-xs tabular-nums text-muted">{hz ? `${hz.toFixed(0)} Hz` : t('inst.pad.untuned')}</span>
            </button>
          );
        })}
        {instrument === 'krar' ? (
          <div className="mt-1 flex gap-2">
            <button type="button" disabled={disabled} className="min-h-11 flex-1 rounded-lg border border-border-strong bg-surface text-sm font-medium" onPointerDown={(e) => { e.preventDefault(); flash('strum'); onHit({ type: 'strum' }); }}>
              {t('inst.pad.strum')}
            </button>
            <button type="button" disabled={disabled} className="min-h-11 flex-1 rounded-lg border border-border-strong bg-surface text-sm font-medium" onPointerDown={(e) => { e.preventDefault(); flash('mute'); onHit({ type: 'mute' }); }}>
              {t('inst.pad.mute')}
            </button>
          </div>
        ) : null}
      </div>
      <figcaption className="mt-1 text-center text-xs text-muted">{t('inst.pad.stringHelp')}</figcaption>
    </figure>
  );
}
