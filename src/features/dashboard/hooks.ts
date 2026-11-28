import { useQuery } from '@tanstack/react-query';
import { dashboardService } from '@/services/dashboard.service';

export function useDashboardSnapshot(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['dashboard', 'snapshot', organizationId],
    queryFn: () => {
      if (!organizationId) {
        throw new Error('Organización activa requerida.');
      }
      return dashboardService.getOrganizationSnapshot(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}
