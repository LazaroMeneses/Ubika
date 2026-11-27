-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0003: Indexes, Triggers & Atomic Backend RPCs
-- =============================================================================

-- Performance & Retrieval Indexes
CREATE INDEX IF NOT EXISTS idx_org_members_user_id ON public.organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org_role ON public.organization_members(organization_id, role);
CREATE INDEX IF NOT EXISTS idx_org_invitations_org ON public.organization_invitations(organization_id);
CREATE INDEX IF NOT EXISTS idx_org_invitations_email ON public.organization_invitations(lower(email));

CREATE INDEX IF NOT EXISTS idx_connected_sources_org ON public.connected_sources(organization_id);

CREATE INDEX IF NOT EXISTS idx_documents_org_active
  ON public.documents(organization_id, status, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_documents_tags_gin ON public.documents USING gin(tags);

CREATE INDEX IF NOT EXISTS idx_document_chunks_org_doc ON public.document_chunks(organization_id, document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_fts ON public.document_chunks USING gin(search_tsv);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
  ON public.document_chunks
  USING hnsw (embedding extensions.vector_cosine_ops)
  WHERE embedding IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_projects_org_status ON public.projects(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_decisions_org_date ON public.decisions(organization_id, decision_date DESC);
CREATE INDEX IF NOT EXISTS idx_decisions_project ON public.decisions(project_id);
CREATE INDEX IF NOT EXISTS idx_processes_org_category ON public.processes(organization_id, category);

CREATE INDEX IF NOT EXISTS idx_conversations_org_updated ON public.conversations(organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_org_created ON public.activity_logs(organization_id, created_at DESC);

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'organizations',
    'connected_sources',
    'documents',
    'projects',
    'decisions',
    'processes',
    'conversations'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- Prevent an organization from ever losing its last owner
CREATE OR REPLACE FUNCTION public.prevent_removing_last_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_remaining_owners integer;
BEGIN
  IF OLD.role = 'owner' AND (TG_OP = 'DELETE' OR NEW.role <> 'owner') THEN
    SELECT count(*) INTO v_remaining_owners
    FROM public.organization_members
    WHERE organization_id = OLD.organization_id
      AND role = 'owner'
      AND id <> OLD.id;

    IF v_remaining_owners = 0 THEN
      -- Allow cascade delete when the parent organization itself is being deleted
      IF TG_OP = 'DELETE' AND NOT EXISTS (
        SELECT 1 FROM public.organizations WHERE id = OLD.organization_id
      ) THEN
        RETURN OLD;
      END IF;
      RAISE EXCEPTION 'La organización debe mantener al menos un propietario (owner).';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_removing_last_owner ON public.organization_members;
CREATE TRIGGER trg_prevent_removing_last_owner
  BEFORE UPDATE OR DELETE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_removing_last_owner();

-- Automatically provision public.profiles when a new auth.users account is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = CASE
          WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name
          ELSE public.profiles.full_name
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Membership & Role Helper Functions (SECURITY DEFINER to avoid recursive RLS)
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(
  p_org_id uuid,
  p_roles public.organization_role[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = p_org_id
      AND om.user_id = auth.uid()
      AND om.role = ANY(p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_profile_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.organization_members my_org
      JOIN public.organization_members target_org
        ON my_org.organization_id = target_org.organization_id
      WHERE my_org.user_id = auth.uid()
        AND target_org.user_id = p_profile_id
    );
$$;

-- Atomic RPC: Create organization + assign caller as owner + bootstrap default source + complete onboarding
CREATE OR REPLACE FUNCTION public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_company_size text DEFAULT NULL,
  p_industry text DEFAULT NULL,
  p_department text DEFAULT NULL,
  p_job_title text DEFAULT NULL,
  p_full_name text DEFAULT NULL,
  p_onboarding_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_org public.organizations;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida para crear una organización.';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'El nombre de la organización debe tener al menos 2 caracteres.';
  END IF;

  INSERT INTO public.organizations (
    name,
    slug,
    company_size,
    industry,
    onboarding_metadata,
    created_by
  )
  VALUES (
    trim(p_name),
    lower(trim(p_slug)),
    p_company_size,
    NULLIF(trim(COALESCE(p_industry, '')), ''),
    COALESCE(p_onboarding_metadata, '{}'::jsonb),
    v_user_id
  )
  RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id, user_id, role, department)
  VALUES (v_org.id, v_user_id, 'owner', NULLIF(trim(COALESCE(p_department, '')), ''));

  INSERT INTO public.connected_sources (organization_id, source_type, name, status, created_by)
  VALUES (v_org.id, 'manual_upload', 'Documentos internos UBIKA', 'active', v_user_id);

  UPDATE public.profiles
  SET
    full_name = COALESCE(NULLIF(trim(COALESCE(p_full_name, '')), ''), full_name),
    job_title = COALESCE(NULLIF(trim(COALESCE(p_job_title, '')), ''), job_title),
    department = COALESCE(NULLIF(trim(COALESCE(p_department, '')), ''), department),
    default_organization_id = v_org.id,
    onboarding_completed = true
  WHERE id = v_user_id;

  INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_org.id,
    v_user_id,
    'organization.created',
    'organization',
    v_org.id,
    jsonb_build_object('name', v_org.name, 'slug', v_org.slug)
  );

  RETURN v_org;
END;
$$;

-- Atomic RPC: Join an existing organization using an invitation code
CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_invite_code text,
  p_full_name text DEFAULT NULL,
  p_job_title text DEFAULT NULL,
  p_department text DEFAULT NULL
)
RETURNS public.organization_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_inv public.organization_invitations;
  v_member public.organization_members;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida para aceptar una invitación.';
  END IF;

  SELECT email INTO v_user_email FROM public.profiles WHERE id = v_user_id;

  SELECT * INTO v_inv
  FROM public.organization_invitations
  WHERE invite_code = trim(p_invite_code)
    AND accepted_at IS NULL
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitación inválida, expirada o ya utilizada.';
  END IF;

  IF lower(v_inv.email) <> lower(COALESCE(v_user_email, '')) THEN
    RAISE EXCEPTION 'Esta invitación pertenece a otro correo electrónico.';
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role, department, invited_by)
  VALUES (
    v_inv.organization_id,
    v_user_id,
    v_inv.role,
    NULLIF(trim(COALESCE(p_department, '')), ''),
    v_inv.invited_by
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET role = EXCLUDED.role
  RETURNING * INTO v_member;

  UPDATE public.organization_invitations
  SET accepted_by = v_user_id, accepted_at = now()
  WHERE id = v_inv.id;

  UPDATE public.profiles
  SET
    full_name = COALESCE(NULLIF(trim(COALESCE(p_full_name, '')), ''), full_name),
    job_title = COALESCE(NULLIF(trim(COALESCE(p_job_title, '')), ''), job_title),
    department = COALESCE(NULLIF(trim(COALESCE(p_department, '')), ''), department),
    default_organization_id = COALESCE(default_organization_id, v_inv.organization_id),
    onboarding_completed = true
  WHERE id = v_user_id;

  INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_inv.organization_id,
    v_user_id,
    'member.joined',
    'organization_member',
    v_member.id,
    jsonb_build_object('role', v_member.role)
  );

  RETURN v_member;
END;
$$;

-- Safe document deletion with role check, chunk cleanup & audit trail
CREATE OR REPLACE FUNCTION public.soft_delete_document(p_document_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_doc public.documents;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  SELECT * INTO v_doc
  FROM public.documents
  WHERE id = p_document_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento no encontrado o ya eliminado.';
  END IF;

  IF NOT (
    public.has_org_role(v_doc.organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    OR v_doc.uploaded_by = v_user_id
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para eliminar este documento.';
  END IF;

  UPDATE public.documents
  SET deleted_at = now(), chunk_count = 0
  WHERE id = v_doc.id;

  DELETE FROM public.document_chunks WHERE document_id = v_doc.id;

  INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_doc.organization_id,
    v_user_id,
    'document.deleted',
    'document',
    v_doc.id,
    jsonb_build_object('title', v_doc.title, 'file_name', v_doc.file_name)
  );

  RETURN true;
END;
$$;

-- Hybrid retrieval RPC (FTS + optional pgvector) strictly scoped by organization membership
CREATE OR REPLACE FUNCTION public.search_organization_chunks(
  p_organization_id uuid,
  p_query_text text,
  p_query_embedding extensions.vector(1536) DEFAULT NULL,
  p_match_count integer DEFAULT 8
)
RETURNS TABLE (
  chunk_id uuid,
  document_id uuid,
  document_title text,
  document_file_name text,
  document_category text,
  chunk_index integer,
  content text,
  metadata jsonb,
  fts_rank real,
  vector_similarity real,
  combined_score real
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_match_count, 8), 1), 30);
  v_tsquery tsquery := plainto_tsquery('spanish', COALESCE(p_query_text, ''));
BEGIN
  IF NOT public.is_org_member(p_organization_id) THEN
    RAISE EXCEPTION 'Acceso denegado a la organización solicitada.';
  END IF;

  RETURN QUERY
  SELECT
    dc.id AS chunk_id,
    d.id AS document_id,
    d.title AS document_title,
    d.file_name AS document_file_name,
    d.category AS document_category,
    dc.chunk_index,
    dc.content,
    dc.metadata,
    COALESCE(ts_rank_cd(dc.search_tsv, v_tsquery), 0)::real AS fts_rank,
    CASE
      WHEN p_query_embedding IS NOT NULL AND dc.embedding IS NOT NULL
        THEN (1 - (dc.embedding <=> p_query_embedding))::real
      ELSE 0::real
    END AS vector_similarity,
    (
      COALESCE(ts_rank_cd(dc.search_tsv, v_tsquery), 0) * 0.45 +
      CASE
        WHEN p_query_embedding IS NOT NULL AND dc.embedding IS NOT NULL
          THEN (1 - (dc.embedding <=> p_query_embedding)) * 0.55
        ELSE 0
      END
    )::real AS combined_score
  FROM public.document_chunks dc
  JOIN public.documents d
    ON d.id = dc.document_id
   AND d.organization_id = dc.organization_id
  WHERE dc.organization_id = p_organization_id
    AND d.deleted_at IS NULL
    AND d.status = 'indexed'
    AND (
      (p_query_text IS NOT NULL AND trim(p_query_text) <> '' AND dc.search_tsv @@ v_tsquery)
      OR (p_query_embedding IS NOT NULL AND dc.embedding IS NOT NULL)
    )
  ORDER BY combined_score DESC, dc.created_at DESC
  LIMIT v_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, public.organization_role[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_read_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_organization_with_owner(text, text, text, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.soft_delete_document(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_organization_chunks(uuid, text, extensions.vector, integer) TO authenticated;
