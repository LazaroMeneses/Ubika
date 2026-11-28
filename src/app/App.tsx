import { BrowserRouter } from 'react-router-dom';
import { useCapacitorAndroid } from '@/hooks/useCapacitorAndroid';
import { useKeyboardViewport } from '@/hooks/useKeyboardViewport';
import { AppProviders } from './providers';
import { AppRoutes } from './router';

export function App() {
  useCapacitorAndroid();
  useKeyboardViewport();

  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
