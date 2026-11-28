import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, helperText, id, className, ...props },
  ref,
) {
  const inputId = id ?? props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-navy">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        className={cn(
          'block h-11 w-full rounded-xl border bg-surface px-3 text-base text-navy placeholder:text-neutral-gray transition-colors sm:h-10 sm:rounded-lg sm:text-sm',
          'focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20',
          'disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-muted',
          error ? 'border-danger focus:border-danger focus:ring-danger/20' : 'border-border-subtle',
          className,
        )}
        {...props}
      />
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-xs text-ink-muted">{helperText}</p>
      ) : null}
    </div>
  );
});
