import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ErrorBoundary } from '@/components/feedback/ErrorBoundary';
import { AuthProvider } from '@/features/authentication/AuthContext';
import type { AuthContextValue } from '@/features/authentication/auth-context';

interface AppProvidersProps {
  children: ReactNode;
  authOverride?: AuthContextValue;
}

export function AppProviders({ children, authOverride }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
          mutations: {
            retry: 0,
          },
        },
      }),
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialValue={authOverride}>{children}</AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
