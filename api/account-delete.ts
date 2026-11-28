import type { SupabaseClient } from '@supabase/supabase-js';
import {
  applyCorsHeaders,
  createSupabaseAdminClient,
  createSupabaseAnonClient,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface AccountDeleteRequestBody {
  action?: 'preflight' | 'confirm';
  currentPassword?: string;
  confirmationText?: string;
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
      verificationMode: 'password',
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

  // 1. PREFLIGHT: inspect blocking & solo organizations before confirmation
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
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No fue posible validar tus organizaciones.';
      res.status(500).json({ error: msg });
    }
    return;
  }

  // 2. CONFIRM: verify current password + ELIMINAR text -> cleanup solo orgs & delete auth.users
  if (action === 'confirm') {
    const confirmationText = body?.confirmationText?.trim().toUpperCase();
    if (confirmationText !== 'ELIMINAR') {
      res.status(400).json({
        error: 'Escribe exactamente ELIMINAR para confirmar la eliminación permanente.',
      });
      return;
    }

    const currentPassword = body?.currentPassword ?? '';
    if (currentPassword.length === 0) {
      res.status(400).json({
        error: 'Ingresa tu contraseña actual para confirmar la eliminación de tu cuenta.',
      });
      return;
    }

    const anonClient = createSupabaseAnonClient();
    if (!anonClient) {
      res.status(500).json({ error: 'Configuración de Supabase incompleta en el servidor.' });
      return;
    }

    const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
      email,
      password: currentPassword,
    });

    if (signInErr || signInData.user?.id !== userId) {
      res.status(403).json({
        code: 'INVALID_PASSWORD',
        error: 'La contraseña actual es incorrecta. Verifícala e inténtalo nuevamente.',
      });
      return;
    }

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

    // Permanently delete the user from Supabase Auth (cascades profiles & memberships)
    const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteErr) {
      res.status(500).json({
        error: `No fue posible eliminar la cuenta en Supabase Auth: ${deleteErr.message}`,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      deletedEmail: email,
      deletedSoloOrgNames: prep.deleted_solo_org_names ?? [],
    });
    return;
  }

  res.status(400).json({ error: 'Acción inválida. Usa preflight o confirm.' });
}
