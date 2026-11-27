-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0004: Row Level Security (RLS) & Storage Policies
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
