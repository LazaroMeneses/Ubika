-- =============================================================================
-- Migration 0009: Owner-Only Employee Profile, Department & Role Governance
-- =============================================================================
-- Prevents non-owner employees (admin, member, viewer) from modifying full_name,
-- job_title, department, or member roles once part of an organization, while still
-- allowing multi-org users to switch default_organization_id seamlessly.

-- 0. Ensure service_role has explicit table, sequence, and routine grants on public schema
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- 1. Keep self-row RLS for default_organization_id, guarded by strict BEFORE UPDATE trigger
DROP POLICY IF EXISTS "profiles_update_owner_or_onboarding" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;

CREATE POLICY "profiles_update_self"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.enforce_owner_only_profile_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow server-side service_role updates unconditionally
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- If employment identity fields changed, caller must either still be in pre-org onboarding
  -- or hold the 'owner' role in an organization
  IF (
    NEW.full_name IS DISTINCT FROM OLD.full_name
    OR NEW.job_title IS DISTINCT FROM OLD.job_title
    OR NEW.department IS DISTINCT FROM OLD.department
  ) THEN
    IF EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = OLD.id)
       AND NOT EXISTS (
         SELECT 1 FROM public.organization_members om
         WHERE om.user_id = auth.uid() AND om.role = 'owner'
       ) THEN
      RAISE EXCEPTION 'Solo el Owner de la organización puede modificar el nombre, cargo o departamento.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_owner_only_profile_fields ON public.profiles;
CREATE TRIGGER trg_enforce_owner_only_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_owner_only_profile_fields();

-- 2. Restrict organization_members updates (role / department) strictly to Owners
DROP POLICY IF EXISTS "org_members_update_admins" ON public.organization_members;
DROP POLICY IF EXISTS "org_members_update_owner_only" ON public.organization_members;

CREATE POLICY "org_members_update_owner_only"
  ON public.organization_members FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]));

-- 3. Atomic RPC allowing an organization Owner to update any member's profile, department, and role
CREATE OR REPLACE FUNCTION public.owner_update_member_profile(
  p_organization_id UUID,
  p_membership_id UUID,
  p_full_name TEXT,
  p_job_title TEXT DEFAULT NULL,
  p_department TEXT DEFAULT NULL,
  p_role public.organization_role DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_target_user_id UUID;
  v_current_role public.organization_role;
  v_next_role public.organization_role;
  v_owner_count BIGINT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  IF NOT public.has_org_role(p_organization_id, ARRAY['owner']::public.organization_role[]) THEN
    RAISE EXCEPTION 'Solo el Owner de la organización puede modificar perfiles y roles de empleados.';
  END IF;

  SELECT user_id, role
    INTO v_target_user_id, v_current_role
    FROM public.organization_members
   WHERE id = p_membership_id
     AND organization_id = p_organization_id;

  IF v_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Miembro no encontrado en esta organización.';
  END IF;

  v_next_role := COALESCE(p_role, v_current_role);

  IF v_current_role = 'owner' AND v_next_role <> 'owner' THEN
    SELECT COUNT(*)
      INTO v_owner_count
      FROM public.organization_members
     WHERE organization_id = p_organization_id
       AND role = 'owner';

    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'La organización debe mantener al menos un propietario (Owner).';
    END IF;
  END IF;

  UPDATE public.organization_members
     SET department = NULLIF(BTRIM(p_department), ''),
         role = v_next_role
   WHERE id = p_membership_id
     AND organization_id = p_organization_id;

  UPDATE public.profiles
     SET full_name = BTRIM(p_full_name),
         job_title = NULLIF(BTRIM(p_job_title), ''),
         department = NULLIF(BTRIM(p_department), ''),
         updated_at = NOW()
   WHERE id = v_target_user_id;

  INSERT INTO public.activity_logs (
    organization_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  ) VALUES (
    p_organization_id,
    v_caller_id,
    'member.profile_updated',
    'organization_member',
    p_membership_id,
    jsonb_build_object(
      'name', BTRIM(p_full_name),
      'job_title', NULLIF(BTRIM(p_job_title), ''),
      'department', NULLIF(BTRIM(p_department), ''),
      'role', v_next_role
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.owner_update_member_profile(
  UUID, UUID, TEXT, TEXT, TEXT, public.organization_role
) TO authenticated;


-- 4. Store Owner-preassigned department and job_title directly on organization_invitations
ALTER TABLE public.organization_invitations
  ADD COLUMN IF NOT EXISTS department TEXT CHECK (department IS NULL OR char_length(department) <= 120),
  ADD COLUMN IF NOT EXISTS job_title TEXT CHECK (job_title IS NULL OR char_length(job_title) <= 120);

-- Restrict invitation creation & deletion strictly to Organization Owners
DROP POLICY IF EXISTS "invitations_insert_admins" ON public.organization_invitations;
DROP POLICY IF EXISTS "invitations_insert_owner_only" ON public.organization_invitations;
CREATE POLICY "invitations_insert_owner_only"
  ON public.organization_invitations FOR INSERT TO authenticated
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]));

DROP POLICY IF EXISTS "invitations_delete_admins" ON public.organization_invitations;
DROP POLICY IF EXISTS "invitations_delete_owner_only" ON public.organization_invitations;
CREATE POLICY "invitations_delete_owner_only"
  ON public.organization_invitations FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]));
