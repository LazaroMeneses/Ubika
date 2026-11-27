import type { SelectOption } from '@/components/ui/Select';

export const COMPANY_SIZE_OPTIONS: readonly SelectOption[] = [
  { value: '1-10', label: '1 – 10 personas' },
  { value: '11-50', label: '11 – 50 personas' },
  { value: '51-200', label: '51 – 200 personas' },
  { value: '201-500', label: '201 – 500 personas' },
  { value: '500+', label: 'Más de 500 personas' },
] as const;

export const DEPARTMENT_OPTIONS: readonly SelectOption[] = [
  { value: 'Operaciones', label: 'Operaciones' },
  { value: 'Dirección General', label: 'Dirección General' },
  { value: 'Producto e Ingeniería', label: 'Producto e Ingeniería' },
  { value: 'Personas y Talento (RRHH)', label: 'Personas y Talento (RRHH)' },
  { value: 'Finanzas y Administración', label: 'Finanzas y Administración' },
  { value: 'Comercial y Éxito de Clientes', label: 'Comercial y Éxito de Clientes' },
  { value: 'Legal y Cumplimiento', label: 'Legal y Cumplimiento' },
  { value: 'Otro', label: 'Otro departamento' },
] as const;

export const INFORMATION_PAIN_POINTS = [
  'Conocimiento disperso en múltiples herramientas y carpetas',
  'Decisiones de reuniones que se pierden o no quedan trazadas',
  'Onboarding lento para nuevos integrantes del equipo',
  'Procesos internos desactualizados o sin responsable claro',
  'Dependencia excesiva de personas clave para responder dudas',
  'Falta de visibilidad consolidada de proyectos y pendientes',
] as const;

export const KNOWLEDGE_SOURCE_OPTIONS = [
  'Documentos internos (PDF / DOCX / TXT)',
  'Google Drive / Workspace',
  'Microsoft SharePoint / OneDrive',
  'Notion / Confluence',
  'Slack / Microsoft Teams',
  'Correo electrónico corporativo',
  'Actas y minutas de reuniones',
] as const;

export const UBIKA_GOAL_OPTIONS = [
  'Centralizar y consultar procedimientos operativos',
  'Recuperar decisiones pasadas con fecha, motivo y responsables',
  'Obtener visibilidad rápida del estado de proyectos y pendientes',
  'Acelerar la incorporación de nuevos empleados',
  'Construir memoria compartida segura entre áreas',
] as const;
