import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { decisionService, type SaveDecisionInput } from '@/services/decision.service';

export function useOrganizationDecisions(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['operations', 'decisions', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return decisionService.listDecisions(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useCreateDecisionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveDecisionInput) => decisionService.createDecision(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateDecisionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ decisionId, input }: { decisionId: string; input: SaveDecisionInput }) =>
      decisionService.updateDecision(decisionId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteDecisionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      decisionId,
      title,
      actorId,
    }: {
      organizationId: string;
      decisionId: string;
      title: string;
      actorId: string;
    }) => decisionService.deleteDecision(organizationId, decisionId, title, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
