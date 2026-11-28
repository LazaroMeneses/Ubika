import { getSupabaseClient } from '@/integrations/supabase/client';
import type { OrganizationRole } from '@/types/domain';
import { AppError } from '@/utils/errors';
import { resolveApiBaseUrl } from './ai.service';

export interface OrganizationMemberDetail {
  membershipId: string;
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  department: string | null;
  joinedAt: string;
  fullName: string;
  email: string;
  jobTitle: string | null;
}

export interface OrganizationInvitationItem {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationRole;
  department: string | null;
  jobTitle: string | null;
  inviteCode: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface UpdateProfileInput {
  fullName: string;
  jobTitle?: string;
  department?: string;
}

export interface UpdateEmployeeProfileByOwnerInput {
  organizationId: string;
  membershipId: string;
  fullName: string;
  jobTitle?: string;
  department?: string;
  role?: OrganizationRole;
}

export interface UpdateOrganizationInput {
  name: string;
  companySize: '1-10' | '11-50' | '51-200' | '201-500' | '500+' | null;
  industry?: string;
}

export interface CreateInvitationInput {
  email: string;
  role: Exclude<OrganizationRole, 'owner'>;
  department: string;
  jobTitle: string;
}

function mapUserServiceError(error: { message?: string; code?: string }): AppError {
  const msg = (error.message ?? '').toLowerCase();
  if (msg.includes('último propietario') || msg.includes('al menos un propietario')) {
    return new AppError(
      'FORBIDDEN',
      'La organización debe mantener al menos un propietario (Owner).',
    );
  }
  if (error.code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return new AppError(
      'FORBIDDEN',
      'No tienes permisos suficientes para realizar esta acción en la organización.',
    );
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación solicitada.',
  );
}

export const userService = {
  async updateMyProfile(
    userId: string,
    input: UpdateProfileInput,
    activeOrganizationId?: string | null,
    callerRole?: OrganizationRole | null,
    activeMembershipId?: string | null,
  ): Promise<void> {
    if (activeOrganizationId && callerRole && callerRole !== 'owner') {
      throw new AppError(
        'FORBIDDEN',
        'Solo el Owner de la organización puede modificar perfiles, cargos y departamentos.',
      );
    }

    if (activeOrganizationId && callerRole === 'owner' && activeMembershipId) {
      await this.updateEmployeeProfileByOwner({
        organizationId: activeOrganizationId,
        membershipId: activeMembershipId,
        fullName: input.fullName,
        jobTitle: input.jobTitle,
        department: input.department,
        role: 'owner',
      });
      return;
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: input.fullName.trim(),
        job_title: input.jobTitle?.trim() || null,
        department: input.department?.trim() || null,
      })
      .eq('id', userId);

    if (error) {
      throw mapUserServiceError(error);
    }

    if (activeOrganizationId) {
      await supabase.from('activity_logs').insert({
        organization_id: activeOrganizationId,
        actor_id: userId,
        action: 'profile.updated',
        entity_type: 'profile',
        entity_id: userId,
        metadata: { full_name: input.fullName.trim() },
      });
    }
  },

  async updateEmployeeProfileByOwner(input: UpdateEmployeeProfileByOwnerInput): Promise<void> {
    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (!accessToken) {
      throw new AppError('UNAUTHORIZED', 'Tu sesión ha expirado. Inicia sesión nuevamente.');
    }

    const base = resolveApiBaseUrl();
    const res = await fetch(`${base}/api/member-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        organizationId: input.organizationId,
        membershipId: input.membershipId,
        fullName: input.fullName.trim(),
        jobTitle: input.jobTitle?.trim() || null,
        department: input.department?.trim() || null,
        role: input.role,
      }),
    });

    if (res.ok) {
      return;
    }

    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };

    if (res.status === 403) {
      throw new AppError(
        'FORBIDDEN',
        body.error ||
          'Solo el Owner de la organización puede modificar el perfil, departamento o rol de los empleados.',
      );
    }

    throw new AppError(
      'UNEXPECTED_ERROR',
      body.error || 'No fue posible actualizar el perfil del empleado.',
    );
  },

  async updateOrganizationDetails(
    organizationId: string,
    actorId: string,
    input: UpdateOrganizationInput,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('organizations')
      .update({
        name: input.name.trim(),
        company_size: input.companySize,
        industry: input.industry?.trim() || null,
      })
      .eq('id', organizationId);

    if (error) {
      throw mapUserServiceError(error);
    }

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'organization.updated',
      entity_type: 'organization',
      entity_id: organizationId,
      metadata: { name: input.name.trim(), company_size: input.companySize },
    });
  },

  async listOrganizationMembers(organizationId: string): Promise<OrganizationMemberDetail[]> {
    const supabase = getSupabaseClient();
    const { data: members, error: membersError } = await supabase
      .from('organization_members')
      .select('id, organization_id, user_id, role, department, joined_at')
      .eq('organization_id', organizationId)
      .order('joined_at', { ascending: true });

    if (membersError) {
      throw mapUserServiceError(membersError);
    }

    if (!members || members.length === 0) {
      return [];
    }

    const userIds = members.map((m) => m.user_id);
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, full_name, email, job_title, department')
      .in('id', userIds);

    if (profilesError) {
      throw mapUserServiceError(profilesError);
    }

    const profileMap = new Map(
      (profiles ?? []).map((p) => [p.id, p]),
    );

    return members.map((m) => {
      const prof = profileMap.get(m.user_id);
      return {
        membershipId: m.id,
        organizationId: m.organization_id,
        userId: m.user_id,
        role: m.role,
        department: m.department ?? prof?.department ?? null,
        joinedAt: m.joined_at,
        fullName: prof?.full_name?.trim() || prof?.email || 'Miembro',
        email: prof?.email || '—',
        jobTitle: prof?.job_title ?? null,
      };
    });
  },

  async updateMemberRole(
    organizationId: string,
    membershipId: string,
    newRole: OrganizationRole,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('organization_members')
      .update({ role: newRole })
      .eq('id', membershipId)
      .eq('organization_id', organizationId);

    if (error) {
      throw mapUserServiceError(error);
    }

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'member.role_updated',
      entity_type: 'organization_member',
      entity_id: membershipId,
      metadata: { role: newRole },
    });
  },

  async removeOrganizationMember(
    organizationId: string,
    membershipId: string,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('organization_members')
      .delete()
      .eq('id', membershipId)
      .eq('organization_id', organizationId);

    if (error) {
      throw mapUserServiceError(error);
    }

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'member.removed',
      entity_type: 'organization_member',
      entity_id: membershipId,
      metadata: {},
    });
  },

  async listOrganizationInvitations(organizationId: string): Promise<OrganizationInvitationItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('organization_invitations')
      .select('id, organization_id, email, role, invite_code, expires_at, accepted_at, created_at')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (error) {
      throw mapUserServiceError(error);
    }

    const rows = data ?? [];
    if (rows.length === 0) return [];

    // Enrich with Owner-assigned department & jobTitle recorded in activity_logs
    const invIds = rows.map((r) => r.id);
    const { data: logs } = await supabase
      .from('activity_logs')
      .select('entity_id, metadata')
      .eq('organization_id', organizationId)
      .eq('entity_type', 'organization_invitation')
      .eq('action', 'invitation.created')
      .in('entity_id', invIds);

    const metaById = new Map<string, { department: string | null; jobTitle: string | null }>();
    for (const log of logs ?? []) {
      if (log.entity_id && log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata)) {
        const m = log.metadata as Record<string, unknown>;
        metaById.set(log.entity_id, {
          department: typeof m.department === 'string' && m.department.trim() ? m.department.trim() : null,
          jobTitle: typeof m.job_title === 'string' && m.job_title.trim() ? m.job_title.trim() : null,
        });
      }
    }

    return rows.map((inv) => {
      const extra = metaById.get(inv.id);
      return {
        id: inv.id,
        organizationId: inv.organization_id,
        email: inv.email,
        role: inv.role,
        department: extra?.department ?? null,
        jobTitle: extra?.jobTitle ?? null,
        inviteCode: inv.invite_code,
        expiresAt: inv.expires_at,
        acceptedAt: inv.accepted_at,
        createdAt: inv.created_at,
      };
    });
  },

  async createOrganizationInvitation(
    organizationId: string,
    actorId: string,
    input: CreateInvitationInput,
  ): Promise<OrganizationInvitationItem> {
    const supabase = getSupabaseClient();
    const normalizedEmail = input.email.trim().toLowerCase();
    const cleanDepartment = input.department.trim();
    const cleanJobTitle = input.jobTitle.trim();

    const { data, error } = await supabase
      .from('organization_invitations')
      .insert({
        organization_id: organizationId,
        email: normalizedEmail,
        role: input.role,
        invited_by: actorId,
      })
      .select('id, organization_id, email, role, invite_code, expires_at, accepted_at, created_at')
      .single();

    if (error || !data) {
      throw mapUserServiceError(error ?? { message: 'No se pudo generar la invitación.' });
    }

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'invitation.created',
      entity_type: 'organization_invitation',
      entity_id: data.id,
      metadata: {
        email: normalizedEmail,
        role: input.role,
        department: cleanDepartment,
        job_title: cleanJobTitle,
      },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      email: data.email,
      role: data.role,
      department: cleanDepartment,
      jobTitle: cleanJobTitle,
      inviteCode: data.invite_code,
      expiresAt: data.expires_at,
      acceptedAt: data.accepted_at,
      createdAt: data.created_at,
    };
  },

  async revokeOrganizationInvitation(
    organizationId: string,
    invitationId: string,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('organization_invitations')
      .delete()
      .eq('id', invitationId)
      .eq('organization_id', organizationId);

    if (error) {
      throw mapUserServiceError(error);
    }

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'invitation.revoked',
      entity_type: 'organization_invitation',
      entity_id: invitationId,
      metadata: {},
    });
  },
};
