import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { myceliumAdapter } from '@/integrations/mycelium/adapter';
import {
  documentService,
  type CreateConnectedSourceInput,
  type OrganizationDocumentItem,
  type UpdateDocumentMetadataInput,
  type UploadDocumentInput,
} from '@/services/document.service';

export function useOrganizationDocuments(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['memory', 'documents', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return documentService.listDocuments(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useDocumentChunks(
  organizationId: string | null | undefined,
  documentId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['memory', 'chunks', organizationId, documentId],
    queryFn: () => {
      if (!organizationId || !documentId) throw new Error('Documento requerido.');
      return documentService.listDocumentChunks(organizationId, documentId);
    },
    enabled: Boolean(organizationId && documentId),
  });
}

export function useConnectedSources(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['memory', 'sources', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return documentService.listConnectedSources(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useMyceliumStatus() {
  return useQuery({
    queryKey: ['memory', 'mycelium-status'],
    queryFn: () => myceliumAdapter.getStatus(),
    staleTime: 60_000,
  });
}

export function useUploadDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UploadDocumentInput) => documentService.uploadAndProcessDocument(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useReprocessDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ doc, actorId }: { doc: OrganizationDocumentItem; actorId: string }) =>
      documentService.reprocessDocument(doc, actorId),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] });
      void queryClient.invalidateQueries({
        queryKey: ['memory', 'chunks', vars.doc.organizationId, vars.doc.id],
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateDocumentMetadataMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateDocumentMetadataInput) =>
      documentService.updateDocumentMetadata(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (doc: OrganizationDocumentItem) => documentService.deleteDocumentSafely(doc),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCreateConnectedSourceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConnectedSourceInput) =>
      documentService.createConnectedSource(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memory', 'sources'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
