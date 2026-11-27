import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type BadgeVariant = 'neutral' | 'info' | 'verified' | 'warning' | 'danger' | 'demo';

const variantStyles: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-subtle text-ink-secondary border-border-subtle',
  info: 'bg-electric/10 text-electric-dark border-electric/20',
  verified: 'bg-mint/10 text-mint-dark border-mint/25',
  warning: 'bg-warning-surface text-warning border-warning/20',
  danger: 'bg-danger-surface text-danger border-danger/20',
  demo: 'bg-navy text-cloud border-navy',
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export function Badge({ children, variant = 'neutral', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight',
        variantStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
