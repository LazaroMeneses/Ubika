import { UbikaMark } from '@/components/brand/UbikaMark';

interface FullScreenLoaderProps {
  message?: string;
}

export function FullScreenLoader({ message = 'Cargando espacio de trabajo...' }: FullScreenLoaderProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-cloud px-6">
      <UbikaMark variant="stacked" sizeClassName="h-24" />
      <div className="flex items-center gap-2.5 text-xs text-ink-secondary">
        <span
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-navy border-t-transparent"
          aria-hidden="true"
        />
        <span>{message}</span>
      </div>
    </div>
  );
}
