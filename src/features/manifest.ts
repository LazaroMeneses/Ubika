import type { LucideIcon } from 'lucide-react';
import {
  BookOpenCheck,
  FolderKanban,
  GitCommitHorizontal,
  LayoutDashboard,
  Library,
  MessageSquareText,
  Settings,
  Video,
} from 'lucide-react';

export interface WorkspaceModuleSpec {
  id:
    | 'dashboard'
    | 'memory'
    | 'assistant'
    | 'meetings'
    | 'projects'
    | 'decisions'
    | 'processes'
    | 'settings';
  label: string;
  shortLabel: string;
  path: string;
  icon: LucideIcon;
  primaryMobile: boolean;
  targetStage: number;
  summary: string;
  deliverables: string[];
}

export const WORKSPACE_MODULES: readonly WorkspaceModuleSpec[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Inicio',
    path: '/',
    icon: LayoutDashboard,
    primaryMobile: true,
    targetStage: 6,
    summary:
      'Resumen operativo real de la organización: documentos indexados, fuentes conectadas, consultas recientes, proyectos activos y decisiones registradas.',
    deliverables: [
      'Indicadores calculados exclusivamente desde tablas reales de Supabase',
      'Actividad reciente auditada desde activity_logs',
      'Estado de salud de fuentes e indexación documental',
    ],
  },
  {
    id: 'memory',
    label: 'Memory',
    shortLabel: 'Memoria',
    path: '/memory',
    icon: Library,
    primaryMobile: true,
    targetStage: 7,
    summary:
      'Repositorio central de conocimiento empresarial con carga segura a Supabase Storage, clasificación, metadatos y procesamiento trazable.',
    deliverables: [
      'Carga de archivos soportados con parser verificado (TXT, MD, PDF, DOCX)',
      'Ciclo de estados reales: Uploaded, Processing, Indexed y Failed',
      'Trazabilidad documento -> chunks y eliminación consistente bajo RLS',
    ],
  },
  {
    id: 'assistant',
    label: 'UBIKA Assistant',
    shortLabel: 'Asistente',
    path: '/assistant',
    icon: MessageSquareText,
    primaryMobile: true,
    targetStage: 8,
    summary:
      'Asistente conversacional de memoria empresarial con citas verificables, separación entre evidencia/inferencia/vacíos e historial persistido.',
    deliverables: [
      'Recuperación híbrida multi-tenant (Supabase FTS + pgvector)',
      'Adaptador desacoplado para Mycelium services/memory-api vía Edge Function proxy',
      'Modo Demostración separado y etiquetado para los 3 escenarios clave',
    ],
  },
  {
    id: 'meetings',
    label: 'Reuniones',
    shortLabel: 'Reuniones',
    path: '/meetings',
    icon: Video,
    primaryMobile: false,
    targetStage: 10,
    summary:
      'Salas de videollamada y voz en vivo dentro de UBIKA con transcripción atribuida por hablante y generación automática de actas, decisiones y proyectos con IA.',
    deliverables: [
      'Videollamadas WebRTC P2P multi-participante señalizadas con Supabase Realtime',
      'Transcripción en vivo en español y apuntes sincronizados en tiempo real',
      'Síntesis automática post-reunión con Gemini e indexación directa en Memory',
    ],
  },
  {
    id: 'projects',
    label: 'Projects',
    shortLabel: 'Proyectos',
    path: '/projects',
    icon: FolderKanban,
    primaryMobile: true,
    targetStage: 9,
    summary:
      'Gestión de proyectos operativos, responsables, estado actual, pendientes y vinculación directa con documentos y decisiones.',
    deliverables: [
      'CRUD de proyectos con aislamiento multi-tenant',
      'Asociación N:M con documentos y decisiones',
      'Alimentación directa del Caso de Uso 3 (Estado operativo)',
    ],
  },
  {
    id: 'decisions',
    label: 'Decisions',
    shortLabel: 'Decisiones',
    path: '/decisions',
    icon: GitCommitHorizontal,
    primaryMobile: false,
    targetStage: 9,
    summary:
      'Registro institucional de decisiones con fecha, responsable, proyecto vinculado, motivo, resultado esperado y soporte documental.',
    deliverables: [
      'Historial auditable de acuerdos y contexto de decisión',
      'Vinculación con proyectos y documentos de respaldo',
      'Alimentación directa del Caso de Uso 2 (Recuperación de decisiones)',
    ],
  },
  {
    id: 'processes',
    label: 'Processes',
    shortLabel: 'Procesos',
    path: '/processes',
    icon: BookOpenCheck,
    primaryMobile: false,
    targetStage: 9,
    summary:
      'Documentación estructurada de procedimientos internos, responsables, categorías, versionado y anexos documentales.',
    deliverables: [
      'Registro y consulta de procedimientos empresariales',
      'Clasificación por área y asignación de responsables',
      'Alimentación directa del Caso de Uso 1 (Incorporación de empleados)',
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Ajustes',
    path: '/settings',
    icon: Settings,
    primaryMobile: false,
    targetStage: 6,
    summary:
      'Administración de perfil personal, organización, miembros, roles (owner, admin, member, viewer) y configuración de cuenta.',
    deliverables: [
      'Edición de perfil y datos de organización',
      'Gestión de usuarios, invitaciones y control de permisos RBAC',
      'Diagnóstico de integraciones y sesión',
    ],
  },
] as const;

export function getModuleById(id: WorkspaceModuleSpec['id']): WorkspaceModuleSpec {
  const found = WORKSPACE_MODULES.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown UBIKA workspace module: ${id}`);
  }
  return found;
}
