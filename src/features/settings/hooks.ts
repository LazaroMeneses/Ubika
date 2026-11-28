import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  userService,
  type CreateInvitationInput,
  type UpdateEmployeeProfileByOwnerInput,
  type UpdateOrganizationInput,
  type UpdateProfileInput,
} from '@/services/user.service';
import type { OrganizationRole } from '@/types/domain';

export function useOrganizationMembers(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['organization', 'members', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return userService.listOrganizationMembers(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useOrganizationInvitations(
  organizationId: string | null | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['organization', 'invitations', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return userService.listOrganizationInvitations(organizationId);
    },
    enabled: Boolean(organizationId) && enabled,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
      activeOrganizationId,
      callerRole,
      activeMembershipId,
    }: {
      userId: string;
      input: UpdateProfileInput;
      activeOrganizationId?: string | null;
      callerRole?: OrganizationRole | null;
      activeMembershipId?: string | null;
    }) =>
      userService.updateMyProfile(
        userId,
        input,
        activeOrganizationId,
        callerRole,
        activeMembershipId,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateEmployeeProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateEmployeeProfileByOwnerInput) =>
      userService.updateEmployeeProfileByOwner(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['processes'] });
    },
  });
}

export function useUpdateOrganizationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      actorId,
      input,
    }: {
      organizationId: string;
      actorId: string;
      input: UpdateOrganizationInput;
    }) => userService.updateOrganizationDetails(organizationId, actorId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateMemberRoleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      membershipId,
      newRole,
      actorId,
    }: {
      organizationId: string;
      membershipId: string;
      newRole: OrganizationRole;
      actorId: string;
    }) => userService.updateMemberRole(organizationId, membershipId, newRole, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useRemoveMemberMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      membershipId,
      actorId,
    }: {
      organizationId: string;
      membershipId: string;
      actorId: string;
    }) => userService.removeOrganizationMember(organizationId, membershipId, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCreateInvitationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      actorId,
      input,
    }: {
      organizationId: string;
      actorId: string;
      input: CreateInvitationInput;
    }) => userService.createOrganizationInvitation(organizationId, actorId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useRevokeInvitationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      invitationId,
      actorId,
    }: {
      organizationId: string;
      invitationId: string;
      actorId: string;
    }) => userService.revokeOrganizationInvitation(organizationId, invitationId, actorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', 'invitations'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
