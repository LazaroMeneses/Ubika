-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0002: Multi-Tenant Relational Core Tables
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
