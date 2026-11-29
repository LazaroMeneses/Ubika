import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  LayoutDashboard,
  Network,
  Search,
  Settings,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useOrganizationDecisions } from '@/features/decisions/hooks';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import { useOrganizationProcesses } from '@/features/processes/hooks';
import { useOrganizationProjects } from '@/features/projects/hooks';
import { cn } from '@/utils/cn';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  organizationId: string | undefined;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export function CommandPalette({ open, onClose, organizationId }: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const docsQuery = useOrganizationDocuments(open ? organizationId : undefined);
  const projectsQuery = useOrganizationProjects(open ? organizationId : undefined);
  const decisionsQuery = useOrganizationDecisions(open ? organizationId : undefined);
  const processesQuery = useOrganizationProcesses(open ? organizationId : undefined);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    if (query.trim().length >= 3) {
      list.push({
        id: 'ask-ai',
        group: 'Copiloto IA',
        title: `Preguntar a UBIKA: “${query.trim()}”`,
        subtitle: 'Consultar evidencia citada o ejecutar acción en el Asistente',
        icon: <Sparkles className="h-4 w-4 text-electric" />,
        onSelect: () => {
          navigate(`/assistant?prompt=${encodeURIComponent(query.trim())}`);
          onClose();
        },
      });
    }

    const quickNav: PaletteItem[] = [
      {
        id: 'nav-meetings',
        group: 'Navegación rápida',
        title: 'Ir a Sala de Reuniones en Vivo',
        subtitle: 'Videollamadas del equipo con transcripción y resumen automático IA',
        icon: <Video className="h-4 w-4 text-mint-dark" />,
        onSelect: () => {
          navigate('/meetings');
          onClose();
        },
      },
      {
        id: 'nav-graph',
        group: 'Navegación rápida',
        title: 'Abrir Grafo vivo de Memoria Conectada',
        subtitle: 'Mapa interactivo de documentos, decisiones, proyectos y procesos',
        icon: <Network className="h-4 w-4 text-electric" />,
        onSelect: () => {
          navigate('/memory?tab=graph');
          onClose();
        },
      },
      {
        id: 'nav-assistant',
        group: 'Navegación rápida',
        title: 'Ir al Copiloto Operativo (Assistant)',
        subtitle: 'Consultas con citas, reportes ejecutivos y acciones reales',
        icon: <Sparkles className="h-4 w-4 text-mint-dark" />,
        onSelect: () => {
          navigate('/assistant');
          onClose();
        },
      },
      {
        id: 'nav-dashboard',
        group: 'Navegación rápida',
        title: 'Ir al Dashboard y Radar de Brechas',
        subtitle: 'Resumen ejecutivo e indicadores multi-tenant en vivo',
        icon: <LayoutDashboard className="h-4 w-4 text-navy" />,
        onSelect: () => {
          navigate('/');
          onClose();
        },
      },
      {
        id: 'nav-settings',
        group: 'Navegación rápida',
        title: 'Configuración de Equipo e Invitaciones',
        subtitle: 'Roles, departamentos y códigos de acceso',
        icon: <Settings className="h-4 w-4 text-ink-secondary" />,
        onSelect: () => {
          navigate('/settings');
          onClose();
        },
      },
    ];

    for (const navItem of quickNav) {
      if (
        !q ||
        navItem.title.toLowerCase().includes(q) ||
        navItem.subtitle.toLowerCase().includes(q)
      ) {
        list.push(navItem);
      }
    }

    for (const doc of (docsQuery.data ?? []).slice(0, 25)) {
      if (
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        (doc.category ?? '').toLowerCase().includes(q) ||
        doc.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        list.push({
          id: `doc-${doc.id}`,
          group: 'Documentos',
          title: doc.title,
          subtitle: `${doc.category ?? 'General'} · ${doc.chunkCount} fragmentos`,
          icon: <FileText className="h-4 w-4 text-electric" />,
          onSelect: () => {
            navigate('/memory');
            onClose();
          },
        });
      }
    }

    for (const prj of (projectsQuery.data ?? []).slice(0, 20)) {
      if (
        !q ||
        prj.name.toLowerCase().includes(q) ||
        (prj.code ?? '').toLowerCase().includes(q) ||
        (prj.description ?? '').toLowerCase().includes(q)
      ) {
        list.push({
          id: `prj-${prj.id}`,
          group: 'Proyectos',
          title: prj.name,
          subtitle: `${prj.code ? `${prj.code} · ` : ''}Estado: ${prj.status}`,
          icon: <FolderKanban className="h-4 w-4 text-purple-600" />,
          onSelect: () => {
            navigate('/projects');
            onClose();
          },
        });
      }
    }

    for (const dec of (decisionsQuery.data ?? []).slice(0, 20)) {
      if (
        !q ||
        dec.title.toLowerCase().includes(q) ||
        dec.rationale.toLowerCase().includes(q)
      ) {
        list.push({
          id: `dec-${dec.id}`,
          group: 'Decisiones',
          title: dec.title,
          subtitle: `${dec.decisionDate} · ${dec.status}`,
          icon: <GitCommitHorizontal className="h-4 w-4 text-mint-dark" />,
          onSelect: () => {
            navigate('/decisions');
            onClose();
          },
        });
      }
    }

    for (const proc of (processesQuery.data ?? []).slice(0, 20)) {
      if (
        !q ||
        proc.title.toLowerCase().includes(q) ||
        proc.category.toLowerCase().includes(q) ||
        proc.summary.toLowerCase().includes(q)
      ) {
        list.push({
          id: `proc-${proc.id}`,
          group: 'Procesos',
          title: proc.title,
          subtitle: `${proc.category} · v${proc.version} (${proc.steps.length} pasos)`,
          icon: <BookOpenCheck className="h-4 w-4 text-sky-600" />,
          onSelect: () => {
            navigate('/processes');
            onClose();
          },
        });
      }
    }

    return list.slice(0, 18);
  }, [
    decisionsQuery.data,
    docsQuery.data,
    navigate,
    onClose,
    processesQuery.data,
    projectsQuery.data,
    query,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          items.length > 0 ? (prev - 1 + items.length) % items.length : 0,
        );
      } else if (event.key === 'Enter' && items[activeIndex]) {
        event.preventDefault();
        items[activeIndex]?.onSelect();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, items, onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-14 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global de UBIKA"
    >
      <div
        className="fixed inset-0 bg-navy/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative flex max-h-[76dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[var(--shadow-elevated)]">
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-border-subtle px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-electric" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca documentos, proyectos, decisiones o escribe una orden para la IA..."
            aria-label="Buscar en toda la memoria empresarial"
            className="min-w-0 flex-1 bg-transparent text-sm text-navy placeholder:text-neutral-gray focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador global"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-navy cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">
              Sin coincidencias. Escribe al menos 3 letras para preguntarle directamente a UBIKA IA.
            </p>
          ) : (
            <div className="space-y-1">
              {items.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer',
                      isSelected ? 'bg-cloud text-navy' : 'hover:bg-cloud/60',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-semibold text-navy">{item.title}</p>
                          <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink-muted">
                            {item.group}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-ink-secondary">{item.subtitle}</p>
                      </div>
                    </div>
                    <ArrowRight
                      className={cn(
                        'h-3.5 w-3.5 shrink-0 transition-transform',
                        isSelected ? 'translate-x-0.5 text-electric' : 'text-ink-muted',
                      )}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <footer className="hidden items-center justify-between border-t border-border-subtle bg-cloud/70 px-4 py-2 text-[11px] text-ink-muted sm:flex">
          <span>Usa ↑↓ para navegar y Enter para abrir</span>
          <span className="font-mono">ESC para cerrar</span>
        </footer>
      </div>
    </div>
  );
}
