import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { projectService, type SaveProjectInput } from '@/services/project.service';

export function useOrganizationProjects(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['operations', 'projects', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return projectService.listProjects(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useCreateProjectMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveProjectInput) => projectService.createProject(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateProjectMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, input }: { projectId: string; input: SaveProjectInput }) =>
      projectService.updateProject(projectId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteProjectMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      projectId,
      projectName,
      actorId,
    }: {
      organizationId: string;
      projectId: string;
      projectName: string;
      actorId: string;
    }) => projectService.deleteProject(organizationId, projectId, projectName, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] });
      void queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
