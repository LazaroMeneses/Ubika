import {
  applyCorsHeaders,
  createSupabaseAdminClient,
  readJsonBody,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface AuthRegisterBody {
  fullName?: string;
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Official Supabase Admin registration route (`email_confirm: true`) for instant
 * MVP account creation without sending SMTP confirmation emails.
 * Falls back cleanly with 503 if `SUPABASE_SERVICE_ROLE_KEY` is not configured.
 */
export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    res.status(503).json({
      code: 'ADMIN_REGISTER_NOT_CONFIGURED',
      error: 'Registro directo en servidor no configurado; usando registro estándar de Supabase.',
    });
    return;
  }

  const body = readJsonBody<AuthRegisterBody>(req);
  const fullName = body?.fullName?.trim() ?? '';
  const email = body?.email?.trim().toLowerCase() ?? '';
  const password = body?.password ?? '';

  if (fullName.length < 2 || fullName.length > 120) {
    res.status(400).json({ error: 'El nombre completo debe tener entre 2 y 120 caracteres.' });
    return;
  }

  if (!EMAIL_PATTERN.test(email)) {
    res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    return;
  }

  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    res.status(400).json({
      error: 'La contraseña debe tener al menos 8 caracteres e incluir letras y números.',
    });
    return;
  }

  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
    },
  });

  if (error || !data.user) {
    const raw = (error?.message ?? '').toLowerCase();
    if (raw.includes('already') || raw.includes('registered') || raw.includes('exists')) {
      res.status(409).json({
        code: 'USER_ALREADY_EXISTS',
        error: 'Ya existe una cuenta registrada con este correo electrónico. Inicia sesión.',
      });
      return;
    }

    res.status(400).json({
      error: error?.message || 'No fue posible crear la cuenta.',
    });
    return;
  }

  res.status(201).json({
    ok: true,
    userId: data.user.id,
    email: data.user.email,
  });
}
