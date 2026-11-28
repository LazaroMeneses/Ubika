import type { ReactNode } from 'react';
import { UbikaMark } from '@/components/brand/UbikaMark';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="grid min-h-dvh bg-cloud lg:grid-cols-12">
      {/* Editorial Brand Column (Desktop) */}
      <aside className="hidden flex-col justify-between bg-navy p-12 text-cloud lg:col-span-5 lg:flex">
        <div className="flex items-center justify-between">
          <UbikaMark variant="reverse-horizontal" sizeClassName="h-9" />
          <span className="rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-[10px] text-neutral-gray">
            Company Memory
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-mint">
            Connected knowledge · Shared intelligence
          </p>
          <h2 className="font-sans text-3xl font-bold leading-tight tracking-tight text-cloud">
            Tu empresa tiene memoria.
          </h2>
          <p className="text-sm leading-relaxed text-neutral-gray">
            Conecta documentos, procedimientos, proyectos y decisiones en un espacio multi-tenant
            seguro. Cada respuesta parte de evidencia real con trazabilidad hacia sus fuentes.
          </p>

          <dl className="grid grid-cols-1 gap-4 border-t border-white/10 pt-6 text-xs">
            <div className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-electric" />
              <div>
                <dt className="font-semibold text-cloud">Aislamiento por organización</dt>
                <dd className="mt-0.5 text-neutral-gray">
                  Políticas Row Level Security y almacenamiento privado segmentado por empresa.
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-mint" />
              <div>
                <dt className="font-semibold text-cloud">Memoria verificable, no suposiciones</dt>
                <dd className="mt-0.5 text-neutral-gray">
                  Distingue hechos documentados, inferencias explícitas e información faltante.
                </dd>
              </div>
            </div>
          </dl>
        </div>

        <p className="text-[11px] text-neutral-gray/80">
          UBIKA es un nombre provisional sujeto a validación legal y de marca.
        </p>
      </aside>

      {/* Form Column */}
      <main className="keyboard-safe-main safe-pb flex flex-col justify-between lg:col-span-7">
        {/* Compact Editorial Hero Header on Mobile */}
        <div className="keyboard-compact-hide safe-pt bg-navy px-5 pb-6 pt-5 text-cloud lg:hidden">
          <div className="flex items-center justify-between">
            <UbikaMark variant="reverse-horizontal" sizeClassName="h-7" />
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-[10px] text-neutral-gray">
              MVP 0.1
            </span>
          </div>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-mint">
            Tu empresa tiene memoria
          </p>
        </div>

        <div className="mx-auto my-auto w-full max-w-md px-4 py-6 sm:px-8 lg:px-12 lg:py-12">
          <div className="mb-5 space-y-1.5 sm:mb-7">
            <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">{title}</h1>
            <p className="text-sm leading-relaxed text-ink-secondary">{subtitle}</p>
          </div>

          <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-[var(--shadow-card)] sm:p-7">
            {children}
          </div>

          {footer && <div className="mt-6 text-center text-xs text-ink-secondary">{footer}</div>}
        </div>

        <p className="px-5 pb-6 text-center text-[11px] text-ink-muted lg:px-16 lg:pb-10 lg:text-left">
          UBIKA MVP 0.1 · Conocimiento conectado. Inteligencia compartida.
        </p>
      </main>
    </div>
  );
}
