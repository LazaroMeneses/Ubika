import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpenCheck,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  Maximize2,
  Network,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import {
  buildMemoryGraphModel,
  type MemoryEntityKind,
  type MemoryGraphNode,
  type WorkspaceMemoryInput,
} from '@/services/memory-intelligence.service';
import { cn } from '@/utils/cn';

interface MemoryKnowledgeGraphProps extends WorkspaceMemoryInput {
  isLoading?: boolean;
  onInspectDocument?: (documentId: string) => void;
  onSeedDemoCase?: () => void;
  isSeeding?: boolean;
}

const KIND_META: Record<
  MemoryEntityKind,
  {
    label: string;
    plural: string;
    fill: string;
    ring: string;
    badgeBg: string;
  }
> = {
  document: {
    label: 'Documento',
    plural: 'Documentos',
    fill: '#2563EB',
    ring: '#60A5FA',
    badgeBg: 'bg-electric/15 text-electric-dark border-electric/30',
  },
  project: {
    label: 'Proyecto',
    plural: 'Proyectos',
    fill: '#7C3AED',
    ring: '#A78BFA',
    badgeBg: 'bg-purple-500/15 text-purple-700 border-purple-400/30',
  },
  decision: {
    label: 'Decisión',
    plural: 'Decisiones',
    fill: '#10B981',
    ring: '#34D399',
    badgeBg: 'bg-mint/15 text-mint-dark border-mint/30',
  },
  process: {
    label: 'Proceso',
    plural: 'Procesos',
    fill: '#0EA5E9',
    ring: '#38BDF8',
    badgeBg: 'bg-sky-500/15 text-sky-700 border-sky-400/30',
  },
};

function renderKindIcon(kind: MemoryEntityKind, className = 'h-3.5 w-3.5') {
  switch (kind) {
    case 'document':
      return <FileText className={className} />;
    case 'project':
      return <FolderKanban className={className} />;
    case 'decision':
      return <GitCommitHorizontal className={className} />;
    case 'process':
      return <BookOpenCheck className={className} />;
  }
}

function truncateLabel(text: string, max = 24): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function MemoryKnowledgeGraph({
  documents,
  projects,
  decisions,
  processes,
  isLoading = false,
  onInspectDocument,
  onSeedDemoCase,
  isSeeding = false,
}: MemoryKnowledgeGraphProps) {
  const navigate = useNavigate();
  const [kindFilter, setKindFilter] = useState<'all' | 'alerts' | MemoryEntityKind>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);

  const graph = useMemo(
    () => buildMemoryGraphModel({ documents, projects, decisions, processes }),
    [documents, projects, decisions, processes],
  );

  const activeFocusId = hoveredNodeId ?? selectedNodeId;

  const visibleNodeIds = useMemo(() => {
    if (kindFilter === 'all') {
      return new Set(graph.nodes.map((n) => n.id));
    }
    const directMatches = new Set(
      graph.nodes
        .filter((n) => (kindFilter === 'alerts' ? n.isAlert : n.kind === kindFilter))
        .map((n) => n.id),
    );
    // Keep 1-hop neighbors visible so relational context is preserved
    for (const edge of graph.edges) {
      if (directMatches.has(edge.source)) directMatches.add(edge.target);
      else if (directMatches.has(edge.target)) directMatches.add(edge.source);
    }
    return directMatches;
  }, [graph.edges, graph.nodes, kindFilter]);

  const visibleNodes = useMemo(
    () => graph.nodes.filter((n) => visibleNodeIds.has(n.id)),
    [graph.nodes, visibleNodeIds],
  );

  const visibleEdges = useMemo(
    () =>
      graph.edges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target),
      ),
    [graph.edges, visibleNodeIds],
  );

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const selectedNode: MemoryGraphNode | null = useMemo(() => {
    if (selectedNodeId && nodeById.has(selectedNodeId)) {
      return nodeById.get(selectedNodeId) ?? null;
    }
    return visibleNodes[0] ?? null;
  }, [nodeById, selectedNodeId, visibleNodes]);

  const focusNeighborIds = useMemo(() => {
    const targetId = activeFocusId ?? selectedNode?.id ?? null;
    if (!targetId) return new Set<string>();
    const set = new Set<string>([targetId]);
    for (const edge of graph.edges) {
      if (edge.source === targetId) set.add(edge.target);
      if (edge.target === targetId) set.add(edge.source);
    }
    return set;
  }, [activeFocusId, graph.edges, selectedNode?.id]);

  const selectedConnections = useMemo(() => {
    if (!selectedNode) return [];
    const items: Array<{ node: MemoryGraphNode; relation: string }> = [];
    for (const edge of graph.edges) {
      if (edge.source === selectedNode.id) {
        const other = nodeById.get(edge.target);
        if (other) items.push({ node: other, relation: edge.relationLabel });
      } else if (edge.target === selectedNode.id) {
        const other = nodeById.get(edge.source);
        if (other) items.push({ node: other, relation: edge.relationLabel });
      }
    }
    return items;
  }, [graph.edges, nodeById, selectedNode]);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <div className="h-[420px] animate-pulse rounded-xl bg-surface-subtle" />
        </CardContent>
      </Card>
    );
  }

  if (graph.nodes.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon={<Network className="h-5 w-5" />}
          title="Tu grafo de memoria aún está vacío"
          description="Sube documentos o vincula proyectos, decisiones y procesos para visualizar en tiempo real cómo se conecta el conocimiento operativo de tu empresa."
        />
        {onSeedDemoCase && (
          <div className="flex justify-center">
            <Button onClick={onSeedDemoCase} isLoading={isSeeding}>
              <Sparkles className="h-4 w-4" />
              Cargar caso empresarial realista (1 clic)
            </Button>
          </div>
        )}
      </div>
    );
  }

  const viewWidth = Math.round(1000 / zoom);
  const viewHeight = Math.round(680 / zoom);
  const viewX = Math.round((1000 - viewWidth) / 2);
  const viewY = Math.round((680 - viewHeight) / 2);

  return (
    <div className="space-y-4">
      {/* Top Filter & Metrics Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todo (${graph.nodes.length})` },
              { id: 'document', label: `Documentos (${graph.counts.documents})` },
              { id: 'project', label: `Proyectos (${graph.counts.projects})` },
              { id: 'decision', label: `Decisiones (${graph.counts.decisions})` },
              { id: 'process', label: `Procesos (${graph.counts.processes})` },
              {
                id: 'alerts',
                label: `Alertas (${graph.nodes.filter((n) => n.isAlert).length})`,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setKindFilter(pill.id)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer',
                kindFilter === pill.id
                  ? 'bg-navy text-cloud'
                  : 'bg-cloud text-ink-secondary hover:bg-surface-subtle hover:text-navy',
              )}
            >
              {pill.id === 'alerts' && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <span className="font-mono text-[11px] text-ink-muted">
            {graph.counts.edges} vínculos activos ·{' '}
            {graph.nodes.length - graph.counts.isolatedNodes}/{graph.nodes.length} conectados
          </span>
          <div className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-cloud p-0.5">
            <button
              type="button"
              aria-label="Alejar grafo"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-ink-secondary hover:bg-surface hover:text-navy cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Restablecer vista"
              onClick={() => setZoom(1)}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-ink-secondary hover:bg-surface hover:text-navy cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Acercar grafo"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-ink-secondary hover:bg-surface hover:text-navy cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Constellation Canvas + Live Node Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-2xl border border-navy/20 bg-[#0B1220] shadow-[var(--shadow-card)] lg:col-span-8">
          {/* Legend Overlay */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0B1220]/85 px-3 py-1.5 backdrop-blur-md">
            {(Object.keys(KIND_META) as MemoryEntityKind[]).map((kind) => (
              <span key={kind} className="inline-flex items-center gap-1.5 text-[11px] text-slate-200">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: KIND_META[kind].fill }}
                />
                {KIND_META[kind].plural}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300">
              <span className="h-2.5 w-2.5 rounded-full border border-amber-300 bg-amber-500/40" />
              Riesgo / Reemplazada
            </span>
          </div>

          <svg
            viewBox={`${viewX} ${viewY} ${viewWidth} ${viewHeight}`}
            role="img"
            aria-label="Grafo interactivo de memoria empresarial conectada"
            className="h-[370px] w-full select-none sm:h-[490px]"
          >
            <defs>
              <radialGradient id="ubikaGraphGlow" cx="50%" cy="50%" r="55%">
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                <stop offset="60%" stopColor="#10B981" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#0B1220" stopOpacity="0" />
              </radialGradient>
              <pattern id="ubikaDots" width="32" height="32" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="rgba(148, 163, 184, 0.14)" />
              </pattern>
            </defs>

            <rect x="0" y="0" width="1000" height="680" fill="url(#ubikaDots)" />
            <ellipse cx="500" cy="340" rx="410" ry="270" fill="url(#ubikaGraphGlow)" />

            {/* Orbital Guide Rings */}
            <ellipse
              cx="500"
              cy="340"
              rx="170"
              ry="125"
              fill="none"
              stroke="rgba(148, 163, 184, 0.12)"
              strokeDasharray="4 6"
            />
            <ellipse
              cx="500"
              cy="340"
              rx="355"
              ry="242"
              fill="none"
              stroke="rgba(148, 163, 184, 0.10)"
              strokeDasharray="4 8"
            />

            {/* Relational Edges */}
            {visibleEdges.map((edge) => {
              const source = nodeById.get(edge.source);
              const target = nodeById.get(edge.target);
              if (!source || !target) return null;

              const targetFocusId = activeFocusId ?? selectedNode?.id ?? null;
              const isHighlighted =
                targetFocusId === edge.source || targetFocusId === edge.target;
              const isDimmed = Boolean(targetFocusId) && !isHighlighted;

              return (
                <line
                  key={edge.id}
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  stroke={isHighlighted ? '#34D399' : 'rgba(148, 163, 184, 0.34)'}
                  strokeWidth={isHighlighted ? 2.6 : 1.3}
                  strokeOpacity={isDimmed ? 0.16 : 0.92}
                  strokeDasharray={isHighlighted ? undefined : '3 3'}
                />
              );
            })}

            {/* Entity Nodes */}
            {visibleNodes.map((node) => {
              const meta = KIND_META[node.kind];
              const isSelected = selectedNode?.id === node.id;
              const isInNeighborhood =
                focusNeighborIds.size === 0 || focusNeighborIds.has(node.id);
              const baseRadius = node.kind === 'document' ? 17 : 15;
              const radius = baseRadius + Math.min(6, node.degree * 1.4);

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onClick={() => setSelectedNodeId(node.id)}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  className="cursor-pointer transition-opacity"
                  style={{ opacity: isInNeighborhood ? 1 : 0.25 }}
                >
                  {node.isAlert && (
                    <circle
                      r={radius + 9}
                      fill="rgba(245, 158, 11, 0.16)"
                      stroke="#F59E0B"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                    />
                  )}

                  {isSelected && (
                    <circle
                      r={radius + 6}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={2.2}
                    />
                  )}

                  <circle
                    r={radius}
                    fill={meta.fill}
                    stroke={node.isAlert ? '#FBBF24' : meta.ring}
                    strokeWidth={2.2}
                  />

                  <text
                    textAnchor="middle"
                    dy="4"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {node.degree}
                  </text>

                  <g transform={`translate(0, ${radius + 16})`}>
                    <rect
                      x={-84}
                      y={-10}
                      width={168}
                      height={20}
                      rx={6}
                      fill="rgba(15, 23, 42, 0.86)"
                      stroke={isSelected ? '#60A5FA' : 'rgba(148, 163, 184, 0.22)'}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dy="3.5"
                      fill="#F8FAFC"
                      fontSize="10.5"
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {truncateLabel(node.label, 25)}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Right Column: Live Node Inspector */}
        <Card className="lg:col-span-4">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-4 sm:p-5">
            {selectedNode ? (
              <>
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                        KIND_META[selectedNode.kind].badgeBg,
                      )}
                    >
                      {renderKindIcon(selectedNode.kind, 'h-3 w-3')}
                      {KIND_META[selectedNode.kind].label}
                    </span>
                    <Badge variant={selectedNode.isAlert ? 'warning' : 'verified'}>
                      {selectedNode.statusLabel}
                    </Badge>
                  </div>

                  <div>
                    <h3 className="font-sans text-base font-bold leading-snug text-navy">
                      {selectedNode.label}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                      {selectedNode.subtitle}
                    </p>
                  </div>

                  <p className="rounded-xl border border-border-subtle bg-cloud/80 p-3 text-xs leading-relaxed text-ink-secondary">
                    {selectedNode.summary}
                  </p>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-navy">
                        Conexiones directas ({selectedConnections.length})
                      </span>
                      {selectedConnections.length === 0 && (
                        <span className="font-mono text-[10px] text-amber-600">Nodo aislado</span>
                      )}
                    </div>

                    {selectedConnections.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border-subtle p-3 text-xs text-ink-muted">
                        Este registro aún no está vinculado con documentos u otras entidades. Vincúlalo para ampliar la trazabilidad.
                      </p>
                    ) : (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {selectedConnections.map(({ node, relation }) => (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => setSelectedNodeId(node.id)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-2 text-left transition-colors hover:border-electric hover:bg-cloud cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-navy">{node.label}</p>
                              <p className="font-mono text-[10px] text-ink-muted">
                                {KIND_META[node.kind].label} · {relation}
                              </p>
                            </div>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 border-t border-border-subtle pt-3">
                  {selectedNode.kind === 'document' && onInspectDocument ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      onClick={() => onInspectDocument(selectedNode.entityId)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Inspeccionar fragmentos del documento
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      onClick={() => navigate(selectedNode.modulePath)}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Abrir en módulo correspondiente
                    </Button>
                  )}

                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      const prompt = `Analiza el impacto operativo, vínculos y posibles vacíos alrededor de ${KIND_META[selectedNode.kind].label.toLowerCase()} «${selectedNode.label}» en nuestra organización.`;
                      navigate(`/assistant?prompt=${encodeURIComponent(prompt)}`);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Consultar impacto en Copiloto
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-xs text-ink-muted">
                Selecciona cualquier nodo del grafo para inspeccionar sus relaciones.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
