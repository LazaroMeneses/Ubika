import { useEffect, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  badge?: ReactNode;
  footer?: ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  closeLabel?: string;
  size?: 'md' | 'lg';
  children: ReactNode;
}

/**
 * Unified UBIKA slide-over drawer:
 * - Desktop (`sm:` and above): fixed right-hand aside panel (540px / 576px) with dimmed backdrop.
 * - Mobile / Android (`< sm`): covers 100% of the visible screen with safe areas and keyboard viewport adaptation.
 */
export function SideDrawer({
  open,
  onClose,
  title,
  description,
  badge,
  footer,
  onSubmit,
  closeLabel = 'Cerrar panel',
  size = 'md',
  children,
}: SideDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const bodyAndFooter = (
    <>
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
        {children}
      </div>

      {footer && (
        <footer className="safe-pb shrink-0 border-t border-border-subtle bg-cloud/95 px-4 py-3 sm:px-6 sm:py-3.5">
          {footer}
        </footer>
      )}
    </>
  );

  const content = (
    <div
      className="keyboard-safe-dialog fixed inset-0 z-50 flex items-stretch justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Dimmed Backdrop (Desktop / Tablet) */}
      <div
        className="fixed inset-0 bg-navy/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Full-screen on mobile, right-hand aside drawer on desktop */}
      <aside
        className={cn(
          'ubika-drawer-panel relative flex h-[var(--app-viewport-height,100dvh)] w-full flex-col bg-surface shadow-[var(--shadow-elevated)] sm:h-full sm:border-l sm:border-border-subtle',
          size === 'lg' ? 'sm:max-w-xl' : 'sm:max-w-[540px]',
        )}
      >
        {/* Sticky Header */}
        <header className="safe-pt flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 space-y-1">
            {badge && <div className="flex flex-wrap items-center gap-1.5">{badge}</div>}
            <h2 className="break-words font-sans text-base font-bold tracking-tight text-navy sm:text-lg">
              {title}
            </h2>
            {description && (
              <p className="text-xs leading-relaxed text-ink-secondary">{description}</p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-navy cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {onSubmit ? (
          <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
            {bodyAndFooter}
          </form>
        ) : (
          bodyAndFooter
        )}
      </aside>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
