-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0001: Extensions & Domain Enums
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
