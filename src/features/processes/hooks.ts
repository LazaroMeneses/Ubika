import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { processService, type SaveProcessInput } from '@/services/process.service';

export function useOrganizationProcesses(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['operations', 'processes', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return processService.listProcesses(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useCreateProcessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveProcessInput) => processService.createProcess(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateProcessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ processId, input }: { processId: string; input: SaveProcessInput }) =>
      processService.updateProcess(processId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteProcessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      processId,
      title,
      actorId,
    }: {
      organizationId: string;
      processId: string;
      title: string;
      actorId: string;
    }) => processService.deleteProcess(organizationId, processId, title, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
