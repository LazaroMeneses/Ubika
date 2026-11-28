import type { SelectOption } from '@/components/ui/Select';
import type { ConnectedSourceType, DocumentStatus } from '@/types/domain';

export const DOCUMENT_CATEGORIES: readonly SelectOption[] = [
  { value: 'Operaciones', label: 'Operaciones y procedimientos' },
  { value: 'RRHH y Talento', label: 'RRHH y Talento (Onboarding)' },
  { value: 'Proyectos', label: 'Proyectos y entregables' },
  { value: 'Decisiones y Actas', label: 'Decisiones y actas de reunión' },
  { value: 'Finanzas y Legal', label: 'Finanzas, compras y legal' },
  { value: 'Tecnología', label: 'Tecnología e ingeniería' },
  { value: 'General', label: 'General' },
] as const;

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  uploaded: 'Uploaded',
  processing: 'Processing',
  indexed: 'Indexed',
  failed: 'Failed',
};

export const SOURCE_TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'manual_upload', label: 'Carga directa en UBIKA' },
  { value: 'mycelium_graph', label: 'Mycelium Graph API (solo lectura)' },
  { value: 'google_drive', label: 'Google Drive (catálogo / pendiente sync)' },
  { value: 'notion', label: 'Notion (catálogo / pendiente sync)' },
  { value: 'slack', label: 'Slack (catálogo / pendiente sync)' },
  { value: 'custom', label: 'Otra fuente interna' },
] as const;

export const SOURCE_TYPE_LABELS: Record<ConnectedSourceType, string> = {
  manual_upload: 'Carga directa',
  mycelium_graph: 'Mycelium Graph',
  google_drive: 'Google Drive',
  notion: 'Notion',
  slack: 'Slack',
  custom: 'Fuente interna',
};

export const VERIFIED_FORMAT_DESCRIPTIONS = [
  { ext: '.pdf', label: 'PDF', parser: 'Extractor pdfjs-dist (texto seleccionable por página)' },
  { ext: '.docx', label: 'DOCX', parser: 'Extractor mammoth (texto estructurado Word)' },
  { ext: '.txt', label: 'TXT', parser: 'Decodificador UTF-8 nativo' },
  { ext: '.md', label: 'MD', parser: 'Parser Markdown UTF-8 con detección de secciones' },
] as const;
