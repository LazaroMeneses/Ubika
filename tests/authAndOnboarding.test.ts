import { describe, expect, it } from 'vitest';
import type { ApiRequest, ApiResponse } from '../api/_lib/http';
import authRegisterHandler from '../api/auth-register';
import { loginSchema, registerSchema } from '@/features/authentication/schemas';
import {
  createOrganizationOnboardingSchema,
  joinOrganizationSchema,
} from '@/features/onboarding/schemas';
import { mapSupabaseAuthError } from '@/services/auth.service';
import {
  normalizeInviteCodeClient,
  slugifyOrganizationName,
} from '@/services/organization.service';

describe('Stage 5 — Auth & Onboarding Validation', () => {
  it('validates strong passwords and matching confirmation on registration', () => {
    const weak = registerSchema.safeParse({
      fullName: 'Ana Torres',
      email: 'ana@empresa.com',
      password: 'short',
      confirmPassword: 'short',
    });
    expect(weak.success).toBe(false);

    const mismatch = registerSchema.safeParse({
      fullName: 'Ana Torres',
      email: 'ana@empresa.com',
      password: 'Password123',
      confirmPassword: 'Password456',
    });
    expect(mismatch.success).toBe(false);

    const valid = registerSchema.safeParse({
      fullName: 'Ana Torres',
      email: 'ana@empresa.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    expect(valid.success).toBe(true);
  });

  it('rejects malformed email in loginSchema', () => {
    const res = loginSchema.safeParse({ email: 'not-an-email', password: 'abc' });
    expect(res.success).toBe(false);
  });

  it('generates clean lowercase slugs with diacritics removed', () => {
    expect(slugifyOrganizationName('Grupo Andino & Logística S.A.')).toBe(
      'grupo-andino-logistica-s-a',
    );
    expect(slugifyOrganizationName('  UBIKA   Core 2026  ')).toBe('ubika-core-2026');
  });

  it('validates complete 3-step onboarding payload and join invitation payload', () => {
    const orgPayload = createOrganizationOnboardingSchema.safeParse({
      fullName: 'Carlos Navarro',
      companyName: 'Norte Operaciones',
      slug: 'norte-operaciones',
      companySize: '11-50',
      industry: 'Logística',
      department: 'Operaciones',
      jobTitle: 'COO',
      painPoints: ['Onboarding lento para nuevos integrantes del equipo'],
      knowledgeSources: ['Documentos internos (PDF / DOCX / TXT)'],
      goals: ['Centralizar y consultar procedimientos operativos'],
    });
    expect(orgPayload.success).toBe(true);

    const joinPayload = joinOrganizationSchema.safeParse({
      inviteCode: 'abcd1234efgh5678',
    });
    expect(joinPayload.success).toBe(true);
    expect(joinOrganizationSchema.safeParse({ inviteCode: 'corto' }).success).toBe(false);

    // Normalizes uppercase Android keyboard paste, hyphens, and surrounding label text
    expect(
      normalizeInviteCodeClient('  Código: A1B2C3D4-E5F6-7890-ABCD-EF1234567890 · Expira '),
    ).toBe('a1b2c3d4e5f67890abcdef1234567890');
  });

  it('maps Supabase auth errors into friendly localized AppError codes', () => {
    const invalidCreds = mapSupabaseAuthError({ message: 'Invalid login credentials', status: 400 });
    expect(invalidCreds.code).toBe('UNAUTHORIZED');
    expect(invalidCreds.message).toMatch(/incorrectos/i);

    const duplicate = mapSupabaseAuthError({ message: 'User already registered', status: 422 });
    expect(duplicate.code).toBe('VALIDATION_ERROR');

    const emailRate = mapSupabaseAuthError({ message: 'email rate limit exceeded', status: 429 });
    expect(emailRate.status).toBe(429);
    expect(emailRate.message).toMatch(/Custom SMTP/i);

    const cooldown = mapSupabaseAuthError({
      message: 'For security purposes, you can only request this after 42 seconds.',
      status: 429,
    });
    expect(cooldown.message).toContain('42 segundos');
  });

  it('guards /api/auth-register cleanly when server service key is absent or method is invalid', async () => {
    const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevSecret = process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    let status = 200;
    let body: unknown;
    const res: ApiResponse = {
      status(code) {
        status = code;
        return res;
      },
      setHeader() {
        // noop
      },
      json(payload) {
        body = payload;
      },
      end() {
        // noop
      },
    };

    await authRegisterHandler({ method: 'GET', headers: {} } as ApiRequest, res);
    expect(status).toBe(405);

    await authRegisterHandler({ method: 'POST', headers: {}, body: {} } as ApiRequest, res);
    expect(status).toBe(503);
    expect((body as { code?: string }).code).toBe('ADMIN_REGISTER_NOT_CONFIGURED');

    if (prevService !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    if (prevSecret !== undefined) process.env.SUPABASE_SECRET_KEY = prevSecret;
  });
});
