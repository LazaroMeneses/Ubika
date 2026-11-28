const ACTION_DESCRIPTIONS: Record<string, string> = {
  'organization.created': 'creó el espacio de la organización',
  'organization.updated': 'actualizó la configuración de la organización',
  'profile.updated': 'actualizó su perfil personal',
  'member.joined': 'se unió a la organización',
  'member.role_updated': 'actualizó el rol de un miembro',
  'member.profile_updated': 'actualizó el perfil laboral de un colaborador',
  'member.removed': 'removió a un miembro del equipo',
  'invitation.created': 'generó una invitación para un nuevo miembro',
  'invitation.revoked': 'revocó una invitación pendiente',
  'document.uploaded': 'incorporó un nuevo documento a la memoria',
  'document.indexed': 'indexó un documento en la memoria empresarial',
  'document.updated': 'actualizó la clasificación de un documento',
  'document.deleted': 'eliminó un documento de la memoria',
  'source.created': 'registró una fuente de conocimiento',
  'assistant.queried': 'consultó la memoria empresarial en UBIKA Assistant',
  'project.created': 'registró un nuevo proyecto',
  'project.updated': 'actualizó un proyecto operativo',
  'project.deleted': 'eliminó un proyecto',
  'decision.created': 'documentó una decisión empresarial',
  'decision.updated': 'actualizó una decisión registrada',
  'decision.deleted': 'eliminó una decisión',
  'process.created': 'documentó un procedimiento operativo',
  'process.updated': 'actualizó un procedimiento operativo',
  'process.deleted': 'eliminó un procedimiento operativo',
  'account.deleted': 'eliminó permanentemente su cuenta personal',
};

export function describeActivityAction(
  action: string,
  metadata?: Record<string, unknown>,
): string {
  const base = ACTION_DESCRIPTIONS[action] ?? `registró actividad (${action})`;
  const detail =
    (typeof metadata?.title === 'string' && metadata.title) ||
    (typeof metadata?.name === 'string' && metadata.name) ||
    (typeof metadata?.email === 'string' && metadata.email) ||
    null;

  return detail ? `${base}: ${detail}` : base;
}
