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

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const hexMatch = trimmed.replace(/-/g, '').match(/[0-9a-f]{32}/i);
  if (hexMatch) {
    return hexMatch[0].toLowerCase();
  }
  return trimmed.replace(/\s+/g, '').toLowerCase();
}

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
  const callerSupabase = authCheck.caller.supabase;
  const admin = createSupabaseAdminClient();

  // ---------------------------------------------------------------------------
  // Action A: Invited employee joins with ONLY the invite code.
  // Uses SECURITY DEFINER RPC `accept_organization_invitation` under caller JWT
  // so it never fails even if `service_role` lacks explicit table GRANTs, then
  // applies the Owner-preassigned department & jobTitle automatically.
  // ---------------------------------------------------------------------------
  if (body?.action === 'accept_invitation') {
    const rawCode = body.inviteCode ?? '';
    const cleanCode = normalizeInviteCode(rawCode);
    if (!cleanCode || cleanCode.length < 8) {
      res.status(400).json({ error: 'Ingresa un código de invitación válido.' });
      return;
    }

    const callerEmail = (authCheck.caller.email ?? '').trim().toLowerCase();
    if (!callerEmail) {
      res.status(400).json({ error: 'Tu sesión no tiene un correo electrónico válido.' });
      return;
    }

    // Ensure profile row exists with caller's email before RPC email verification runs
    await callerSupabase
      .from('profiles')
      .upsert(
        {
          id: authCheck.caller.userId,
          email: callerEmail,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );

    // Execute SECURITY DEFINER RPC (runs as table owner `postgres`, bypassing table-grant gaps)
    const { data: memberRow, error: rpcErr } = await callerSupabase.rpc(
      'accept_organization_invitation',
      {
        p_invite_code: cleanCode,
        p_full_name: '',
        p_job_title: '',
        p_department: '',
      },
    );

    if (rpcErr || !memberRow) {
      const msg = (rpcErr?.message ?? '').toLowerCase();
      if (msg.includes('otro correo')) {
        res.status(403).json({
          error:
            'Este código fue generado para otro correo electrónico. Inicia sesión con el correo exacto al que fue enviada la invitación.',
        });
        return;
      }
      res.status(404).json({
        error: 'Invitación inválida, expirada o ya utilizada.',
      });
      return;
    }

    const joinedOrgId = (memberRow as { organization_id: string }).organization_id;
    const joinedRole = (memberRow as { role: string }).role;

    // Now caller is a verified member of joinedOrgId -> read Owner-assigned department & job_title
    let assignedDepartment: string | null = null;
    let assignedJobTitle: string | null = null;

    const { data: inviteLogs } = await callerSupabase
      .from('activity_logs')
      .select('metadata')
      .eq('organization_id', joinedOrgId)
      .eq('entity_type', 'organization_invitation')
      .eq('action', 'invitation.created')
      .order('created_at', { ascending: false })
      .limit(25);

    for (const log of inviteLogs ?? []) {
      if (log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata)) {
        const meta = log.metadata as Record<string, unknown>;
        const logEmail = typeof meta.email === 'string' ? meta.email.trim().toLowerCase() : '';
        if (logEmail === callerEmail) {
          if (typeof meta.department === 'string' && meta.department.trim()) {
            assignedDepartment = meta.department.trim();
          }
          if (typeof meta.job_title === 'string' && meta.job_title.trim()) {
            assignedJobTitle = meta.job_title.trim();
          }
          break;
        }
      }
    }

    if (assignedDepartment || assignedJobTitle) {
      let appliedViaAdmin = false;
      if (admin) {
        const [memUpd, profUpd] = await Promise.all([
          assignedDepartment
            ? admin
                .from('organization_members')
                .update({ department: assignedDepartment })
                .eq('organization_id', joinedOrgId)
                .eq('user_id', authCheck.caller.userId)
            : Promise.resolve({ error: null }),
          admin
            .from('profiles')
            .update({
              ...(assignedDepartment ? { department: assignedDepartment } : {}),
              ...(assignedJobTitle ? { job_title: assignedJobTitle } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('id', authCheck.caller.userId),
        ]);
        if (!memUpd.error && !profUpd.error) {
          appliedViaAdmin = true;
        }
      }

      if (!appliedViaAdmin) {
        // Fallback via authenticated self-profile update (works even before migration 0009 grants)
        await callerSupabase
          .from('profiles')
          .update({
            ...(assignedDepartment ? { department: assignedDepartment } : {}),
            ...(assignedJobTitle ? { job_title: assignedJobTitle } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', authCheck.caller.userId);
      }
    }

    res.status(200).json({
      ok: true,
      organizationId: joinedOrgId,
      role: joinedRole,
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
  const { data: callerMembership, error: callerErr } = await callerSupabase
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

  // Try SECURITY DEFINER RPC `owner_update_member_profile` first (if migration 0009 is applied)
  const { error: ownerRpcErr } = await callerSupabase.rpc('owner_update_member_profile', {
    p_organization_id: organizationId,
    p_membership_id: membershipId,
    p_full_name: fullName,
    p_job_title: jobTitle,
    p_department: department,
    p_role: requestedRole ?? null,
  });

  if (!ownerRpcErr) {
    res.status(200).json({ ok: true });
    return;
  }

  if (ownerRpcErr.message?.toLowerCase().includes('al menos un propietario')) {
    res.status(400).json({
      error: 'La organización debe mantener al menos un propietario (Owner).',
    });
    return;
  }

  if (!admin) {
    res.status(503).json({
      code: 'CONFIG_MISSING',
      error:
        'Ejecuta la migración SQL 202611280009_owner_only_employee_profiles.sql en el SQL Editor de Supabase para habilitar la edición de perfiles de terceros.',
    });
    return;
  }

  const { data: targetMember, error: targetErr } = await admin
    .from('organization_members')
    .select('id, user_id, role')
    .eq('id', membershipId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (targetErr) {
    res.status(500).json({
      error:
        'Faltan permisos SQL en Supabase para editar perfiles de otros miembros. Ejecuta el archivo supabase/migrations/202611280009_owner_only_employee_profiles.sql en el SQL Editor de Supabase.',
    });
    return;
  }

  if (!targetMember) {
    res.status(404).json({ error: 'No se encontró al miembro dentro de esta organización.' });
    return;
  }

  const nextRole: AllowedOrgRole = requestedRole ?? (targetMember.role as AllowedOrgRole);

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
    res.status(500).json({
      error:
        'Ejecuta supabase/migrations/202611280009_owner_only_employee_profiles.sql en el SQL Editor de Supabase para completar la actualización del perfil.',
    });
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
