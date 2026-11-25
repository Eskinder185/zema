import { useId } from 'react';
import { cn } from '../cn';

/**
 * Restrained geometric band inspired by the interlaced borders of Ethiopian
 * illuminated manuscripts: a repeating lozenge-and-knot lattice drawn with
 * thin strokes. Purely decorative (aria-hidden). Original artwork.
 */
export function MotifBand({ className, height = 14 }: { className?: string; height?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg aria-hidden="true" focusable="false" className={cn('block w-full text-accent', className)} height={height} preserveAspectRatio="none">
      <defs>
        <pattern id={`zema-band-${id}`} width="28" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 7 L7 0 L14 7 L7 14 Z M14 7 L21 0 L28 7 L21 14 Z" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.55" />
          <circle cx="14" cy="7" r="1.6" fill="currentColor" opacity="0.7" />
          <circle cx="0" cy="7" r="1.6" fill="currentColor" opacity="0.7" />
          <circle cx="28" cy="7" r="1.6" fill="currentColor" opacity="0.7" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#zema-band-${id})`} />
    </svg>
  );
}

/** Small emblem for the brand mark: nested lozenges forming an eight-point star. */
export function ZemaMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <rect x="1" y="1" width="30" height="30" rx="8" className="fill-primary" />
      <g fill="none" strokeWidth="1.6" className="stroke-primary-fg">
        <path d="M16 6 L26 16 L16 26 L6 16 Z" />
        <rect x="9.5" y="9.5" width="13" height="13" />
      </g>
      <circle cx="16" cy="16" r="2.4" className="fill-accent" />
    </svg>
  );
}
