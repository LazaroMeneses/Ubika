-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0008: Verified Account Deletion & Safe FK Cascades
-- 1. Relaxes ON DELETE RESTRICT on historical author columns to ON DELETE SET NULL
--    so deleting a user account preserves shared company memory honestly
--    ("Usuario eliminado") without violating referential integrity.
-- 2. Adds `account_deletion_requests` (strictly server-side via RLS) to track
--    15-minute email verification challenges before permanent deletion.
-- 3. Adds `prepare_account_deletion(uuid)` RPC (service_role ONLY) that:
--    - Blocks deletion if the user is the sole owner of a shared organization.
--    - Deletes solo organizations (where the user is the only member) and returns
--      their Storage paths so the backend purges private files too.
-- =============================================================================

-- 1. Allow NULL + ON DELETE SET NULL on historical author foreign keys
ALTER TABLE public.organizations
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_created_by_fkey;

ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES auth.users(id)
  ON DELETE SET NULL;

ALTER TABLE public.documents
  ALTER COLUMN uploaded_by DROP NOT NULL;

ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_uploaded_by_fkey;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

ALTER TABLE public.projects
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_created_by_fkey;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

ALTER TABLE public.decisions
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.decisions
  DROP CONSTRAINT IF EXISTS decisions_created_by_fkey;

ALTER TABLE public.decisions
  ADD CONSTRAINT decisions_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

ALTER TABLE public.processes
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.processes
  DROP CONSTRAINT IF EXISTS processes_created_by_fkey;

ALTER TABLE public.processes
  ADD CONSTRAINT processes_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

-- 2. Email verification challenge table for permanent account deletion
-- Strictly accessed by backend API routes using service_role (zero client policies).
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (position('@' IN email) > 1),
  delivery_method text NOT NULL CHECK (delivery_method IN ('resend', 'supabase_otp')),
  code_hash text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 10),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_user_created
  ON public.account_deletion_requests(user_id, created_at DESC);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.account_deletion_requests TO service_role;

-- 3. Atomic backend-only RPC to validate org ownership and purge solo orgs before deleting auth.users
CREATE OR REPLACE FUNCTION public.prepare_account_deletion(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_blocking_orgs jsonb := '[]'::jsonb;
  v_solo_org_ids uuid[] := '{}'::uuid[];
  v_solo_org_names text[] := '{}'::text[];
  v_storage_paths text[] := '{}'::text[];
  v_org record;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id es obligatorio.';
  END IF;

  -- Identify shared organizations where the user is the SOLE owner (must transfer ownership first)
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name)),
    '[]'::jsonb
  )
  INTO v_blocking_orgs
  FROM public.organizations o
  JOIN public.organization_members om
    ON om.organization_id = o.id
   AND om.user_id = p_user_id
   AND om.role = 'owner'
  WHERE (
    SELECT count(*) FROM public.organization_members om_all
    WHERE om_all.organization_id = o.id
  ) > 1
    AND NOT EXISTS (
      SELECT 1 FROM public.organization_members om_other
      WHERE om_other.organization_id = o.id
        AND om_other.role = 'owner'
        AND om_other.user_id <> p_user_id
    );

  IF jsonb_array_length(v_blocking_orgs) > 0 THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'blocking_organizations', v_blocking_orgs,
      'deleted_solo_org_names', '[]'::jsonb,
      'storage_paths_to_remove', '[]'::jsonb
    );
  END IF;

  -- Identify solo organizations (where this user is the ONLY member)
  SELECT
    COALESCE(array_agg(o.id), '{}'::uuid[]),
    COALESCE(array_agg(o.name), '{}'::text[])
  INTO v_solo_org_ids, v_solo_org_names
  FROM public.organizations o
  JOIN public.organization_members om
    ON om.organization_id = o.id
   AND om.user_id = p_user_id
  WHERE (
    SELECT count(*) FROM public.organization_members om_all
    WHERE om_all.organization_id = o.id
  ) = 1;

  -- Collect Storage paths from solo organizations so the backend removes private files from Storage
  IF array_length(v_solo_org_ids, 1) IS NOT NULL THEN
    SELECT COALESCE(array_agg(d.storage_path), '{}'::text[])
    INTO v_storage_paths
    FROM public.documents d
    WHERE d.organization_id = ANY(v_solo_org_ids);

    DELETE FROM public.organizations
    WHERE id = ANY(v_solo_org_ids);
  END IF;

  -- Record audit trail entry in remaining shared organizations before auth.users deletion
  FOR v_org IN
    SELECT DISTINCT om.organization_id
    FROM public.organization_members om
    WHERE om.user_id = p_user_id
  LOOP
    INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_org.organization_id,
      NULL,
      'account.deleted',
      'profile',
      p_user_id,
      jsonb_build_object('note', 'Un miembro eliminó permanentemente su cuenta personal.')
    );
  END LOOP;

  RETURN jsonb_build_object(
    'allowed', true,
    'blocking_organizations', '[]'::jsonb,
    'deleted_solo_org_names', to_jsonb(v_solo_org_names),
    'storage_paths_to_remove', to_jsonb(v_storage_paths)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_account_deletion(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_account_deletion(uuid) TO service_role;
