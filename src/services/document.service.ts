import {
  buildOrganizationDocumentPath,
  getSupabaseClient,
  STORAGE_BUCKETS,
} from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/database.types';
import type {
  ConnectedSourceStatus,
  ConnectedSourceType,
  DocumentStatus,
} from '@/types/domain';
import { AppError } from '@/utils/errors';
import { aiService } from './ai.service';
import {
  computeFileSha256,
  extractAndChunkFile,
  readArrayBufferFromFile,
  validateDocumentFile,
  type ExtractedChunkPayload,
} from './file-processing.service';

type DocumentRow = Database['public']['Tables']['documents']['Row'];
type SourceRow = Database['public']['Tables']['connected_sources']['Row'];

export interface OrganizationDocumentItem {
  id: string;
  organizationId: string;
  sourceId: string | null;
  sourceName: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storagePath: string;
  category: string | null;
  tags: string[];
  status: DocumentStatus;
  processingError: string | null;
  chunkCount: number;
  checksumSha256: string | null;
  uploadedBy: string | null;
  uploaderName: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunkItem {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  tokenCount: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ConnectedSourceItem {
  id: string;
  organizationId: string;
  sourceType: ConnectedSourceType;
  name: string;
  status: ConnectedSourceStatus;
  configMetadata: Record<string, unknown>;
  lastSyncedAt: string | null;
  createdAt: string;
}

export type UploadProgressPhase =
  | 'validating'
  | 'uploading_storage'
  | 'registering_document'
  | 'extracting_text'
  | 'indexing_chunks'
  | 'completed';

export interface UploadDocumentInput {
  organizationId: string;
  userId: string;
  file: File;
  title: string;
  category: string;
  tags: string[];
  sourceId?: string | null;
  onProgress?: (phase: UploadProgressPhase) => void;
}

export interface UploadDocumentResult {
  documentId: string;
  status: DocumentStatus;
  chunkCount: number;
  processingError: string | null;
}

export interface UpdateDocumentMetadataInput {
  organizationId: string;
  documentId: string;
  actorId: string;
  title: string;
  category: string | null;
  tags: string[];
}

export interface CreateConnectedSourceInput {
  organizationId: string;
  actorId: string;
  name: string;
  sourceType: ConnectedSourceType;
  description?: string;
}

function mapDocumentError(error: { message?: string; code?: string }): AppError {
  const msg = (error.message ?? '').toLowerCase();
  if (error.code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return new AppError(
      'FORBIDDEN',
      'No tienes permisos suficientes en esta organización para realizar esta acción sobre documentos.',
    );
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación sobre documentos.',
  );
}

async function persistIndexedChunks(
  organizationId: string,
  documentId: string,
  documentTitle: string,
  actorId: string,
  chunks: ExtractedChunkPayload[],
): Promise<number> {
  const supabase = getSupabaseClient();
  // Best-effort semantic embeddings via /api/embeddings (falls back cleanly to FTS if unconfigured)
  const embeddingLiterals = await aiService.embedTexts(
    chunks.map((chunk) => `${documentTitle}\n${chunk.content}`),
    'document',
  );

  const payload = chunks.map((chunk, idx) => ({
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    token_count: chunk.tokenCount,
    metadata: chunk.metadata as Json,
    embedding: embeddingLiterals?.[idx] ?? null,
  }));

  // Prefer atomic SECURITY DEFINER RPC (Migrations 0006/0007 — works for owner, admin, and uploading member)
  const { data: rpcCount, error: rpcError } = await supabase.rpc('save_document_chunks', {
    p_document_id: documentId,
    p_chunks: payload as unknown as Json,
  });

  if (!rpcError && typeof rpcCount === 'number') {
    return rpcCount;
  }

  // Graceful fallback if Migration 0006 has not been run yet in remote SQL Editor (owner/admin direct RLS path)
  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    (rpcError?.message ?? '').toLowerCase().includes('could not find the function');

  if (!isMissingRpc && rpcError) {
    throw mapDocumentError(rpcError);
  }

  const { error: deleteErr } = await supabase
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId)
    .eq('organization_id', organizationId);

  if (deleteErr) {
    throw mapDocumentError(deleteErr);
  }

  const rows = chunks.map((chunk, idx) => ({
    organization_id: organizationId,
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    token_count: chunk.tokenCount,
    metadata: chunk.metadata as Json,
    embedding: embeddingLiterals?.[idx] ?? null,
  }));

  const { error: insertErr } = await supabase.from('document_chunks').insert(rows);
  if (insertErr) {
    throw mapDocumentError(insertErr);
  }

  const { error: updateErr } = await supabase
    .from('documents')
    .update({
      status: 'indexed',
      chunk_count: chunks.length,
      processing_error: null,
    })
    .eq('id', documentId)
    .eq('organization_id', organizationId);

  if (updateErr) {
    throw mapDocumentError(updateErr);
  }

  await supabase.from('activity_logs').insert({
    organization_id: organizationId,
    actor_id: actorId,
    action: 'document.indexed',
    entity_type: 'document',
    entity_id: documentId,
    metadata: { title: documentTitle, chunk_count: chunks.length },
  });

  return chunks.length;
}

async function markDocumentFailed(
  organizationId: string,
  documentId: string,
  reason: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const safeReason = reason.trim().slice(0, 500) || 'Error al procesar el documento.';

  const { error: rpcError } = await supabase.rpc('mark_document_processing_failed', {
    p_document_id: documentId,
    p_error_message: safeReason,
  });

  if (!rpcError) return;

  await supabase
    .from('documents')
    .update({ status: 'failed', processing_error: safeReason })
    .eq('id', documentId)
    .eq('organization_id', organizationId);
}

export const documentService = {
  async listDocuments(organizationId: string): Promise<OrganizationDocumentItem[]> {
    const supabase = getSupabaseClient();

    const [docsRes, sourcesRes] = await Promise.all([
      supabase
        .from('documents')
        .select('*')
        .eq('organization_id', organizationId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      supabase
        .from('connected_sources')
        .select('id, name')
        .eq('organization_id', organizationId),
    ]);

    if (docsRes.error) {
      throw mapDocumentError(docsRes.error);
    }

    const docRows: DocumentRow[] = docsRes.data ?? [];
    const sourceMap = new Map((sourcesRes.data ?? []).map((s) => [s.id, s.name]));

    const uploaderIds = Array.from(
      new Set(docRows.map((d) => d.uploaded_by).filter((id): id is string => Boolean(id))),
    );
    const uploaderMap = new Map<string, string>();

    if (uploaderIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', uploaderIds);

      for (const p of profiles ?? []) {
        uploaderMap.set(p.id, p.full_name?.trim() || p.email);
      }
    }

    return docRows.map((doc) => ({
      id: doc.id,
      organizationId: doc.organization_id,
      sourceId: doc.source_id,
      sourceName: doc.source_id ? (sourceMap.get(doc.source_id) ?? null) : null,
      title: doc.title,
      fileName: doc.file_name,
      mimeType: doc.mime_type,
      fileSizeBytes: doc.file_size_bytes,
      storagePath: doc.storage_path,
      category: doc.category,
      tags: doc.tags ?? [],
      status: doc.status,
      processingError: doc.processing_error,
      chunkCount: doc.chunk_count,
      checksumSha256: doc.checksum_sha256,
      uploadedBy: doc.uploaded_by,
      uploaderName: doc.uploaded_by
        ? (uploaderMap.get(doc.uploaded_by) ?? 'Miembro')
        : 'Usuario eliminado',
      createdAt: doc.created_at,
      updatedAt: doc.updated_at,
    }));
  },

  async listDocumentChunks(
    organizationId: string,
    documentId: string,
  ): Promise<DocumentChunkItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('document_chunks')
      .select('id, document_id, chunk_index, content, token_count, metadata, created_at')
      .eq('organization_id', organizationId)
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true });

    if (error) {
      throw mapDocumentError(error);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      documentId: row.document_id,
      chunkIndex: row.chunk_index,
      content: row.content,
      tokenCount: row.token_count,
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {},
      createdAt: row.created_at,
    }));
  },

  async uploadAndProcessDocument(input: UploadDocumentInput): Promise<UploadDocumentResult> {
    const supabase = getSupabaseClient();
    input.onProgress?.('validating');

    const validated = validateDocumentFile(input.file);
    const buffer = await readArrayBufferFromFile(input.file);
    const checksumSha256 = await computeFileSha256(buffer);

    const documentId = crypto.randomUUID();
    const storagePath = buildOrganizationDocumentPath(
      input.organizationId,
      documentId,
      input.file.name,
    );

    // 1. Upload original binary to private organization-scoped Storage bucket
    input.onProgress?.('uploading_storage');
    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS)
      .upload(storagePath, input.file, {
        contentType: validated.canonicalMimeType,
        upsert: false,
      });

    if (uploadError) {
      throw mapDocumentError(uploadError);
    }

    // 2. Register real document metadata row (`status: 'uploaded'`)
    input.onProgress?.('registering_document');
    const { error: insertError } = await supabase.from('documents').insert({
      id: documentId,
      organization_id: input.organizationId,
      source_id: input.sourceId ?? null,
      title: input.title.trim(),
      file_name: input.file.name,
      mime_type: validated.canonicalMimeType,
      file_size_bytes: input.file.size,
      storage_path: storagePath,
      category: input.category.trim(),
      tags: input.tags,
      status: 'uploaded',
      checksum_sha256: checksumSha256,
      uploaded_by: input.userId,
    });

    if (insertError) {
      // Roll back orphaned Storage object if DB insert failed
      await supabase.storage.from(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS).remove([storagePath]);
      throw mapDocumentError(insertError);
    }

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.userId,
      action: 'document.uploaded',
      entity_type: 'document',
      entity_id: documentId,
      metadata: { title: input.title.trim(), file_name: input.file.name },
    });

    // 3. Transition to `processing` and run verified format extractor + chunker
    input.onProgress?.('extracting_text');
    await supabase
      .from('documents')
      .update({ status: 'processing', processing_error: null })
      .eq('id', documentId)
      .eq('organization_id', input.organizationId);

    try {
      const extracted = await extractAndChunkFile(input.file);
      input.onProgress?.('indexing_chunks');

      const indexedCount = await persistIndexedChunks(
        input.organizationId,
        documentId,
        input.title.trim(),
        input.userId,
        extracted.chunks,
      );

      input.onProgress?.('completed');
      return {
        documentId,
        status: 'indexed',
        chunkCount: indexedCount,
        processingError: null,
      };
    } catch (processingErr) {
      const reason =
        processingErr instanceof Error
          ? processingErr.message
          : 'No se pudo extraer texto del archivo.';
      await markDocumentFailed(input.organizationId, documentId, reason);
      return {
        documentId,
        status: 'failed',
        chunkCount: 0,
        processingError: reason,
      };
    }
  },

  async reprocessDocument(
    doc: OrganizationDocumentItem,
    actorId: string,
  ): Promise<UploadDocumentResult> {
    const supabase = getSupabaseClient();

    await supabase
      .from('documents')
      .update({ status: 'processing', processing_error: null })
      .eq('id', doc.id)
      .eq('organization_id', doc.organizationId);

    try {
      const { data: blob, error: downloadError } = await supabase.storage
        .from(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS)
        .download(doc.storagePath);

      if (downloadError || !blob) {
        throw new AppError(
          'NETWORK_ERROR',
          downloadError?.message || 'No se pudo descargar el archivo original desde Storage.',
        );
      }

      const file = new File([blob], doc.fileName, { type: doc.mimeType });
      const extracted = await extractAndChunkFile(file);

      const indexedCount = await persistIndexedChunks(
        doc.organizationId,
        doc.id,
        doc.title,
        actorId,
        extracted.chunks,
      );

      return {
        documentId: doc.id,
        status: 'indexed',
        chunkCount: indexedCount,
        processingError: null,
      };
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'No se pudo reprocesar el documento.';
      await markDocumentFailed(doc.organizationId, doc.id, reason);
      return {
        documentId: doc.id,
        status: 'failed',
        chunkCount: 0,
        processingError: reason,
      };
    }
  },

  async updateDocumentMetadata(input: UpdateDocumentMetadataInput): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('documents')
      .update({
        title: input.title.trim(),
        category: input.category?.trim() || null,
        tags: input.tags,
      })
      .eq('id', input.documentId)
      .eq('organization_id', input.organizationId);

    if (error) {
      throw mapDocumentError(error);
    }

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'document.updated',
      entity_type: 'document',
      entity_id: input.documentId,
      metadata: { title: input.title.trim(), category: input.category },
    });
  },

  async createSignedDownloadUrl(storagePath: string, expiresInSeconds = 120): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS)
      .createSignedUrl(storagePath, expiresInSeconds);

    if (error || !data?.signedUrl) {
      throw mapDocumentError(
        error ?? { message: 'No fue posible generar un enlace temporal seguro para el archivo.' },
      );
    }

    return data.signedUrl;
  },

  async deleteDocumentSafely(doc: OrganizationDocumentItem): Promise<void> {
    const supabase = getSupabaseClient();

    // 1. Atomic backend RPC checks permissions, removes chunks, soft-deletes record & logs audit entry
    const { error } = await supabase.rpc('soft_delete_document', {
      p_document_id: doc.id,
    });

    if (error) {
      throw mapDocumentError(error);
    }

    // 2. Best-effort removal from private Storage (enforced by Storage DELETE RLS for owner/admin)
    try {
      await supabase.storage.from(STORAGE_BUCKETS.ORGANIZATION_DOCUMENTS).remove([doc.storagePath]);
    } catch {
      // Soft delete and chunk cleanup already succeeded consistently in DB
    }
  },

  async listConnectedSources(organizationId: string): Promise<ConnectedSourceItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('connected_sources')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: true });

    if (error) {
      throw mapDocumentError(error);
    }

    return (data ?? []).map((row: SourceRow) => ({
      id: row.id,
      organizationId: row.organization_id,
      sourceType: row.source_type,
      name: row.name,
      status: row.status,
      configMetadata:
        row.config_metadata &&
        typeof row.config_metadata === 'object' &&
        !Array.isArray(row.config_metadata)
          ? (row.config_metadata as Record<string, unknown>)
          : {},
      lastSyncedAt: row.last_synced_at,
      createdAt: row.created_at,
    }));
  },

  async createConnectedSource(input: CreateConnectedSourceInput): Promise<ConnectedSourceItem> {
    const supabase = getSupabaseClient();
    // External connectors are honestly marked `pending_setup` until live sync workers exist
    const initialStatus: ConnectedSourceStatus =
      input.sourceType === 'manual_upload' ? 'active' : 'pending_setup';

    const { data, error } = await supabase
      .from('connected_sources')
      .insert({
        organization_id: input.organizationId,
        source_type: input.sourceType,
        name: input.name.trim(),
        status: initialStatus,
        config_metadata: {
          description: input.description?.trim() || null,
          sync_mode: input.sourceType === 'manual_upload' ? 'direct_upload' : 'pending_connector',
        },
        created_by: input.actorId,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapDocumentError(error ?? { message: 'No se pudo registrar la fuente.' });
    }

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'source.created',
      entity_type: 'connected_source',
      entity_id: data.id,
      metadata: { name: data.name, source_type: data.source_type, status: data.status },
    });

    return {
      id: data.id,
      organizationId: data.organization_id,
      sourceType: data.source_type,
      name: data.name,
      status: data.status,
      configMetadata:
        data.config_metadata &&
        typeof data.config_metadata === 'object' &&
        !Array.isArray(data.config_metadata)
          ? (data.config_metadata as Record<string, unknown>)
          : {},
      lastSyncedAt: data.last_synced_at,
      createdAt: data.created_at,
    };
  },
};
