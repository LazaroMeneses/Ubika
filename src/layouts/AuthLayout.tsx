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
    <div className="grid min-h-screen bg-cloud lg:grid-cols-12">
      {/* Editorial Brand Column (Desktop) */}
      <aside className="hidden flex-col justify-between bg-navy p-12 text-cloud lg:col-span-5 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5">
            <UbikaMark compact />
          </div>
          <div>
            <p className="font-sans text-sm font-bold tracking-[0.08em] text-cloud">UBIKA</p>
            <p className="text-[11px] text-neutral-gray">Company Memory Platform</p>
          </div>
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
      <main className="safe-pt safe-pb flex flex-col justify-between px-5 py-8 sm:px-8 lg:col-span-7 lg:px-16 lg:py-12">
        <div className="lg:hidden">
          <UbikaMark />
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <div className="mb-7 space-y-2">
            <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">{title}</h1>
            <p className="text-sm leading-relaxed text-ink-secondary">{subtitle}</p>
          </div>

          <div className="rounded-xl border border-border-subtle bg-surface p-6 shadow-[var(--shadow-card)] sm:p-7">
            {children}
          </div>

          {footer && <div className="mt-6 text-center text-xs text-ink-secondary">{footer}</div>}
        </div>

        <p className="text-center text-[11px] text-ink-muted lg:text-left">
          UBIKA MVP 0.1 · Conocimiento conectado. Inteligencia compartida.
        </p>
      </main>
    </div>
  );
}
