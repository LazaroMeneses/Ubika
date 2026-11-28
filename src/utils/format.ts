import type { OrganizationRole } from '@/types/domain';

export const ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Miembro',
  viewer: 'Lector',
};

export const ROLE_DESCRIPTIONS: Record<OrganizationRole, string> = {
  owner:
    'Control total de la organización, perfiles/departamentos de empleados, roles, fuentes y eliminación.',
  admin: 'Administra datos de la organización, invita miembros y modera documentos y fuentes.',
  member: 'Sube documentos, consulta el asistente y gestiona proyectos, decisiones y procesos.',
  viewer: 'Acceso de solo lectura a la memoria empresarial y consultas al asistente.',
};

export function canEditEmployeeProfiles(role: OrganizationRole | null): boolean {
  return role === 'owner';
}

export function canManageOrganization(role: OrganizationRole | null): boolean {
  return role === 'owner' || role === 'admin';
}

export function canManageMembers(role: OrganizationRole | null): boolean {
  return role === 'owner' || role === 'admin';
}

export function canWriteWorkspaceContent(role: OrganizationRole | null): boolean {
  return role === 'owner' || role === 'admin' || role === 'member';
}

export interface RolePermissionRow {
  capability: string;
  owner: boolean;
  admin: boolean;
  member: boolean;
  viewer: boolean;
}

export const ROLE_PERMISSION_MATRIX: readonly RolePermissionRow[] = [
  {
    capability: 'Consultar memoria, proyectos, decisiones y procesos de la organización',
    owner: true,
    admin: true,
    member: true,
    viewer: true,
  },
  {
    capability: 'Realizar consultas y crear hilos en UBIKA Assistant',
    owner: true,
    admin: true,
    member: true,
    viewer: true,
  },
  {
    capability: 'Subir documentos y crear/editar proyectos, decisiones y procesos',
    owner: true,
    admin: true,
    member: true,
    viewer: false,
  },
  {
    capability: 'Eliminar documentos de terceros y administrar fuentes conectadas',
    owner: true,
    admin: true,
    member: false,
    viewer: false,
  },
  {
    capability: 'Editar datos de la organización e invitar nuevos miembros',
    owner: true,
    admin: true,
    member: false,
    viewer: false,
  },
  {
    capability: 'Modificar perfil laboral, cargo, departamento y rol de los empleados',
    owner: true,
    admin: false,
    member: false,
    viewer: false,
  },
] as const;

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('es', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function formatRelativeTime(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';

  const diffSeconds = Math.round((parsed.getTime() - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

  if (absSeconds < 60) return rtf.format(diffSeconds, 'second');
  const diffMinutes = Math.round(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');

  return formatShortDate(isoDate);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
