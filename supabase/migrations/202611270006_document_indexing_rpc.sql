-- =============================================================================
-- UBIKA MVP 0.1 — Migration 0006: Atomic Document Chunk Indexing RPCs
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
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  IF p_chunks IS NULL OR jsonb_typeof(p_chunks) <> 'array' OR jsonb_array_length(p_chunks) = 0 THEN
    RAISE EXCEPTION 'Se requiere al menos un fragmento válido para indexar el documento.';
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
    RAISE EXCEPTION 'Ningún fragmento contenía texto indexable.';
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
    RAISE EXCEPTION 'Autenticación requerida.';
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
