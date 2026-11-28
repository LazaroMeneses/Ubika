import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildOrganizationDocumentPath,
  MAX_DOCUMENT_SIZE_BYTES,
  STORAGE_BUCKETS,
} from '@/integrations/supabase/client';

const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'supabase', 'migrations');

const EXPECTED_TABLES = [
  'profiles',
  'organizations',
  'organization_members',
  'organization_invitations',
  'connected_sources',
  'documents',
  'document_chunks',
  'projects',
  'decisions',
  'processes',
  'conversations',
  'messages',
  'project_documents',
  'decision_documents',
  'process_documents',
  'activity_logs',
];

describe('Stage 4 — Supabase Migrations & Security Hygiene', () => {
  it('ships all 9 ordered versioned SQL migrations', () => {
    const files = fs.readdirSync(MIGRATIONS_DIR).sort();
    expect(files).toEqual([
      '202611270001_extensions_and_enums.sql',
      '202611270002_core_tables.sql',
      '202611270003_indexes_triggers_and_rpc.sql',
      '202611270004_rls_and_storage_policies.sql',
      '202611270005_authenticated_table_grants.sql',
      '202611270006_document_indexing_rpc.sql',
      '202611270007_chunk_embeddings_rpc.sql',
      '202611270008_account_deletion_verification.sql',
      '202611280009_owner_only_employee_profiles.sql',
    ]);
  });

  it('enables Row Level Security on every core table', () => {
    const rlsSql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '202611270004_rls_and_storage_policies.sql'),
      'utf8',
    );

    for (const table of EXPECTED_TABLES) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('creates private organization-documents bucket with strict storage policies', () => {
    const rlsSql = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '202611270004_rls_and_storage_policies.sql'),
      'utf8',
    );

    expect(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS).toBe('organization-documents');
    expect(MAX_DOCUMENT_SIZE_BYTES).toBe(52_428_800);
    expect(rlsSql).toContain("'organization-documents'");
    expect(rlsSql).toContain('org_docs_storage_select');
    expect(rlsSql).toContain('org_docs_storage_insert');
    expect(rlsSql).toContain('org_docs_storage_delete');
  });

  it('never leaks private or service_role keys into .env.local or .env.example', () => {
    for (const fileName of ['.env.example', '.env.local']) {
      const fullPath = path.join(ROOT_DIR, fileName);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        const activeLines = content
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0 && !line.startsWith('#'));

        expect(content).not.toMatch(/sb_secret_[A-Za-z0-9_-]+/);
        expect(content).not.toMatch(/AQ\.[A-Za-z0-9_-]{20,}/);
        expect(content).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
        for (const line of activeLines) {
          expect(line).not.toMatch(/SERVICE_ROLE|SECRET_KEY|GEMINI_API_KEY/i);
        }
      }
    }
  });

  it('builds sanitized multi-tenant storage paths for organization documents', () => {
    const storagePath = buildOrganizationDocumentPath(
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
      'Manual Incorporación 2026 (v1).pdf',
    );

    expect(storagePath).toBe(
      '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/Manual_Incorporacion_2026_v1_.pdf',
    );
  });
});
