import {
  applyCorsHeaders,
  createSupabaseAdminClient,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

type AllowedOrgRole = 'owner' | 'admin' | 'member' | 'viewer';

interface MemberProfileOrInviteBody {
  action?: 'update_profile' | 'accept_invitation';
  // For action === 'accept_invitation'
  inviteCode?: string;
  // For action === 'update_profile' (default)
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

  const body = readJsonBody<MemberProfileOrInviteBody>(req);
  const admin = createSupabaseAdminClient();
  if (!admin) {
    res.status(503).json({
      code: 'CONFIG_MISSING',
      error: 'SUPABASE_SERVICE_ROLE_KEY no está configurada en el servidor.',
    });
    return;
  }

  // ---------------------------------------------------------------------------
  // Action A: Invited employee joins with ONLY the invite code
  // Applies the exact role, department, and jobTitle pre-assigned by the Owner.
  // ---------------------------------------------------------------------------
  if (body?.action === 'accept_invitation') {
    const cleanCode = body.inviteCode?.trim();
    if (!cleanCode || cleanCode.length < 8) {
      res.status(400).json({ error: 'Ingresa un código de invitación válido.' });
      return;
    }

    const { data: invitation, error: invErr } = await admin
      .from('organization_invitations')
      .select('*')
      .eq('invite_code', cleanCode)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (invErr || !invitation) {
      res.status(404).json({ error: 'Invitación inválida, expirada o ya utilizada.' });
      return;
    }

    const callerEmail = (authCheck.caller.email ?? '').trim().toLowerCase();
    if (!callerEmail || invitation.email.trim().toLowerCase() !== callerEmail) {
      res.status(403).json({
        error: 'Este código de invitación fue emitido para otro correo electrónico.',
      });
      return;
    }

    // Read Owner-preassigned department & job_title (from invitation columns or activity_logs metadata)
    const rawInvRecord = invitation as Record<string, unknown>;
    let assignedDepartment =
      typeof rawInvRecord.department === 'string' && rawInvRecord.department.trim()
        ? rawInvRecord.department.trim()
        : null;
    let assignedJobTitle =
      typeof rawInvRecord.job_title === 'string' && rawInvRecord.job_title.trim()
        ? rawInvRecord.job_title.trim()
        : null;

    if (!assignedDepartment || !assignedJobTitle) {
      const { data: inviteLog } = await admin
        .from('activity_logs')
        .select('metadata')
        .eq('organization_id', invitation.organization_id)
        .eq('entity_type', 'organization_invitation')
        .eq('entity_id', invitation.id)
        .eq('action', 'invitation.created')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (inviteLog?.metadata && typeof inviteLog.metadata === 'object') {
        const meta = inviteLog.metadata as Record<string, unknown>;
        if (!assignedDepartment && typeof meta.department === 'string' && meta.department.trim()) {
          assignedDepartment = meta.department.trim();
        }
        if (!assignedJobTitle && typeof meta.job_title === 'string' && meta.job_title.trim()) {
          assignedJobTitle = meta.job_title.trim();
        }
      }
    }

    const { data: existingProfile } = await admin
      .from('profiles')
      .select('full_name, default_organization_id')
      .eq('id', authCheck.caller.userId)
      .maybeSingle();

    const { data: memberRow, error: memberInsertErr } = await admin
      .from('organization_members')
      .upsert(
        {
          organization_id: invitation.organization_id,
          user_id: authCheck.caller.userId,
          role: invitation.role,
          department: assignedDepartment,
          invited_by: invitation.invited_by,
        },
        { onConflict: 'organization_id,user_id' },
      )
      .select('id, role')
      .single();

    if (memberInsertErr || !memberRow) {
      res.status(500).json({ error: 'No fue posible registrar tu membresía en la organización.' });
      return;
    }

    await admin
      .from('organization_invitations')
      .update({
        accepted_by: authCheck.caller.userId,
        accepted_at: new Date().toISOString(),
      })
      .eq('id', invitation.id);

    await admin
      .from('profiles')
      .update({
        department: assignedDepartment,
        job_title: assignedJobTitle,
        default_organization_id:
          existingProfile?.default_organization_id ?? invitation.organization_id,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', authCheck.caller.userId);

    await admin.from('activity_logs').insert({
      organization_id: invitation.organization_id,
      actor_id: authCheck.caller.userId,
      action: 'member.joined',
      entity_type: 'organization_member',
      entity_id: memberRow.id,
      metadata: {
        role: memberRow.role,
        department: assignedDepartment,
        job_title: assignedJobTitle,
        name: existingProfile?.full_name || callerEmail,
      },
    });

    res.status(200).json({
      ok: true,
      organizationId: invitation.organization_id,
      role: memberRow.role,
      department: assignedDepartment,
      jobTitle: assignedJobTitle,
    });
    return;
  }

  // ---------------------------------------------------------------------------
  // Action B: Owner updates an existing employee's profile, department, and role
  // ---------------------------------------------------------------------------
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
