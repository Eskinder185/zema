import { useEffect, useRef } from 'react';

export interface DrawContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  colors: VizColors;
}

export interface VizColors {
  line: string;
  grid: string;
  low: string;
  mid: string;
  high: string;
  muted: string;
  surface: string;
}

function readColors(el: Element): VizColors {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    line: v('--zema-viz-line', '#14254a'),
    grid: v('--zema-viz-grid', 'rgba(0,0,0,0.1)'),
    low: v('--zema-meter-low', '#19734e'),
    mid: v('--zema-meter-mid', '#b4862b'),
    high: v('--zema-meter-high', '#b42318'),
    muted: v('--zema-muted', '#59607a'),
    surface: v('--zema-surface-2', '#f1ebdf'),
  };
}

/**
 * Drives a canvas with requestAnimationFrame. rAF is used ONLY to schedule
 * drawing of data that was already timestamped on the audio clock — it is
 * never the timing source for analysis (AUDIO_ENGINE_SPEC §2).
 * Handles devicePixelRatio, resizing, theme changes and cleanup.
 */
export function useCanvasLoop(draw: (dc: DrawContext) => void, active: boolean) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return; // e.g. jsdom, or canvas unsupported
    let colors = readColors(canvas);
    let width = 0;
    let height = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    const mo = new MutationObserver(() => {
      colors = readColors(canvas);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-contrast'] });
    const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
    const onScheme = () => {
      colors = readColors(canvas);
    };
    mq?.addEventListener?.('change', onScheme);

    let raf = 0;
    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      drawRef.current({ ctx, width, height, colors });
      if (active) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo.disconnect();
      mq?.removeEventListener?.('change', onScheme);
    };
  }, [active]);

  return canvasRef;
}
