-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0005: Explicit Table Grants for `authenticated`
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
