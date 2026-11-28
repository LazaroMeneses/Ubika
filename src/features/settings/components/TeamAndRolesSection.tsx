import { useState, type FormEvent } from 'react';
import { Check, Copy, MailPlus, Shield, Trash2, UserMinus } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select, type SelectOption } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import {
  useCreateInvitationMutation,
  useOrganizationInvitations,
  useOrganizationMembers,
  useRemoveMemberMutation,
  useRevokeInvitationMutation,
  useUpdateMemberRoleMutation,
} from '@/features/settings/hooks';
import { inviteMemberSchema } from '@/features/settings/schemas';
import type { OrganizationRole } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  canManageMembers,
  formatShortDate,
} from '@/utils/format';

const INVITE_ROLE_OPTIONS: readonly SelectOption[] = [
  { value: 'member', label: 'Miembro — crea y consulta conocimiento' },
  { value: 'admin', label: 'Admin — administra organización y usuarios' },
  { value: 'viewer', label: 'Lector — solo lectura y asistente' },
];

export function TeamAndRolesSection() {
  const { user, activeOrganization, activeRole } = useAuth();
  const isManager = canManageMembers(activeRole);
  const isOwner = activeRole === 'owner';

  const membersQuery = useOrganizationMembers(activeOrganization?.id);
  const invitationsQuery = useOrganizationInvitations(activeOrganization?.id, isManager);

  const updateRoleMutation = useUpdateMemberRoleMutation();
  const removeMemberMutation = useRemoveMemberMutation();
  const createInvitationMutation = useCreateInvitationMutation();
  const revokeInvitationMutation = useRevokeInvitationMutation();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member' | 'viewer'>('member');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'danger';
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  if (!activeOrganization || !user) {
    return null;
  }

  async function handleRoleChange(membershipId: string, nextRole: OrganizationRole) {
    if (!activeOrganization || !user) return;
    setActionFeedback(null);
    try {
      await updateRoleMutation.mutateAsync({
        organizationId: activeOrganization.id,
        membershipId,
        newRole: nextRole,
        actorId: user.id,
      });
      setActionFeedback({ type: 'success', message: 'Rol actualizado correctamente.' });
    } catch (error) {
      setActionFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  async function handleRemoveMember(membershipId: string, memberName: string) {
    if (!activeOrganization || !user) return;
    const confirmed = window.confirm(
      `¿Confirmas remover a ${memberName} de ${activeOrganization.name}? Perderá acceso inmediato a toda la memoria de esta organización.`,
    );
    if (!confirmed) return;

    setActionFeedback(null);
    try {
      await removeMemberMutation.mutateAsync({
        organizationId: activeOrganization.id,
        membershipId,
        actorId: user.id,
      });
      setActionFeedback({ type: 'success', message: `${memberName} fue removido de la organización.` });
    } catch (error) {
      setActionFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeOrganization || !user) return;
    setInviteError(null);
    setActionFeedback(null);

    const parsed = inviteMemberSchema.safeParse({ email: inviteEmail, role: inviteRole });
    if (!parsed.success) {
      setInviteError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
      return;
    }

    try {
      const created = await createInvitationMutation.mutateAsync({
        organizationId: activeOrganization.id,
        actorId: user.id,
        input: parsed.data,
      });
      setInviteEmail('');
      setActionFeedback({
        type: 'success',
        message: `Invitación generada para ${created.email}. Comparte el código ${created.inviteCode} para que se una desde /onboarding.`,
      });
    } catch (error) {
      setInviteError(toAppError(error).message);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    if (!activeOrganization || !user) return;
    setActionFeedback(null);
    try {
      await revokeInvitationMutation.mutateAsync({
        organizationId: activeOrganization.id,
        invitationId,
        actorId: user.id,
      });
      setActionFeedback({ type: 'success', message: 'Invitación revocada.' });
    } catch (error) {
      setActionFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts
    }
  }

  const editableRolesForActor: SelectOption[] = isOwner
    ? [
        { value: 'owner', label: 'Owner' },
        { value: 'admin', label: 'Admin' },
        { value: 'member', label: 'Miembro' },
        { value: 'viewer', label: 'Lector' },
      ]
    : [
        { value: 'admin', label: 'Admin' },
        { value: 'member', label: 'Miembro' },
        { value: 'viewer', label: 'Lector' },
      ];

  return (
    <div className="space-y-6">
      {actionFeedback && <Alert variant={actionFeedback.type}>{actionFeedback.message}</Alert>}

      {/* Members List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Miembros de {activeOrganization.name}</CardTitle>
              <CardDescription>
                Usuarios con acceso autenticado a la memoria de esta organización.
              </CardDescription>
            </div>
            <Badge variant="neutral" className="font-mono">
              {membersQuery.data?.length ?? 0} miembros
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {membersQuery.isLoading ? (
            <div className="space-y-2 p-5">
              <div className="h-10 animate-pulse rounded bg-surface-subtle" />
              <div className="h-10 animate-pulse rounded bg-surface-subtle" />
            </div>
          ) : membersQuery.error ? (
            <div className="p-5">
              <Alert variant="danger">{toAppError(membersQuery.error).message}</Alert>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {(membersQuery.data ?? []).map((member) => {
                const isSelf = member.userId === user.id;
                const canModifyTarget =
                  isManager && !isSelf && (isOwner || member.role !== 'owner');

                return (
                  <div
                    key={member.membershipId}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-navy">{member.fullName}</span>
                        {isSelf && <Badge variant="info">Tú</Badge>}
                        <Badge variant={member.role === 'owner' ? 'verified' : 'neutral'}>
                          {ROLE_LABELS[member.role]}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-secondary">
                        <span className="font-mono text-[11px]">{member.email}</span>
                        {member.department ? ` · ${member.department}` : ''}
                        {member.jobTitle ? ` · ${member.jobTitle}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {canModifyTarget ? (
                        <>
                          <select
                            aria-label={`Cambiar rol de ${member.fullName}`}
                            value={member.role}
                            disabled={updateRoleMutation.isPending}
                            onChange={(e) =>
                              void handleRoleChange(
                                member.membershipId,
                                e.target.value as OrganizationRole,
                              )
                            }
                            className="h-9 flex-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs text-navy focus:border-electric focus:outline-none sm:h-8 sm:flex-none"
                          >
                            {editableRolesForActor.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Remover a ${member.fullName}`}
                            disabled={removeMemberMutation.isPending}
                            onClick={() =>
                              void handleRemoveMember(member.membershipId, member.fullName)
                            }
                          >
                            <UserMinus className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        </>
                      ) : (
                        <span className="font-mono text-[11px] text-ink-muted">
                          Desde {formatShortDate(member.joinedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Invitations (Owner/Admin only) */}
      {isManager && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <MailPlus className="h-4 w-4 text-navy" />
              <CardTitle>Invitar miembros</CardTitle>
            </div>
            <CardDescription>
              Genera un código de invitación único (válido por 7 días) vinculado al correo del
              colaborador. El invitado podrá usarlo al registrarse o desde{' '}
              <code>/onboarding?mode=new</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleInviteSubmit} className="grid gap-3 sm:grid-cols-12" noValidate>
              <div className="sm:col-span-5">
                <Input
                  label="Correo del invitado"
                  name="inviteEmail"
                  type="email"
                  placeholder="colaborador@empresa.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  disabled={createInvitationMutation.isPending}
                />
              </div>
              <div className="sm:col-span-4">
                <Select
                  label="Rol asignado"
                  name="inviteRole"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as 'admin' | 'member' | 'viewer')
                  }
                  options={INVITE_ROLE_OPTIONS}
                  disabled={createInvitationMutation.isPending}
                />
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button
                  type="submit"
                  className="w-full"
                  isLoading={createInvitationMutation.isPending}
                >
                  Generar código
                </Button>
              </div>
            </form>

            {inviteError && <Alert variant="danger">{inviteError}</Alert>}

            {/* Active / recent invitations */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Invitaciones registradas
              </h3>
              {invitationsQuery.isLoading ? (
                <div className="h-10 animate-pulse rounded bg-surface-subtle" />
              ) : (invitationsQuery.data?.length ?? 0) === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No hay invitaciones pendientes en esta organización.
                </p>
              ) : (
                <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
                  {(invitationsQuery.data ?? []).map((inv) => {
                    const isAccepted = Boolean(inv.acceptedAt);
                    const isExpired = !isAccepted && new Date(inv.expiresAt).getTime() < Date.now();
                    return (
                      <div
                        key={inv.id}
                        className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-navy">
                              {inv.email}
                            </span>
                            <Badge variant="neutral">{ROLE_LABELS[inv.role]}</Badge>
                            {isAccepted ? (
                              <Badge variant="verified">Aceptada</Badge>
                            ) : isExpired ? (
                              <Badge variant="danger">Expirada</Badge>
                            ) : (
                              <Badge variant="warning">Pendiente</Badge>
                            )}
                          </div>
                          {!isAccepted && (
                            <p className="break-all font-mono text-[11px] text-ink-muted">
                              Código: <span className="text-navy">{inv.inviteCode}</span> · Expira{' '}
                              {formatShortDate(inv.expiresAt)}
                            </p>
                          )}
                        </div>

                        {!isAccepted && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void copyCode(inv.inviteCode)}
                            >
                              {copiedCode === inv.inviteCode ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-mint-dark" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar
                                </>
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Revocar invitación de ${inv.email}`}
                              disabled={revokeInvitationMutation.isPending}
                              onClick={() => void handleRevokeInvitation(inv.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-danger" />
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* RBAC Matrix */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-navy" />
            <CardTitle>Roles y permisos (RBAC + RLS)</CardTitle>
          </div>
          <CardDescription>
            Estos permisos se validan tanto en la interfaz como en las políticas Row Level Security
            de Supabase.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(['owner', 'admin', 'member', 'viewer'] as const).map((role) => (
              <div
                key={role}
                className={`rounded-lg border p-3 ${
                  activeRole === role
                    ? 'border-electric bg-electric/5'
                    : 'border-border-subtle bg-cloud'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-navy">{ROLE_LABELS[role]}</span>
                  {activeRole === role && <Badge variant="info">Tu rol</Badge>}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                  {ROLE_DESCRIPTIONS[role]}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-border-subtle">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-cloud text-ink-muted">
                  <th className="px-3.5 py-2.5 font-semibold">Capacidad</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Owner</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Admin</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Miembro</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Lector</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {ROLE_PERMISSION_MATRIX.map((row) => (
                  <tr key={row.capability}>
                    <td className="px-3.5 py-2.5 text-navy">{row.capability}</td>
                    {([row.owner, row.admin, row.member, row.viewer] as const).map((allowed, idx) => (
                      <td key={idx} className="px-3 py-2.5 text-center font-mono">
                        {allowed ? (
                          <span className="text-mint-dark">✓</span>
                        ) : (
                          <span className="text-neutral-gray">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
