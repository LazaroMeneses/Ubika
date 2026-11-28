import { BrowserRouter } from 'react-router-dom';
import { useCapacitorAndroid } from '@/hooks/useCapacitorAndroid';
import { AppProviders } from './providers';
import { AppRoutes } from './router';

export function App() {
  useCapacitorAndroid();

  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
