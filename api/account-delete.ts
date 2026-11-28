import type { SupabaseClient } from '@supabase/supabase-js';
import {
  checkRecentOtpVerification,
  generateSixDigitCode,
  getEmailDeliveryMode,
  hashVerificationCode,
  maskEmail,
  sendDeletionCompletedEmailResend,
  sendDeletionVerificationEmailResend,
  timingSafeMatch,
} from './_lib/email.js';
import {
  applyCorsHeaders,
  createSupabaseAdminClient,
  createSupabaseAnonClient,
  readJsonBody,
  resolveRequestOrigin,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface AccountDeleteRequestBody {
  action?: 'preflight' | 'request' | 'confirm';
  confirmationText?: string;
  verificationCode?: string;
}

interface OrgSummary {
  id: string;
  name: string;
}

interface PrepareDeletionRpcResult {
  allowed: boolean;
  blocking_organizations?: OrgSummary[];
  deleted_solo_org_names?: string[];
  storage_paths_to_remove?: string[];
}

interface DeletionRequestRow {
  id: string;
  user_id: string;
  email: string;
  delivery_method: 'resend' | 'supabase_otp';
  code_hash: string | null;
  attempts: number;
  expires_at: string;
  created_at: string;
}

async function inspectUserOrganizations(
  adminClient: SupabaseClient,
  userId: string,
): Promise<{ blockingOrganizations: OrgSummary[]; soloOrganizations: OrgSummary[] }> {
  const { data: memberships, error: memErr } = await adminClient
    .from('organization_members')
    .select('organization_id, role')
    .eq('user_id', userId);

  if (memErr || !memberships || memberships.length === 0) {
    return { blockingOrganizations: [], soloOrganizations: [] };
  }

  const orgIds = memberships.map((m) => m.organization_id as string);

  const [orgsRes, allMembersRes] = await Promise.all([
    adminClient.from('organizations').select('id, name').in('id', orgIds),
    adminClient
      .from('organization_members')
      .select('organization_id, user_id, role')
      .in('organization_id', orgIds),
  ]);

  const orgNameMap = new Map<string, string>(
    (orgsRes.data ?? []).map((o) => [o.id as string, o.name as string]),
  );

  const blockingOrganizations: OrgSummary[] = [];
  const soloOrganizations: OrgSummary[] = [];

  for (const membership of memberships) {
    const orgId = membership.organization_id as string;
    const orgMembers = (allMembersRes.data ?? []).filter((m) => m.organization_id === orgId);
    const name = orgNameMap.get(orgId) ?? 'Organización';

    if (orgMembers.length <= 1) {
      soloOrganizations.push({ id: orgId, name });
      continue;
    }

    if (membership.role === 'owner') {
      const otherOwners = orgMembers.filter(
        (m) => m.role === 'owner' && (m.user_id as string) !== userId,
      );
      if (otherOwners.length === 0) {
        blockingOrganizations.push({ id: orgId, name });
      }
    }
  }

  return { blockingOrganizations, soloOrganizations };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method === 'GET') {
    const adminClient = createSupabaseAdminClient();
    res.status(200).json({
      configured: Boolean(adminClient),
      emailDelivery: getEmailDeliveryMode(),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authCheck = await verifySupabaseCaller(req);
  if (!authCheck.caller) {
    res.status(authCheck.status ?? 401).json({ error: authCheck.error ?? 'Unauthorized' });
    return;
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    res.status(503).json({
      code: 'ACCOUNT_DELETE_NOT_CONFIGURED',
      error:
        'Falta configurar SUPABASE_SERVICE_ROLE_KEY (o SUPABASE_SECRET_KEY) en las variables privadas de servidor de Vercel para eliminar cuentas.',
    });
    return;
  }

  const body = readJsonBody<AccountDeleteRequestBody>(req);
  const action = body?.action;
  const userId = authCheck.caller.userId;
  const email = authCheck.caller.email?.trim().toLowerCase();

  if (!email) {
    res.status(400).json({ error: 'Tu cuenta no tiene un correo electrónico válido asociado.' });
    return;
  }

  const emailDelivery = getEmailDeliveryMode();

  // 1. PREFLIGHT: inspect blocking & solo organizations before requesting email
  if (action === 'preflight') {
    try {
      const { blockingOrganizations, soloOrganizations } = await inspectUserOrganizations(
        adminClient,
        userId,
      );
      res.status(200).json({
        canDelete: blockingOrganizations.length === 0,
        blockingOrganizations,
        soloOrganizations,
        emailDelivery,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No fue posible validar tus organizaciones.';
      res.status(500).json({ error: msg });
    }
    return;
  }

  // 2. REQUEST: create 15-minute challenge and send a REAL verification email
  if (action === 'request') {
    const { blockingOrganizations } = await inspectUserOrganizations(adminClient, userId);
    if (blockingOrganizations.length > 0) {
      const names = blockingOrganizations.map((o) => o.name).join(', ');
      res.status(409).json({
        code: 'TRANSFER_OWNERSHIP_REQUIRED',
        error: `Eres el único propietario de ${names} y hay otros miembros activos. Asigna otro propietario (Owner) en Configuración → Usuarios y roles antes de eliminar tu cuenta.`,
        blockingOrganizations,
      });
      return;
    }

    const { data: profileRow } = await adminClient
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle();

    const fullName = (profileRow?.full_name as string | undefined)?.trim() || email;
    const origin = resolveRequestOrigin(req);
    const verifyUrl = `${origin}/settings?tab=account&deleteVerify=1`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // Clear previous pending challenges for this user
    await adminClient.from('account_deletion_requests').delete().eq('user_id', userId);

    if (emailDelivery === 'resend') {
      const code = generateSixDigitCode();
      const codeHash = hashVerificationCode(userId, code);

      const { data: inserted, error: insertErr } = await adminClient
        .from('account_deletion_requests')
        .insert({
          user_id: userId,
          email,
          delivery_method: 'resend',
          code_hash: codeHash,
          expires_at: expiresAt,
        })
        .select('id, created_at, expires_at')
        .single();

      if (insertErr || !inserted) {
        res.status(500).json({
          error:
            insertErr?.message?.includes('account_deletion_requests')
              ? 'Ejecuta la migración SQL 0008 (account_deletion_requests) en Supabase antes de solicitar la eliminación.'
              : 'No fue posible registrar la solicitud de verificación.',
        });
        return;
      }

      try {
        await sendDeletionVerificationEmailResend({
          to: email,
          fullName,
          code,
          verifyUrl,
          expiresMinutes: 15,
        });
      } catch (err) {
        await adminClient.from('account_deletion_requests').delete().eq('id', inserted.id);
        const msg = err instanceof Error ? err.message : 'Error enviando correo de verificación.';
        res.status(502).json({ error: msg });
        return;
      }

      res.status(200).json({
        ok: true,
        deliveryMethod: 'resend',
        maskedEmail: maskEmail(email),
        requestedAt: inserted.created_at,
        expiresAt: inserted.expires_at,
      });
      return;
    }

    // Built-in real email delivery via Supabase Auth OTP / Magic Link
    const anonClient = createSupabaseAnonClient();
    if (!anonClient) {
      res.status(500).json({ error: 'Configuración de Supabase incompleta en el servidor.' });
      return;
    }

    const { data: inserted, error: insertErr } = await adminClient
      .from('account_deletion_requests')
      .insert({
        user_id: userId,
        email,
        delivery_method: 'supabase_otp',
        code_hash: null,
        expires_at: expiresAt,
      })
      .select('id, created_at, expires_at')
      .single();

    if (insertErr || !inserted) {
      res.status(500).json({
        error:
          insertErr?.message?.includes('account_deletion_requests')
            ? 'Ejecuta la migración SQL 0008 (account_deletion_requests) en Supabase antes de solicitar la eliminación.'
            : 'No fue posible registrar la solicitud de verificación.',
      });
      return;
    }

    const { error: otpError } = await anonClient.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: verifyUrl,
      },
    });

    if (otpError) {
      await adminClient.from('account_deletion_requests').delete().eq('id', inserted.id);
      const isRateLimit = otpError.message.toLowerCase().includes('rate') || otpError.status === 429;
      res.status(isRateLimit ? 429 : 502).json({
        error: isRateLimit
          ? 'Has solicitado demasiados correos de verificación. Espera unos minutos antes de intentar de nuevo.'
          : `No se pudo enviar el correo de verificación: ${otpError.message}`,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      deliveryMethod: 'supabase_otp',
      maskedEmail: maskEmail(email),
      requestedAt: inserted.created_at,
      expiresAt: inserted.expires_at,
    });
    return;
  }

  // 3. CONFIRM: verify email challenge + delete solo orgs/storage + permanently delete auth.users
  if (action === 'confirm') {
    const confirmationText = body?.confirmationText?.trim().toUpperCase();
    if (confirmationText !== 'ELIMINAR') {
      res.status(400).json({
        error: 'Escribe exactamente ELIMINAR para confirmar la eliminación permanente.',
      });
      return;
    }

    const { data: reqRow, error: reqErr } = await adminClient
      .from('account_deletion_requests')
      .select('*')
      .eq('user_id', userId)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (reqErr || !reqRow) {
      res.status(400).json({
        error:
          'No hay una verificación por correo vigente (expira a los 15 minutos). Solicita un nuevo correo de verificación.',
      });
      return;
    }

    const deletionReq = reqRow as DeletionRequestRow;

    if (deletionReq.attempts >= 5) {
      await adminClient.from('account_deletion_requests').delete().eq('id', deletionReq.id);
      res.status(429).json({
        error: 'Superaste el máximo de intentos de verificación. Solicita un nuevo correo.',
      });
      return;
    }

    const cleanCode = (body?.verificationCode ?? '').replace(/\s+/g, '');
    let emailVerified = false;

    if (deletionReq.delivery_method === 'resend') {
      if (cleanCode.length === 6 && deletionReq.code_hash) {
        const candidateHash = hashVerificationCode(userId, cleanCode);
        emailVerified = timingSafeMatch(deletionReq.code_hash, candidateHash);
      }
    } else {
      // Supabase OTP mode: verified via freshly clicked email link (JWT `amr` otp >= requestedAt)
      // OR by entering the 6-digit OTP token from the verification email
      if (checkRecentOtpVerification(authCheck.caller.userJwt, deletionReq.created_at)) {
        emailVerified = true;
      } else if (cleanCode.length >= 6) {
        const anonClient = createSupabaseAnonClient();
        if (anonClient) {
          const { data: verifyData, error: verifyErr } = await anonClient.auth.verifyOtp({
            email,
            token: cleanCode,
            type: 'email',
          });
          if (!verifyErr && verifyData.user?.id === userId) {
            emailVerified = true;
          }
        }
      }
    }

    if (!emailVerified) {
      await adminClient
        .from('account_deletion_requests')
        .update({ attempts: deletionReq.attempts + 1 })
        .eq('id', deletionReq.id);

      res.status(403).json({
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error:
          deletionReq.delivery_method === 'resend'
            ? 'Código de verificación incorrecto. Revisa el código de 6 dígitos enviado a tu correo.'
            : 'Verificación de correo pendiente o código inválido. Abre el enlace que enviamos a tu buzón o ingresa el código recibido en tu correo.',
      });
      return;
    }

    // Fetch user's name before permanent deletion for final confirmation email
    const { data: profileBefore } = await adminClient
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle();
    const fullName = (profileBefore?.full_name as string | undefined)?.trim() || email;

    // Atomically validate sole-owner constraints and clean up solo organizations
    const { data: prepData, error: prepErr } = await adminClient.rpc('prepare_account_deletion', {
      p_user_id: userId,
    });

    if (prepErr || !prepData) {
      res.status(500).json({
        error:
          prepErr?.message ||
          'No fue posible preparar la eliminación de la cuenta. Verifica que la migración SQL 0008 esté aplicada en Supabase.',
      });
      return;
    }

    const prep = prepData as PrepareDeletionRpcResult;
    if (!prep.allowed) {
      const names = (prep.blocking_organizations ?? []).map((o) => o.name).join(', ');
      res.status(409).json({
        code: 'TRANSFER_OWNERSHIP_REQUIRED',
        error: `Eres el único propietario de ${names}. Asigna otro propietario antes de eliminar tu cuenta.`,
        blockingOrganizations: prep.blocking_organizations ?? [],
      });
      return;
    }

    // Purge private Storage files belonging to deleted solo organizations (best-effort in batches)
    const storagePaths = Array.isArray(prep.storage_paths_to_remove)
      ? prep.storage_paths_to_remove.filter((p): p is string => typeof p === 'string' && p.length > 0)
      : [];

    for (let i = 0; i < storagePaths.length; i += 100) {
      await adminClient.storage
        .from('organization-documents')
        .remove(storagePaths.slice(i, i + 100));
    }

    // Permanently delete the user from Supabase Auth (cascades profiles, memberships, deletion requests)
    const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteErr) {
      res.status(500).json({
        error: `No fue posible eliminar la cuenta en Supabase Auth: ${deleteErr.message}`,
      });
      return;
    }

    // Send final confirmation email if Resend is active
    const confirmationEmailSent = await sendDeletionCompletedEmailResend({
      to: email,
      fullName,
      deletedAtIso: new Date().toISOString(),
    });

    res.status(200).json({
      ok: true,
      deletedEmail: email,
      deletedSoloOrgNames: prep.deleted_solo_org_names ?? [],
      confirmationEmailSent,
    });
    return;
  }

  res.status(400).json({ error: 'Acción inválida. Usa preflight, request o confirm.' });
}
