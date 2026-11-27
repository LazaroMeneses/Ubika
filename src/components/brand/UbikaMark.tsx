import { cn } from '@/utils/cn';

interface UbikaMarkProps {
  compact?: boolean;
  className?: string;
}

/**
 * Minimal architectural geometric emblem for UBIKA:
 * represents connected institutional memory nodes without AI clichés.
 */
export function UbikaMark({ compact = false, className }: UbikaMarkProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="7" fill="#101827" />
        <path
          d="M8.5 8.5V15.5C8.5 18.2614 10.7386 20.5 13.5 20.5H14.5C17.2614 20.5 19.5 18.2614 19.5 15.5V8.5"
          stroke="#F8FAFC"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="8.5" cy="8.5" r="2.1" fill="#3B82F6" />
        <circle cx="19.5" cy="8.5" r="2.1" fill="#19B89A" />
        <circle cx="14" cy="20.5" r="1.8" fill="#F8FAFC" />
      </svg>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-sans text-[15px] font-bold tracking-[0.06em] text-navy">
            UBIKA
          </span>
          <span className="mt-0.5 text-[10px] font-medium tracking-wide text-ink-muted">
            Company Memory
          </span>
        </div>
      )}
    </div>
  );
}
