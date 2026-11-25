import type { ReactNode } from 'react';
import { cn } from '../cn';

export type FeatureStatus = 'available' | 'partial' | 'planned' | 'review';

const styles: Record<FeatureStatus, string> = {
  available: 'bg-success-soft text-success border-success/30',
  partial: 'bg-accent-soft text-accent-strong border-accent/40',
  planned: 'bg-surface-2 text-muted border-border',
  review: 'bg-warning-soft text-warning border-warning/30',
};

const dots: Record<FeatureStatus, string> = {
  available: 'bg-success',
  partial: 'bg-accent',
  planned: 'bg-muted',
  review: 'bg-warning',
};

/**
 * Honest feature-status label. Every unfinished area must render one of these
 * so learners never mistake a planned feature for a working one.
 */
export function StatusBadge({ status, children, className }: { status: FeatureStatus; children: ReactNode; className?: string }) {
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        styles[status],
        className,
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', dots[status])} />
      {children}
    </span>
  );
}
