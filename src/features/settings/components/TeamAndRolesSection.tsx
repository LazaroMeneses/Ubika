import { useState, type FormEvent } from 'react';
import { Check, Copy, MailPlus, Pencil, Shield, Trash2, UserMinus } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select, type SelectOption } from '@/components/ui/Select';
import { SideDrawer } from '@/components/ui/SideDrawer';
import { useAuth } from '@/features/authentication/auth-context';
import { DEPARTMENT_OPTIONS } from '@/features/onboarding/constants';
import {
  useCreateInvitationMutation,
  useOrganizationInvitations,
  useOrganizationMembers,
  useRemoveMemberMutation,
  useRevokeInvitationMutation,
  useUpdateEmployeeProfileMutation,
  useUpdateMemberRoleMutation,
} from '@/features/settings/hooks';
import { inviteMemberSchema, profileSettingsSchema } from '@/features/settings/schemas';
import type { OrganizationMemberDetail } from '@/services/user.service';
import type { OrganizationRole } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  canEditEmployeeProfiles,
  formatShortDate,
} from '@/utils/format';

const INVITE_ROLE_OPTIONS: readonly SelectOption[] = [
  { value: 'member', label: 'Miembro — crea y consulta conocimiento' },
  { value: 'admin', label: 'Admin — administra datos y fuentes' },
  { value: 'viewer', label: 'Lector — solo lectura y asistente' },
];

const OWNER_ROLE_OPTIONS: SelectOption[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
  { value: 'member', label: 'Miembro' },
  { value: 'viewer', label: 'Lector' },
];

export function TeamAndRolesSection() {
  const { user, activeOrganization, activeRole, refreshWorkspaceContext } = useAuth();
  const isOwner = canEditEmployeeProfiles(activeRole);

  const membersQuery = useOrganizationMembers(activeOrganization?.id);
  const invitationsQuery = useOrganizationInvitations(activeOrganization?.id, isOwner);

  const updateRoleMutation = useUpdateMemberRoleMutation();
  const updateEmployeeProfileMutation = useUpdateEmployeeProfileMutation();
  const removeMemberMutation = useRemoveMemberMutation();
  const createInvitationMutation = useCreateInvitationMutation();
  const revokeInvitationMutation = useRevokeInvitationMutation();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member' | 'viewer'>('member');
  const [inviteDepartment, setInviteDepartment] = useState('Operaciones');
  const [inviteJobTitle, setInviteJobTitle] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'danger';
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Owner-only Employee Profile SideDrawer state
  const [editingMember, setEditingMember] = useState<OrganizationMemberDetail | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editDepartment, setEditDepartment] = useState('Operaciones');
  const [editRole, setEditRole] = useState<OrganizationRole>('member');
  const [editError, setEditError] = useState<string | null>(null);

  if (!activeOrganization || !user) {
    return null;
  }

  function openEditMemberDrawer(member: OrganizationMemberDetail) {
    if (!isOwner) return;
    setEditingMember(member);
    setEditFullName(member.fullName === 'Miembro' ? '' : member.fullName);
    setEditJobTitle(member.jobTitle ?? '');
    setEditDepartment(member.department ?? 'Operaciones');
    setEditRole(member.role);
    setEditError(null);
  }

  async function handleSaveEmployeeProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeOrganization || !user || !isOwner || !editingMember) return;
    setEditError(null);
    setActionFeedback(null);

    const parsed = profileSettingsSchema.safeParse({
      fullName: editFullName,
      jobTitle: editJobTitle,
      department: editDepartment,
    });

    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? 'Verifica los datos del colaborador.');
      return;
    }

    try {
      await updateEmployeeProfileMutation.mutateAsync({
        organizationId: activeOrganization.id,
        membershipId: editingMember.membershipId,
        fullName: parsed.data.fullName,
        jobTitle: parsed.data.jobTitle,
        department: parsed.data.department,
        role: editRole,
      });

      if (editingMember.userId === user.id) {
        await refreshWorkspaceContext();
      }

      const updatedName = parsed.data.fullName;
      setEditingMember(null);
      setActionFeedback({
        type: 'success',
        message: `Perfil laboral de ${updatedName} actualizado correctamente.`,
      });
    } catch (error) {
      setEditError(toAppError(error).message);
    }
  }

  async function handleRoleChange(membershipId: string, nextRole: OrganizationRole) {
    if (!activeOrganization || !user || !isOwner) return;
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
    if (!activeOrganization || !user || !isOwner) return;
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
    if (!activeOrganization || !user || !isOwner) return;
    setInviteError(null);
    setActionFeedback(null);

    const parsed = inviteMemberSchema.safeParse({
      email: inviteEmail,
      role: inviteRole,
      department: inviteDepartment,
      jobTitle: inviteJobTitle,
    });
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
      setInviteJobTitle('');
      setActionFeedback({
        type: 'success',
        message: `Invitación generada para ${created.email} (${parsed.data.department} · ${parsed.data.jobTitle}). Comparte el código ${created.inviteCode} para que ingrese directo.`,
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

  const totalOwnersCount = (membersQuery.data ?? []).filter((m) => m.role === 'owner').length;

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
                {isOwner
                  ? 'Como Owner, eres el único autorizado para asignar o corregir el perfil laboral, departamento y rol de cada colaborador.'
                  : 'Directorio oficial de usuarios con acceso autenticado. Solo el Owner puede editar perfiles, departamentos o roles.'}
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
                const canChangeRoleOrRemove = isOwner && !isSelf;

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

                    <div className="flex flex-wrap items-center gap-2">
                      {isOwner && (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Editar perfil de ${member.fullName}`}
                          onClick={() => openEditMemberDrawer(member)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar perfil
                        </Button>
                      )}

                      {canChangeRoleOrRemove ? (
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
                            {OWNER_ROLE_OPTIONS.map((opt) => (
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

      {/* Owner-Only Employee Profile Edit SideDrawer */}
      {isOwner && (
        <SideDrawer
          open={Boolean(editingMember)}
          onClose={() => setEditingMember(null)}
          onSubmit={handleSaveEmployeeProfile}
          title="Editar perfil del colaborador"
          description="Define el nombre oficial, cargo, departamento y nivel de acceso dentro de la organización."
          badge={<Badge variant="verified">Exclusivo Owner</Badge>}
          closeLabel="Cerrar edición de perfil de colaborador"
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                size="sm"
                className="h-10 w-full sm:h-9 sm:w-auto"
                onClick={() => setEditingMember(null)}
                disabled={updateEmployeeProfileMutation.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-10 w-full sm:h-9 sm:w-auto"
                isLoading={updateEmployeeProfileMutation.isPending}
              >
                Guardar perfil
              </Button>
            </div>
          }
        >
          {editingMember && (
            <div className="space-y-4">
              {editError && <Alert variant="danger">{editError}</Alert>}

              <Input
                label="Correo corporativo"
                name="memberEmail"
                value={editingMember.email}
                disabled
                helperText="Correo autenticado del colaborador."
              />

              <Input
                label="Nombre completo"
                name="memberFullName"
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                placeholder="Ej. Sofía Ruiz"
                disabled={updateEmployeeProfileMutation.isPending}
              />

              <Input
                label="Cargo / puesto oficial"
                name="memberJobTitle"
                value={editJobTitle}
                onChange={(e) => setEditJobTitle(e.target.value)}
                placeholder="Ej. Especialista de RRHH"
                disabled={updateEmployeeProfileMutation.isPending}
              />

              <Select
                label="Departamento asignado"
                name="memberDepartment"
                value={editDepartment}
                onChange={(e) => setEditDepartment(e.target.value)}
                options={DEPARTMENT_OPTIONS}
                disabled={updateEmployeeProfileMutation.isPending}
              />

              <Select
                label="Rol de permisos en UBIKA"
                name="memberRole"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as OrganizationRole)}
                options={OWNER_ROLE_OPTIONS}
                disabled={
                  updateEmployeeProfileMutation.isPending ||
                  (editingMember.role === 'owner' && totalOwnersCount <= 1)
                }
                helperText={
                  editingMember.role === 'owner' && totalOwnersCount <= 1
                    ? 'Eres el único Owner actual; promueve otro Owner antes de cambiar este rol.'
                    : undefined
                }
              />
            </div>
          )}
        </SideDrawer>
      )}

      {/* Invitations (Strictly Owner only) */}
      {isOwner && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <MailPlus className="h-4 w-4 text-navy" />
              <CardTitle>Invitar miembros</CardTitle>
            </div>
            <CardDescription>
              Define el correo, rol, departamento y cargo del nuevo integrante. Al ingresar el
              código en <code>/onboarding</code>, entrará automáticamente con estos datos sin poder
              modificarlos.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleInviteSubmit} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Correo del invitado"
                  name="inviteEmail"
                  type="email"
                  placeholder="colaborador@empresa.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  disabled={createInvitationMutation.isPending}
                />
                <Select
                  label="Rol de permisos en UBIKA"
                  name="inviteRole"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as 'admin' | 'member' | 'viewer')
                  }
                  options={INVITE_ROLE_OPTIONS}
                  disabled={createInvitationMutation.isPending}
                />
                <Select
                  label="Departamento asignado"
                  name="inviteDepartment"
                  value={inviteDepartment}
                  onChange={(e) => setInviteDepartment(e.target.value)}
                  options={DEPARTMENT_OPTIONS}
                  disabled={createInvitationMutation.isPending}
                />
                <Input
                  label="Cargo / función en la empresa"
                  name="inviteJobTitle"
                  placeholder="Ej. Analista de Operaciones, Desarrollador..."
                  value={inviteJobTitle}
                  onChange={(e) => setInviteJobTitle(e.target.value)}
                  disabled={createInvitationMutation.isPending}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  className="w-full sm:w-auto"
                  isLoading={createInvitationMutation.isPending}
                >
                  Generar código de invitación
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
                    const createdMs = new Date(inv.createdAt).getTime();
                    const expiresMs = new Date(inv.expiresAt).getTime();
                    const nowMs = Date.now();
                    // Guard against shifted local PC clocks (e.g. system date set months ahead of server UTC)
                    const clockLooksAligned = Math.abs(nowMs - createdMs) < 45 * 86_400_000;
                    const isExpired = !isAccepted && clockLooksAligned && expiresMs < nowMs;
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
                            {inv.department && <Badge variant="info">{inv.department}</Badge>}
                            {isAccepted ? (
                              <Badge variant="verified">Aceptada</Badge>
                            ) : isExpired ? (
                              <Badge variant="danger">Expirada</Badge>
                            ) : (
                              <Badge variant="warning">Pendiente</Badge>
                            )}
                          </div>
                          {inv.jobTitle && (
                            <p className="text-xs text-ink-secondary">Cargo: {inv.jobTitle}</p>
                          )}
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
            de Supabase y endpoints de servidor.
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
                      <td key={idx} className="px-3.5 py-2.5 text-center font-mono">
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
