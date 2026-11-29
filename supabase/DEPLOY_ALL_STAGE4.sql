-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0001: Extensions & Domain Enums
-- Safe to re-run (idempotent guards included).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'organization_role' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.organization_role AS ENUM ('owner', 'admin', 'member', 'viewer');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.document_status AS ENUM ('uploaded', 'processing', 'indexed', 'failed');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'connected_source_type' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.connected_source_type AS ENUM (
      'manual_upload',
      'mycelium_graph',
      'notion',
      'google_drive',
      'slack',
      'custom'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'connected_source_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.connected_source_status AS ENUM ('active', 'pending_setup', 'error', 'disabled');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'project_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.project_status AS ENUM (
      'planning',
      'active',
      'at_risk',
      'on_hold',
      'completed',
      'archived'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'project_priority' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.project_priority AS ENUM ('low', 'medium', 'high', 'critical');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'decision_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.decision_status AS ENUM ('proposed', 'approved', 'superseded', 'reverted');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'process_status' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.process_status AS ENUM ('draft', 'active', 'deprecated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'message_sender_type' AND typnamespace = 'public'::regnamespace) THEN
    CREATE TYPE public.message_sender_type AS ENUM ('user', 'assistant', 'system');
  END IF;
END
$$;


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0002: Multi-Tenant Relational Core Tables
-- Every business entity is strictly scoped to an `organization_id` with
-- backend CHECK constraints and composite cross-tenant foreign keys.
-- =============================================================================

-- 1. Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (position('@' IN email) > 1),
  full_name text NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 160),
  avatar_url text,
  job_title text CHECK (job_title IS NULL OR char_length(job_title) <= 120),
  department text CHECK (department IS NULL OR char_length(department) <= 120),
  onboarding_completed boolean NOT NULL DEFAULT false,
  default_organization_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Organizations (Tenant root)
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (
    slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 80
  ),
  company_size text CHECK (
    company_size IS NULL OR company_size IN ('1-10', '11-50', '51-200', '201-500', '500+')
  ),
  industry text CHECK (industry IS NULL OR char_length(industry) <= 120),
  onboarding_metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(onboarding_metadata) = 'object'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_default_organization_id_fkey'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_default_organization_id_fkey
      FOREIGN KEY (default_organization_id)
      REFERENCES public.organizations(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- 3. Organization Members (RBAC membership)
CREATE TABLE IF NOT EXISTS public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.organization_role NOT NULL DEFAULT 'member',
  department text CHECK (department IS NULL OR char_length(department) <= 120),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

-- 4. Organization Invitations (Controlled onboarding into existing orgs)
CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (position('@' IN email) > 1),
  role public.organization_role NOT NULL DEFAULT 'member' CHECK (role <> 'owner'),
  invite_code text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Connected Knowledge Sources
CREATE TABLE IF NOT EXISTS public.connected_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_type public.connected_source_type NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  status public.connected_source_status NOT NULL DEFAULT 'active',
  -- Never store raw API keys or bearer tokens here; store non-secret config references only.
  config_metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config_metadata) = 'object'),
  last_synced_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);

-- 6. Documents (Enterprise Knowledge Assets)
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_id uuid,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 240),
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (char_length(trim(mime_type)) BETWEEN 3 AND 127),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 52428800),
  storage_path text NOT NULL UNIQUE CHECK (char_length(trim(storage_path)) > 0),
  category text CHECK (category IS NULL OR char_length(category) <= 80),
  tags text[] NOT NULL DEFAULT '{}'::text[],
  status public.document_status NOT NULL DEFAULT 'uploaded',
  processing_error text,
  chunk_count integer NOT NULL DEFAULT 0 CHECK (chunk_count >= 0),
  checksum_sha256 text CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[a-fA-F0-9]{64}$'),
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  CONSTRAINT documents_source_same_org_fkey
    FOREIGN KEY (organization_id, source_id)
    REFERENCES public.connected_sources(organization_id, id)
    ON DELETE SET NULL
);

-- 7. Document Chunks (Hybrid FTS + pgvector retrieval with source traceability)
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  document_id uuid NOT NULL,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  content text NOT NULL CHECK (char_length(trim(content)) > 0),
  token_count integer CHECK (token_count IS NULL OR token_count >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('spanish', coalesce(content, ''))) STORED,
  embedding extensions.vector(1536),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, chunk_index),
  CONSTRAINT document_chunks_document_same_org_fkey
    FOREIGN KEY (organization_id, document_id)
    REFERENCES public.documents(organization_id, id)
    ON DELETE CASCADE
);

-- 8. Projects
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  code text CHECK (code IS NULL OR char_length(trim(code)) BETWEEN 2 AND 24),
  description text,
  status public.project_status NOT NULL DEFAULT 'planning',
  priority public.project_priority NOT NULL DEFAULT 'medium',
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  start_date date,
  target_date date,
  pending_items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(pending_items) = 'array'),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  CHECK (target_date IS NULL OR start_date IS NULL OR target_date >= start_date)
);

-- 9. Decisions
CREATE TABLE IF NOT EXISTS public.decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id uuid,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 200),
  description text NOT NULL CHECK (char_length(trim(description)) > 0),
  decision_date date NOT NULL DEFAULT CURRENT_DATE,
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  rationale text NOT NULL CHECK (char_length(trim(rationale)) > 0),
  expected_outcome text,
  status public.decision_status NOT NULL DEFAULT 'approved',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  CONSTRAINT decisions_project_same_org_fkey
    FOREIGN KEY (organization_id, project_id)
    REFERENCES public.projects(organization_id, id)
    ON DELETE SET NULL
);

-- 10. Processes
CREATE TABLE IF NOT EXISTS public.processes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 200),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  summary text NOT NULL CHECK (char_length(trim(summary)) > 0),
  steps jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(steps) = 'array'),
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status public.process_status NOT NULL DEFAULT 'active',
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);

-- 11. Conversations (UBIKA Assistant threads)
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Nueva consulta' CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  context_project_id uuid,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  CONSTRAINT conversations_project_same_org_fkey
    FOREIGN KEY (organization_id, context_project_id)
    REFERENCES public.projects(organization_id, id)
    ON DELETE SET NULL
);

-- 12. Messages (Structured evidence + citations)
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  sender_type public.message_sender_type NOT NULL,
  sender_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  content text NOT NULL CHECK (char_length(trim(content)) > 0),
  structured_response jsonb CHECK (structured_response IS NULL OR jsonb_typeof(structured_response) = 'object'),
  citations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(citations) = 'array'),
  engine_used text CHECK (engine_used IS NULL OR char_length(engine_used) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_conversation_same_org_fkey
    FOREIGN KEY (organization_id, conversation_id)
    REFERENCES public.conversations(organization_id, id)
    ON DELETE CASCADE
);

-- 13. Traceability Join Tables (Same-org referential integrity enforced)
CREATE TABLE IF NOT EXISTS public.project_documents (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  document_id uuid NOT NULL,
  linked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, document_id),
  FOREIGN KEY (organization_id, project_id) REFERENCES public.projects(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, document_id) REFERENCES public.documents(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.decision_documents (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  decision_id uuid NOT NULL,
  document_id uuid NOT NULL,
  linked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (decision_id, document_id),
  FOREIGN KEY (organization_id, decision_id) REFERENCES public.decisions(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, document_id) REFERENCES public.documents(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.process_documents (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  process_id uuid NOT NULL,
  document_id uuid NOT NULL,
  linked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (process_id, document_id),
  FOREIGN KEY (organization_id, process_id) REFERENCES public.processes(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, document_id) REFERENCES public.documents(organization_id, id) ON DELETE CASCADE
);

-- 14. Activity Logs (Audit trail & real Dashboard feed)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 80),
  entity_type text NOT NULL CHECK (char_length(trim(entity_type)) BETWEEN 2 AND 60),
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0003: Indexes, Triggers & Atomic Backend RPCs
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
      RAISE EXCEPTION 'La organizaciÃ³n debe mantener al menos un propietario (owner).';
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
    RAISE EXCEPTION 'AutenticaciÃ³n requerida para crear una organizaciÃ³n.';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'El nombre de la organizaciÃ³n debe tener al menos 2 caracteres.';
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
    RAISE EXCEPTION 'AutenticaciÃ³n requerida para aceptar una invitaciÃ³n.';
  END IF;

  SELECT email INTO v_user_email FROM public.profiles WHERE id = v_user_id;

  SELECT * INTO v_inv
  FROM public.organization_invitations
  WHERE invite_code = trim(p_invite_code)
    AND accepted_at IS NULL
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'InvitaciÃ³n invÃ¡lida, expirada o ya utilizada.';
  END IF;

  IF lower(v_inv.email) <> lower(COALESCE(v_user_email, '')) THEN
    RAISE EXCEPTION 'Esta invitaciÃ³n pertenece a otro correo electrÃ³nico.';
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
    RAISE EXCEPTION 'AutenticaciÃ³n requerida.';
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
    RAISE EXCEPTION 'Acceso denegado a la organizaciÃ³n solicitada.';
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


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0004: Row Level Security (RLS) & Storage Policies
-- Enforces strict multi-tenant isolation and RBAC on every table and bucket.
-- =============================================================================

-- Enable RLS on ALL application tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connected_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.process_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_self_or_colleagues" ON public.profiles;
CREATE POLICY "profiles_select_self_or_colleagues"
  ON public.profiles FOR SELECT TO authenticated
  USING (public.can_read_profile(id));

DROP POLICY IF EXISTS "profiles_insert_self" ON public.profiles;
CREATE POLICY "profiles_insert_self"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- -----------------------------------------------------------------------------
-- 2. organizations
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "organizations_select_members" ON public.organizations;
CREATE POLICY "organizations_select_members"
  ON public.organizations FOR SELECT TO authenticated
  USING (public.is_org_member(id));

DROP POLICY IF EXISTS "organizations_update_admins" ON public.organizations;
CREATE POLICY "organizations_update_admins"
  ON public.organizations FOR UPDATE TO authenticated
  USING (public.has_org_role(id, ARRAY['owner', 'admin']::public.organization_role[]))
  WITH CHECK (public.has_org_role(id, ARRAY['owner', 'admin']::public.organization_role[]));

DROP POLICY IF EXISTS "organizations_delete_owner" ON public.organizations;
CREATE POLICY "organizations_delete_owner"
  ON public.organizations FOR DELETE TO authenticated
  USING (public.has_org_role(id, ARRAY['owner']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 3. organization_members
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "org_members_select_members" ON public.organization_members;
CREATE POLICY "org_members_select_members"
  ON public.organization_members FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "org_members_insert_admins" ON public.organization_members;
CREATE POLICY "org_members_insert_admins"
  ON public.organization_members FOR INSERT TO authenticated
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[])
    OR (
      public.has_org_role(organization_id, ARRAY['admin']::public.organization_role[])
      AND role <> 'owner'
    )
  );

DROP POLICY IF EXISTS "org_members_update_admins" ON public.organization_members;
CREATE POLICY "org_members_update_admins"
  ON public.organization_members FOR UPDATE TO authenticated
  USING (
    public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[])
    OR (
      public.has_org_role(organization_id, ARRAY['admin']::public.organization_role[])
      AND role <> 'owner'
    )
  )
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[])
    OR (
      public.has_org_role(organization_id, ARRAY['admin']::public.organization_role[])
      AND role <> 'owner'
    )
  );

DROP POLICY IF EXISTS "org_members_delete_admins" ON public.organization_members;
CREATE POLICY "org_members_delete_admins"
  ON public.organization_members FOR DELETE TO authenticated
  USING (
    public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[])
    OR (
      public.has_org_role(organization_id, ARRAY['admin']::public.organization_role[])
      AND role <> 'owner'
    )
    OR (user_id = auth.uid() AND role <> 'owner')
  );

-- -----------------------------------------------------------------------------
-- 4. organization_invitations
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "org_invitations_manage_admins" ON public.organization_invitations;
CREATE POLICY "org_invitations_manage_admins"
  ON public.organization_invitations FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]))
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    AND invited_by = auth.uid()
    AND role <> 'owner'
  );

-- -----------------------------------------------------------------------------
-- 5. connected_sources
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "connected_sources_select_members" ON public.connected_sources;
CREATE POLICY "connected_sources_select_members"
  ON public.connected_sources FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "connected_sources_write_admins" ON public.connected_sources;
CREATE POLICY "connected_sources_write_admins"
  ON public.connected_sources FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 6. documents
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "documents_select_members" ON public.documents;
CREATE POLICY "documents_select_members"
  ON public.documents FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) AND deleted_at IS NULL);

DROP POLICY IF EXISTS "documents_insert_contributors" ON public.documents;
CREATE POLICY "documents_insert_contributors"
  ON public.documents FOR INSERT TO authenticated
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[])
    AND uploaded_by = auth.uid()
  );

DROP POLICY IF EXISTS "documents_update_contributors" ON public.documents;
CREATE POLICY "documents_update_contributors"
  ON public.documents FOR UPDATE TO authenticated
  USING (
    public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    OR (
      public.has_org_role(organization_id, ARRAY['member']::public.organization_role[])
      AND uploaded_by = auth.uid()
    )
  )
  WITH CHECK (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "documents_delete_admins" ON public.documents;
CREATE POLICY "documents_delete_admins"
  ON public.documents FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 7. document_chunks
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "document_chunks_select_members" ON public.document_chunks;
CREATE POLICY "document_chunks_select_members"
  ON public.document_chunks FOR SELECT TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_chunks.document_id
        AND d.organization_id = document_chunks.organization_id
        AND d.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "document_chunks_write_admins" ON public.document_chunks;
CREATE POLICY "document_chunks_write_admins"
  ON public.document_chunks FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 8. projects, decisions, processes
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "projects_select_members" ON public.projects;
CREATE POLICY "projects_select_members"
  ON public.projects FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "projects_insert_contributors" ON public.projects;
CREATE POLICY "projects_insert_contributors"
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[])
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "projects_update_contributors" ON public.projects;
CREATE POLICY "projects_update_contributors"
  ON public.projects FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

DROP POLICY IF EXISTS "projects_delete_admins" ON public.projects;
CREATE POLICY "projects_delete_admins"
  ON public.projects FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

DROP POLICY IF EXISTS "decisions_select_members" ON public.decisions;
CREATE POLICY "decisions_select_members"
  ON public.decisions FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "decisions_insert_contributors" ON public.decisions;
CREATE POLICY "decisions_insert_contributors"
  ON public.decisions FOR INSERT TO authenticated
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[])
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "decisions_update_contributors" ON public.decisions;
CREATE POLICY "decisions_update_contributors"
  ON public.decisions FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

DROP POLICY IF EXISTS "decisions_delete_admins" ON public.decisions;
CREATE POLICY "decisions_delete_admins"
  ON public.decisions FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

DROP POLICY IF EXISTS "processes_select_members" ON public.processes;
CREATE POLICY "processes_select_members"
  ON public.processes FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "processes_insert_contributors" ON public.processes;
CREATE POLICY "processes_insert_contributors"
  ON public.processes FOR INSERT TO authenticated
  WITH CHECK (
    public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[])
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "processes_update_contributors" ON public.processes;
CREATE POLICY "processes_update_contributors"
  ON public.processes FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

DROP POLICY IF EXISTS "processes_delete_admins" ON public.processes;
CREATE POLICY "processes_delete_admins"
  ON public.processes FOR DELETE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 9. conversations & messages
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "conversations_select_members" ON public.conversations;
CREATE POLICY "conversations_select_members"
  ON public.conversations FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "conversations_insert_members" ON public.conversations;
CREATE POLICY "conversations_insert_members"
  ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (public.is_org_member(organization_id) AND created_by = auth.uid());

DROP POLICY IF EXISTS "conversations_update_creator_or_admins" ON public.conversations;
CREATE POLICY "conversations_update_creator_or_admins"
  ON public.conversations FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[])
  )
  WITH CHECK (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "conversations_delete_creator_or_admins" ON public.conversations;
CREATE POLICY "conversations_delete_creator_or_admins"
  ON public.conversations FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.has_org_role(organization_id, ARRAY['owner', 'admin']::public.organization_role[])
  );

DROP POLICY IF EXISTS "messages_select_members" ON public.messages;
CREATE POLICY "messages_select_members"
  ON public.messages FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "messages_insert_members" ON public.messages;
CREATE POLICY "messages_insert_members"
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    public.is_org_member(organization_id)
    AND (sender_user_id IS NULL OR sender_user_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- 10. Traceability join tables (project_documents, decision_documents, process_documents)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "project_documents_select_members" ON public.project_documents;
CREATE POLICY "project_documents_select_members"
  ON public.project_documents FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "project_documents_write_contributors" ON public.project_documents;
CREATE POLICY "project_documents_write_contributors"
  ON public.project_documents FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

DROP POLICY IF EXISTS "decision_documents_select_members" ON public.decision_documents;
CREATE POLICY "decision_documents_select_members"
  ON public.decision_documents FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "decision_documents_write_contributors" ON public.decision_documents;
CREATE POLICY "decision_documents_write_contributors"
  ON public.decision_documents FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

DROP POLICY IF EXISTS "process_documents_select_members" ON public.process_documents;
CREATE POLICY "process_documents_select_members"
  ON public.process_documents FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "process_documents_write_contributors" ON public.process_documents;
CREATE POLICY "process_documents_write_contributors"
  ON public.process_documents FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'admin', 'member']::public.organization_role[]));

-- -----------------------------------------------------------------------------
-- 11. activity_logs (Append-only for clients)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "activity_logs_select_members" ON public.activity_logs;
CREATE POLICY "activity_logs_select_members"
  ON public.activity_logs FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "activity_logs_insert_members" ON public.activity_logs;
CREATE POLICY "activity_logs_insert_members"
  ON public.activity_logs FOR INSERT TO authenticated
  WITH CHECK (
    public.is_org_member(organization_id)
    AND (actor_id IS NULL OR actor_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- 12. Supabase Storage: Private bucket `organization-documents`
-- Path format enforced: {organization_id}/{document_id}/{filename}
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'organization-documents',
  'organization-documents',
  false,
  52428800,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "org_docs_storage_select" ON storage.objects;
CREATE POLICY "org_docs_storage_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'organization-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_org_member(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "org_docs_storage_insert" ON storage.objects;
CREATE POLICY "org_docs_storage_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'organization-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner', 'admin', 'member']::public.organization_role[]
    )
  );

DROP POLICY IF EXISTS "org_docs_storage_update" ON storage.objects;
CREATE POLICY "org_docs_storage_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'organization-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner', 'admin']::public.organization_role[]
    )
  );

DROP POLICY IF EXISTS "org_docs_storage_delete" ON storage.objects;
CREATE POLICY "org_docs_storage_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'organization-documents'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.has_org_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner', 'admin']::public.organization_role[]
    )
  );


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0005: Explicit Table Grants for `authenticated`
-- Ensures PostgREST access for authenticated users while Row Level Security
-- enforces strict multi-tenant isolation on every single table.
-- =============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.organizations,
  public.organization_members,
  public.organization_invitations,
  public.connected_sources,
  public.documents,
  public.document_chunks,
  public.projects,
  public.decisions,
  public.processes,
  public.conversations,
  public.messages,
  public.project_documents,
  public.decision_documents,
  public.process_documents
TO authenticated;

-- Activity logs are append-only for authenticated clients
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;
REVOKE UPDATE, DELETE ON public.activity_logs FROM authenticated;

-- Ensure anon has zero direct access to tenant tables
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0006: Atomic Document Chunk Indexing RPCs
-- Allows owners, admins, and the document's uploading member to atomically
-- persist extracted chunks into `document_chunks` and transition document status
-- (`uploaded -> processing -> indexed / failed`) with strict org isolation.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.save_document_chunks(
  p_document_id uuid,
  p_chunks jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_doc public.documents;
  v_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AutenticaciÃ³n requerida.';
  END IF;

  IF p_chunks IS NULL OR jsonb_typeof(p_chunks) <> 'array' OR jsonb_array_length(p_chunks) = 0 THEN
    RAISE EXCEPTION 'Se requiere al menos un fragmento vÃ¡lido para indexar el documento.';
  END IF;

  SELECT * INTO v_doc
  FROM public.documents
  WHERE id = p_document_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento no encontrado o eliminado.';
  END IF;

  IF NOT (
    public.has_org_role(v_doc.organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    OR (
      public.has_org_role(v_doc.organization_id, ARRAY['member']::public.organization_role[])
      AND v_doc.uploaded_by = v_user_id
    )
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para indexar este documento.';
  END IF;

  DELETE FROM public.document_chunks
  WHERE document_id = v_doc.id AND organization_id = v_doc.organization_id;

  INSERT INTO public.document_chunks (
    organization_id,
    document_id,
    chunk_index,
    content,
    token_count,
    metadata
  )
  SELECT
    v_doc.organization_id,
    v_doc.id,
    COALESCE((elem ->> 'chunk_index')::integer, (ord - 1)::integer),
    trim(elem ->> 'content'),
    NULLIF((elem ->> 'token_count')::integer, 0),
    COALESCE(elem -> 'metadata', '{}'::jsonb)
  FROM jsonb_array_elements(p_chunks) WITH ORDINALITY AS t(elem, ord)
  WHERE char_length(trim(COALESCE(elem ->> 'content', ''))) > 0;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'NingÃºn fragmento contenÃ­a texto indexable.';
  END IF;

  UPDATE public.documents
  SET
    status = 'indexed',
    chunk_count = v_inserted,
    processing_error = NULL
  WHERE id = v_doc.id;

  INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_doc.organization_id,
    v_user_id,
    'document.indexed',
    'document',
    v_doc.id,
    jsonb_build_object('title', v_doc.title, 'chunk_count', v_inserted)
  );

  RETURN v_inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_document_processing_failed(
  p_document_id uuid,
  p_error_message text
)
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
    RAISE EXCEPTION 'AutenticaciÃ³n requerida.';
  END IF;

  SELECT * INTO v_doc
  FROM public.documents
  WHERE id = p_document_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento no encontrado o eliminado.';
  END IF;

  IF NOT (
    public.has_org_role(v_doc.organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    OR (
      public.has_org_role(v_doc.organization_id, ARRAY['member']::public.organization_role[])
      AND v_doc.uploaded_by = v_user_id
    )
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para actualizar el estado de este documento.';
  END IF;

  UPDATE public.documents
  SET
    status = 'failed',
    processing_error = left(COALESCE(NULLIF(trim(p_error_message), ''), 'Error al procesar el archivo.'), 500)
  WHERE id = v_doc.id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_document_chunks(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_document_processing_failed(uuid, text) TO authenticated;


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0007: Support pgvector Embeddings in save_document_chunks
-- Backwards-compatible upgrade: accepts optional 1536-dim embedding vector string
-- (e.g. "[0.012,-0.034,...]") per chunk when generated by /api/embeddings.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.save_document_chunks(
  p_document_id uuid,
  p_chunks jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_doc public.documents;
  v_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AutenticaciÃ³n requerida.';
  END IF;

  IF p_chunks IS NULL OR jsonb_typeof(p_chunks) <> 'array' OR jsonb_array_length(p_chunks) = 0 THEN
    RAISE EXCEPTION 'Se requiere al menos un fragmento vÃ¡lido para indexar el documento.';
  END IF;

  SELECT * INTO v_doc
  FROM public.documents
  WHERE id = p_document_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento no encontrado o eliminado.';
  END IF;

  IF NOT (
    public.has_org_role(v_doc.organization_id, ARRAY['owner', 'admin']::public.organization_role[])
    OR (
      public.has_org_role(v_doc.organization_id, ARRAY['member']::public.organization_role[])
      AND v_doc.uploaded_by = v_user_id
    )
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para indexar este documento.';
  END IF;

  DELETE FROM public.document_chunks
  WHERE document_id = v_doc.id AND organization_id = v_doc.organization_id;

  INSERT INTO public.document_chunks (
    organization_id,
    document_id,
    chunk_index,
    content,
    token_count,
    metadata,
    embedding
  )
  SELECT
    v_doc.organization_id,
    v_doc.id,
    COALESCE((elem ->> 'chunk_index')::integer, (ord - 1)::integer),
    trim(elem ->> 'content'),
    NULLIF((elem ->> 'token_count')::integer, 0),
    COALESCE(elem -> 'metadata', '{}'::jsonb),
    CASE
      WHEN NULLIF(trim(COALESCE(elem ->> 'embedding', '')), '') IS NOT NULL
        THEN (elem ->> 'embedding')::extensions.vector(1536)
      ELSE NULL
    END
  FROM jsonb_array_elements(p_chunks) WITH ORDINALITY AS t(elem, ord)
  WHERE char_length(trim(COALESCE(elem ->> 'content', ''))) > 0;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RAISE EXCEPTION 'NingÃºn fragmento contenÃ­a texto indexable.';
  END IF;

  UPDATE public.documents
  SET
    status = 'indexed',
    chunk_count = v_inserted,
    processing_error = NULL
  WHERE id = v_doc.id;

  INSERT INTO public.activity_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_doc.organization_id,
    v_user_id,
    'document.indexed',
    'document',
    v_doc.id,
    jsonb_build_object('title', v_doc.title, 'chunk_count', v_inserted)
  );

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_document_chunks(uuid, jsonb) TO authenticated;


-- =============================================================================
-- UBIKA MVP 0.1 â€” Migration 0008: Verified Account Deletion & Safe FK Cascades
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
      jsonb_build_object('note', 'Un miembro eliminÃ³ permanentemente su cuenta personal.')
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


-- =============================================================================
-- MIGRATION 0009: Owner-Only Employee Profile, Department & Role Governance
-- =============================================================================
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;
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
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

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

DROP POLICY IF EXISTS "org_members_update_admins" ON public.organization_members;
DROP POLICY IF EXISTS "org_members_update_owner_only" ON public.organization_members;

CREATE POLICY "org_members_update_owner_only"
  ON public.organization_members FOR UPDATE TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]))
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner']::public.organization_role[]));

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


ALTER TABLE public.organization_invitations
  ADD COLUMN IF NOT EXISTS department TEXT CHECK (department IS NULL OR char_length(department) <= 120),
  ADD COLUMN IF NOT EXISTS job_title TEXT CHECK (job_title IS NULL OR char_length(job_title) <= 120);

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
