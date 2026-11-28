import { getSupabaseClient } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/database.types';
import type { Organization, OrganizationRole, Profile } from '@/types/domain';
import { AppError } from '@/utils/errors';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type OrganizationRow = Database['public']['Tables']['organizations']['Row'];

export interface OrganizationMembershipSummary {
  membershipId: string;
  role: OrganizationRole;
  department: string | null;
  joinedAt: string;
  organization: Organization;
}

export interface CreateOrganizationOnboardingInput {
  fullName: string;
  companyName: string;
  slug: string;
  companySize: '1-10' | '11-50' | '51-200' | '201-500' | '500+';
  industry?: string;
  department: string;
  jobTitle: string;
  painPoints: string[];
  knowledgeSources: string[];
  goals: string[];
  additionalNotes?: string;
}

export interface JoinOrganizationInput {
  inviteCode: string;
  fullName: string;
  jobTitle?: string;
  department?: string;
}

function mapProfileRow(row: ProfileRow): Profile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    avatarUrl: row.avatar_url,
    jobTitle: row.job_title,
    department: row.department,
    onboardingCompleted: row.onboarding_completed,
    defaultOrganizationId: row.default_organization_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrganizationRow(row: OrganizationRow): Organization {
  const metadata =
    row.onboarding_metadata &&
    typeof row.onboarding_metadata === 'object' &&
    !Array.isArray(row.onboarding_metadata)
      ? (row.onboarding_metadata as Record<string, unknown>)
      : {};

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    companySize: row.company_size,
    industry: row.industry,
    onboardingMetadata: metadata,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function slugifyOrganizationName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return base;
}

function mapOrganizationError(error: { message?: string; code?: string }): AppError {
  const msg = (error.message ?? '').toLowerCase();

  if (error.code === '23505' || msg.includes('duplicate key') || msg.includes('organizations_slug_key')) {
    return new AppError(
      'VALIDATION_ERROR',
      'Ese identificador (slug) de organización ya está en uso. Elige otro identificador único.',
    );
  }
  if (msg.includes('invitación inválida') || msg.includes('expirada')) {
    return new AppError('NOT_FOUND', error.message || 'Invitación inválida o expirada.');
  }
  if (msg.includes('otro correo')) {
    return new AppError('FORBIDDEN', error.message || 'La invitación corresponde a otro correo.');
  }

  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación sobre la organización.',
  );
}

export const organizationService = {
  async getMyProfile(userId: string): Promise<Profile | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw mapOrganizationError(error);
    }

    return data ? mapProfileRow(data) : null;
  },

  async ensureProfileExists(userId: string, email: string, fullName?: string): Promise<Profile> {
    const existing = await this.getMyProfile(userId);
    if (existing) {
      return existing;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          email,
          full_name: fullName?.trim() || '',
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw mapOrganizationError(error ?? { message: 'No se pudo inicializar el perfil.' });
    }

    return mapProfileRow(data);
  },

  async getMyMemberships(userId: string): Promise<OrganizationMembershipSummary[]> {
    const supabase = getSupabaseClient();

    const { data: memberRows, error: membersError } = await supabase
      .from('organization_members')
      .select('id, organization_id, role, department, joined_at')
      .eq('user_id', userId)
      .order('joined_at', { ascending: true });

    if (membersError) {
      throw mapOrganizationError(membersError);
    }

    if (!memberRows || memberRows.length === 0) {
      return [];
    }

    const orgIds = memberRows.map((m) => m.organization_id);
    const { data: orgRows, error: orgsError } = await supabase
      .from('organizations')
      .select('*')
      .in('id', orgIds);

    if (orgsError) {
      throw mapOrganizationError(orgsError);
    }

    const orgById = new Map<string, OrganizationRow>();
    for (const org of orgRows ?? []) {
      orgById.set(org.id, org);
    }

    const memberships: OrganizationMembershipSummary[] = [];
    for (const member of memberRows) {
      const org = orgById.get(member.organization_id);
      if (org) {
        memberships.push({
          membershipId: member.id,
          role: member.role,
          department: member.department,
          joinedAt: member.joined_at,
          organization: mapOrganizationRow(org),
        });
      }
    }

    return memberships;
  },

  async createOrganizationWithOnboarding(
    input: CreateOrganizationOnboardingInput,
  ): Promise<Organization> {
    const supabase = getSupabaseClient();

    const metadata: Json = {
      pain_points: input.painPoints,
      knowledge_sources: input.knowledgeSources,
      goals: input.goals,
      additional_notes: input.additionalNotes?.trim() || null,
      completed_via: 'mvp_onboarding_v1',
    };

    const { data, error } = await supabase.rpc('create_organization_with_owner', {
      p_name: input.companyName.trim(),
      p_slug: input.slug.trim().toLowerCase(),
      p_company_size: input.companySize,
      p_industry: input.industry?.trim() || null,
      p_department: input.department.trim(),
      p_job_title: input.jobTitle.trim(),
      p_full_name: input.fullName.trim(),
      p_onboarding_metadata: metadata,
    });

    if (error || !data) {
      throw mapOrganizationError(error ?? { message: 'No se pudo crear la organización.' });
    }

    return mapOrganizationRow(data);
  },

  async joinOrganizationByInviteCode(input: JoinOrganizationInput): Promise<void> {
    const supabase = getSupabaseClient();

    const { error } = await supabase.rpc('accept_organization_invitation', {
      p_invite_code: input.inviteCode.trim(),
      p_full_name: input.fullName.trim(),
      p_job_title: input.jobTitle?.trim() || '',
      p_department: input.department?.trim() || '',
    });

    if (error) {
      throw mapOrganizationError(error);
    }
  },

  async setDefaultOrganization(userId: string, organizationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .update({ default_organization_id: organizationId })
      .eq('id', userId);

    if (error) {
      throw mapOrganizationError(error);
    }
  },
};
