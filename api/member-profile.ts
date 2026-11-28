import {
  applyCorsHeaders,
  createSupabaseAdminClient,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

type AllowedOrgRole = 'owner' | 'admin' | 'member' | 'viewer';

interface UpdateMemberProfileBody {
  organizationId?: string;
  membershipId?: string;
  fullName?: string;
  jobTitle?: string | null;
  department?: string | null;
  role?: AllowedOrgRole;
}

const VALID_ROLES = new Set<AllowedOrgRole>(['owner', 'admin', 'member', 'viewer']);

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authCheck = await verifySupabaseCaller(req);
  if (!authCheck.caller) {
    res.status(authCheck.status ?? 401).json({ error: authCheck.error ?? 'Unauthorized' });
    return;
  }

  const body = readJsonBody<UpdateMemberProfileBody>(req);
  const organizationId = body?.organizationId?.trim();
  const membershipId = body?.membershipId?.trim();
  const fullName = body?.fullName?.trim();

  if (!organizationId || !membershipId || !fullName || fullName.length < 2 || fullName.length > 120) {
    res.status(400).json({
      error: 'Se requieren organizationId, membershipId y un nombre válido (2–120 caracteres).',
    });
    return;
  }

  const jobTitle =
    typeof body?.jobTitle === 'string' && body.jobTitle.trim().length > 0
      ? body.jobTitle.trim().slice(0, 120)
      : null;
  const department =
    typeof body?.department === 'string' && body.department.trim().length > 0
      ? body.department.trim().slice(0, 120)
      : null;
  const requestedRole =
    body?.role && VALID_ROLES.has(body.role) ? body.role : undefined;

  // Verify caller is strictly an OWNER of this organization under caller's JWT & RLS
  const { data: callerMembership, error: callerErr } = await authCheck.caller.supabase
    .from('organization_members')
    .select('id, role')
    .eq('organization_id', organizationId)
    .eq('user_id', authCheck.caller.userId)
    .maybeSingle();

  if (callerErr || !callerMembership || callerMembership.role !== 'owner') {
    res.status(403).json({
      error:
        'Solo el Owner de la organización puede modificar el perfil, departamento o rol de los empleados.',
    });
    return;
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    res.status(503).json({
      code: 'CONFIG_MISSING',
      error: 'SUPABASE_SERVICE_ROLE_KEY no está configurada en el servidor.',
    });
    return;
  }

  // Locate target member within the SAME organization
  const { data: targetMember, error: targetErr } = await admin
    .from('organization_members')
    .select('id, user_id, role')
    .eq('id', membershipId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (targetErr || !targetMember) {
    res.status(404).json({ error: 'No se encontró al miembro dentro de esta organización.' });
    return;
  }

  const nextRole: AllowedOrgRole = requestedRole ?? (targetMember.role as AllowedOrgRole);

  // Prevent demoting the last Owner of the organization
  if (targetMember.role === 'owner' && nextRole !== 'owner') {
    const { count, error: countErr } = await admin
      .from('organization_members')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('role', 'owner');

    if (countErr || (count ?? 0) <= 1) {
      res.status(400).json({
        error: 'La organización debe mantener al menos un propietario (Owner).',
      });
      return;
    }
  }

  const { error: memberUpdateErr } = await admin
    .from('organization_members')
    .update({
      department,
      role: nextRole,
    })
    .eq('id', membershipId)
    .eq('organization_id', organizationId);

  if (memberUpdateErr) {
    res.status(500).json({ error: 'No fue posible actualizar la membresía del empleado.' });
    return;
  }

  const { error: profileUpdateErr } = await admin
    .from('profiles')
    .update({
      full_name: fullName,
      job_title: jobTitle,
      department,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetMember.user_id);

  if (profileUpdateErr) {
    res.status(500).json({ error: 'No fue posible actualizar los datos del perfil del empleado.' });
    return;
  }

  await admin.from('activity_logs').insert({
    organization_id: organizationId,
    actor_id: authCheck.caller.userId,
    action: 'member.profile_updated',
    entity_type: 'organization_member',
    entity_id: membershipId,
    metadata: {
      name: fullName,
      department,
      job_title: jobTitle,
      role: nextRole,
    },
  });

  res.status(200).json({ ok: true });
}
