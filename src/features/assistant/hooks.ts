import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { aiService } from '@/services/ai.service';
import {
  assistantService,
  type SendAssistantQueryInput,
} from '@/services/assistant.service';

export function useAIHealth() {
  return useQuery({
    queryKey: ['assistant', 'ai-health'],
    queryFn: () => aiService.checkHealth(),
    staleTime: 60_000,
  });
}

export function useAssistantConversations(organizationId: string | null | undefined) {
  return useQuery({
    queryKey: ['assistant', 'conversations', organizationId],
    queryFn: () => {
      if (!organizationId) throw new Error('Organización requerida.');
      return assistantService.listConversations(organizationId);
    },
    enabled: Boolean(organizationId),
  });
}

export function useConversationMessages(
  organizationId: string | null | undefined,
  conversationId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['assistant', 'messages', organizationId, conversationId],
    queryFn: () => {
      if (!organizationId || !conversationId) throw new Error('Conversación requerida.');
      return assistantService.listMessages(organizationId, conversationId);
    },
    enabled: Boolean(organizationId && conversationId),
  });
}

export function useCreateConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      userId,
      title,
      isDemo,
    }: {
      organizationId: string;
      userId: string;
      title?: string;
      isDemo?: boolean;
    }) => assistantService.createConversation(organizationId, userId, { title, isDemo }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['assistant', 'conversations', vars.organizationId],
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteConversationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      conversationId,
    }: {
      organizationId: string;
      conversationId: string;
    }) => assistantService.deleteConversation(organizationId, conversationId),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['assistant', 'conversations', vars.organizationId],
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useSendAssistantMessageMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SendAssistantQueryInput) => assistantService.sendMessage(input),
    onSuccess: (data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: ['assistant', 'messages', vars.organizationId, vars.conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['assistant', 'conversations', vars.organizationId],
      });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      // Refresh operational modules immediately when the assistant created/updated records
      if (data.structuredResponse?.executedActions?.some((a) => a.status === 'executed')) {
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
        void queryClient.invalidateQueries({ queryKey: ['decisions'] });
        void queryClient.invalidateQueries({ queryKey: ['processes'] });
      }
    },
  });
}
