import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';

function renderAt(initialPath: string) {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('UBIKA AppShell & Foundation Routes', () => {
  it('renders UBIKA brand identity and honest system readiness on root route', () => {
    renderAt('/');

    expect(screen.getByRole('heading', { name: /Tu empresa tiene memoria\./i })).toBeInTheDocument();
    expect(screen.getByText(/Supabase Platform/i)).toBeInTheDocument();
    expect(screen.getByText(/Mycelium Graph API \(solo lectura\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Sin datos simulados ocultos/i)).toBeInTheDocument();
  });

  it('renders module specification transparently when visiting /memory', () => {
    renderAt('/memory');

    expect(screen.getByRole('heading', { name: /^Memory$/i })).toBeInTheDocument();
    expect(screen.getByText(/Planificado · Etapa 7/i)).toBeInTheDocument();
    expect(screen.getByText(/src\/features\/memory\//i)).toBeInTheDocument();
  });
});
