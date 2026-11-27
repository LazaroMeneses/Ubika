import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/utils/cn';

export type AlertVariant = 'info' | 'success' | 'warning' | 'danger';

const variantConfig: Record<
  AlertVariant,
  { container: string; icon: typeof Info }
> = {
  info: {
    container: 'border-electric/25 bg-electric/5 text-navy',
    icon: Info,
  },
  success: {
    container: 'border-mint/30 bg-mint/10 text-navy',
    icon: CheckCircle2,
  },
  warning: {
    container: 'border-warning/25 bg-warning-surface text-warning',
    icon: TriangleAlert,
  },
  danger: {
    container: 'border-danger/25 bg-danger-surface text-danger',
    icon: AlertCircle,
  },
};

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

export function Alert({ variant = 'info', title, children, className }: AlertProps) {
  const { container, icon: Icon } = variantConfig[variant];
  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs', container, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5 leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
