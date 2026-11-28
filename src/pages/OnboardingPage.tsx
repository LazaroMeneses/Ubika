import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, KeyRound, LogOut } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { UbikaMark } from '@/components/brand/UbikaMark';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import {
  COMPANY_SIZE_OPTIONS,
  DEPARTMENT_OPTIONS,
  INFORMATION_PAIN_POINTS,
  KNOWLEDGE_SOURCE_OPTIONS,
  UBIKA_GOAL_OPTIONS,
} from '@/features/onboarding/constants';
import {
  createOrganizationOnboardingSchema,
  createOrganizationStep1Schema,
  createOrganizationStep2Schema,
  joinOrganizationSchema,
} from '@/features/onboarding/schemas';
import { organizationService, slugifyOrganizationName } from '@/services/organization.service';
import { cn } from '@/utils/cn';
import { toAppError } from '@/utils/errors';

type OnboardingMode = 'create' | 'join';
type WizardStep = 1 | 2 | 3;

export function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAddingOrg = searchParams.get('mode') === 'new';

  const { user, profile, refreshWorkspaceContext, signOut } = useAuth();

  const [mode, setMode] = useState<OnboardingMode>('create');
  const [step, setStep] = useState<WizardStep>(1);

  // Shared personal fields
  const [fullName, setFullName] = useState(
    profile?.fullName ||
      (typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : ''),
  );
  const [department, setDepartment] = useState(profile?.department || 'Operaciones');
  const [jobTitle, setJobTitle] = useState(profile?.jobTitle || '');

  // Create organization fields
  const [companyName, setCompanyName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [companySize, setCompanySize] = useState<'1-10' | '11-50' | '51-200' | '201-500' | '500+'>(
    '11-50',
  );
  const [industry, setIndustry] = useState('');
  const [painPoints, setPainPoints] = useState<string[]>([]);
  const [knowledgeSources, setKnowledgeSources] = useState<string[]>([
    'Documentos internos (PDF / DOCX / TXT)',
  ]);
  const [goals, setGoals] = useState<string[]>([]);
  const [additionalNotes, setAdditionalNotes] = useState('');

  // Join organization fields
  const [inviteCode, setInviteCode] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function toggleMultiSelect(list: string[], value: string, setter: (next: string[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function handleCompanyNameChange(value: string) {
    setCompanyName(value);
    if (!slugTouched) {
      setSlug(slugifyOrganizationName(value));
    }
  }

  function collectIssues(issues: Array<{ path: (string | number)[]; message: string }>) {
    const next: Record<string, string> = {};
    for (const issue of issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!next[key]) {
        next[key] = issue.message;
      }
    }
    setFieldErrors(next);
  }

  function handleNextStep() {
    setFieldErrors({});
    setSubmitError(null);

    if (step === 1) {
      const parsed = createOrganizationStep1Schema.safeParse({
        fullName,
        companyName,
        slug,
        companySize,
        industry,
        department,
        jobTitle,
      });
      if (!parsed.success) {
        collectIssues(parsed.error.issues);
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      const parsed = createOrganizationStep2Schema.safeParse({
        painPoints,
        knowledgeSources,
      });
      if (!parsed.success) {
        collectIssues(parsed.error.issues);
        return;
      }
      setStep(3);
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = createOrganizationOnboardingSchema.safeParse({
      fullName,
      companyName,
      slug,
      companySize,
      industry,
      department,
      jobTitle,
      painPoints,
      knowledgeSources,
      goals,
      additionalNotes,
    });

    if (!parsed.success) {
      collectIssues(parsed.error.issues);
      return;
    }

    setIsSubmitting(true);
    try {
      await organizationService.createOrganizationWithOnboarding(parsed.data);
      await refreshWorkspaceContext();
      navigate('/', { replace: true });
    } catch (error) {
      setSubmitError(toAppError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const parsed = joinOrganizationSchema.safeParse({
      inviteCode,
      fullName,
      department,
      jobTitle,
    });

    if (!parsed.success) {
      collectIssues(parsed.error.issues);
      return;
    }

    setIsSubmitting(true);
    try {
      await organizationService.joinOrganizationByInviteCode(parsed.data);
      await refreshWorkspaceContext();
      navigate('/', { replace: true });
    } catch (error) {
      setSubmitError(toAppError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/auth/login', { replace: true });
  }

  return (
    <div className="safe-pt safe-pb min-h-dvh bg-cloud text-navy">
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
          <UbikaMark variant="primary-horizontal" sizeClassName="h-6 sm:h-7" />
          <div className="flex items-center gap-1.5 sm:gap-3">
            {isAddingOrg && (
              <Button variant="ghost" size="sm" onClick={() => navigate('/')}>
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Volver al workspace</span>
                <span className="sm:hidden">Volver</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => void handleSignOut()}>
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="keyboard-safe-main mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8 lg:py-12">
        <div className="mb-6 space-y-2 sm:mb-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Onboarding empresarial</Badge>
            {user?.email && (
              <span className="truncate font-mono text-xs text-ink-muted">{user.email}</span>
            )}
          </div>
          <h1 className="font-sans text-xl font-bold tracking-tight text-navy sm:text-3xl">
            Configura tu memoria empresarial
          </h1>
          <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
            Crea un espacio aislado para tu organización o únete a una empresa existente mediante
            código de invitación.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setFieldErrors({});
              setSubmitError(null);
            }}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer',
              mode === 'create'
                ? 'border-navy bg-surface shadow-[var(--shadow-card)]'
                : 'border-border-subtle bg-surface/60 hover:bg-surface',
            )}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy text-cloud">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy">Crear organización</p>
              <p className="text-xs text-ink-secondary">Nuevo espacio multi-tenant</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('join');
              setFieldErrors({});
              setSubmitError(null);
            }}
            className={cn(
              'flex items-center gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer',
              mode === 'join'
                ? 'border-navy bg-surface shadow-[var(--shadow-card)]'
                : 'border-border-subtle bg-surface/60 hover:bg-surface',
            )}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-navy">
              <KeyRound className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy">Unirme con invitación</p>
              <p className="text-xs text-ink-secondary">Tengo un código de equipo</p>
            </div>
          </button>
        </div>

        {mode === 'create' ? (
          <Card>
            <CardContent className="p-4 sm:p-8">
              {/* Step Indicator */}
              <div className="mb-6 space-y-2 border-b border-border-subtle pb-4 sm:mb-7 sm:pb-5">
                <div className="flex items-center justify-between">
                  {[
                    { id: 1 as const, label: 'Perfil y empresa' },
                    { id: 2 as const, label: 'Retos y fuentes' },
                    { id: 3 as const, label: 'Objetivos' },
                  ].map((item) => {
                    const isActive = step === item.id;
                    const isCompleted = step > item.id;
                    return (
                      <div key={item.id} className="flex items-center gap-2">
                        <span
                          className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold sm:h-6 sm:w-6',
                            isCompleted
                              ? 'bg-mint text-white'
                              : isActive
                                ? 'bg-navy text-cloud'
                                : 'bg-surface-subtle text-ink-muted',
                          )}
                        >
                          {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                        </span>
                        <span
                          className={cn(
                            'text-xs font-medium',
                            isActive ? 'inline text-navy' : 'hidden sm:inline',
                            isCompleted ? 'text-navy' : !isActive ? 'text-ink-muted' : '',
                          )}
                        >
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-6" noValidate>
                {submitError && <Alert variant="danger">{submitError}</Alert>}

                {step === 1 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Input
                        label="Tu nombre completo"
                        name="fullName"
                        placeholder="Ej. Carlos Navarro"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        error={fieldErrors.fullName}
                      />
                    </div>

                    <Input
                      label="Nombre de la empresa"
                      name="companyName"
                      placeholder="Ej. Grupo Andino Operaciones"
                      value={companyName}
                      onChange={(e) => handleCompanyNameChange(e.target.value)}
                      error={fieldErrors.companyName}
                    />

                    <Input
                      label="Identificador único (slug)"
                      name="slug"
                      placeholder="grupo-andino"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(e.target.value.toLowerCase());
                      }}
                      helperText="Minúsculas, números y guiones."
                      error={fieldErrors.slug}
                    />

                    <Select
                      label="Tamaño de la organización"
                      name="companySize"
                      value={companySize}
                      onChange={(e) =>
                        setCompanySize(
                          e.target.value as '1-10' | '11-50' | '51-200' | '201-500' | '500+',
                        )
                      }
                      options={COMPANY_SIZE_OPTIONS}
                      error={fieldErrors.companySize}
                    />

                    <Input
                      label="Industria / sector (opcional)"
                      name="industry"
                      placeholder="Ej. Logística, FinTech, Servicios B2B"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      error={fieldErrors.industry}
                    />

                    <Select
                      label="Área o departamento"
                      name="department"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      options={DEPARTMENT_OPTIONS}
                      error={fieldErrors.department}
                    />

                    <Input
                      label="Tu rol en la empresa"
                      name="jobTitle"
                      placeholder="Ej. Director de Operaciones"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      error={fieldErrors.jobTitle}
                    />
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-6">
                    <div className="space-y-2.5">
                      <div>
                        <h2 className="text-sm font-semibold text-navy">
                          ¿Cuáles son los principales retos con la información hoy?
                        </h2>
                        <p className="text-xs text-ink-secondary">
                          Selecciona todos los que apliquen a tu operación.
                        </p>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {INFORMATION_PAIN_POINTS.map((item) => {
                          const selected = painPoints.includes(item);
                          return (
                            <button
                              key={item}
                              type="button"
                              onClick={() => toggleMultiSelect(painPoints, item, setPainPoints)}
                              className={cn(
                                'flex items-start gap-2.5 rounded-lg border p-3 text-left text-xs transition-colors cursor-pointer',
                                selected
                                  ? 'border-electric bg-electric/5 text-navy'
                                  : 'border-border-subtle bg-surface text-ink-secondary hover:border-border-strong',
                              )}
                            >
                              <span
                                className={cn(
                                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                                  selected
                                    ? 'border-electric bg-electric text-white'
                                    : 'border-border-strong bg-white',
                                )}
                              >
                                {selected && <Check className="h-3 w-3" />}
                              </span>
                              <span className="leading-snug">{item}</span>
                            </button>
                          );
                        })}
                      </div>
                      {fieldErrors.painPoints && (
                        <p className="text-xs text-danger">{fieldErrors.painPoints}</p>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <h2 className="text-sm font-semibold text-navy">
                          ¿Qué fuentes de conocimiento utiliza tu equipo?
                        </h2>
                        <p className="text-xs text-ink-secondary">
                          UBIKA conecta el conocimiento sin obligarte a reemplazar tus herramientas.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {KNOWLEDGE_SOURCE_OPTIONS.map((source) => {
                          const selected = knowledgeSources.includes(source);
                          return (
                            <button
                              key={source}
                              type="button"
                              onClick={() =>
                                toggleMultiSelect(knowledgeSources, source, setKnowledgeSources)
                              }
                              className={cn(
                                'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                selected
                                  ? 'border-navy bg-navy text-cloud'
                                  : 'border-border-subtle bg-surface text-ink-secondary hover:border-border-strong hover:text-navy',
                              )}
                            >
                              {source}
                            </button>
                          );
                        })}
                      </div>
                      {fieldErrors.knowledgeSources && (
                        <p className="text-xs text-danger">{fieldErrors.knowledgeSources}</p>
                      )}
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-5">
                    <div className="space-y-2.5">
                      <div>
                        <h2 className="text-sm font-semibold text-navy">
                          ¿Qué objetivos esperas lograr con UBIKA?
                        </h2>
                        <p className="text-xs text-ink-secondary">
                          Usaremos esto para priorizar la organización inicial de tu espacio.
                        </p>
                      </div>
                      <div className="space-y-2">
                        {UBIKA_GOAL_OPTIONS.map((goal) => {
                          const selected = goals.includes(goal);
                          return (
                            <button
                              key={goal}
                              type="button"
                              onClick={() => toggleMultiSelect(goals, goal, setGoals)}
                              className={cn(
                                'flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer',
                                selected
                                  ? 'border-mint bg-mint/10 text-navy font-medium'
                                  : 'border-border-subtle bg-surface text-ink-secondary hover:border-border-strong',
                              )}
                            >
                              <span
                                className={cn(
                                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                                  selected
                                    ? 'border-mint bg-mint text-white'
                                    : 'border-border-strong bg-white',
                                )}
                              >
                                {selected && <Check className="h-3 w-3" />}
                              </span>
                              <span>{goal}</span>
                            </button>
                          );
                        })}
                      </div>
                      {fieldErrors.goals && (
                        <p className="text-xs text-danger">{fieldErrors.goals}</p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="additionalNotes"
                        className="block text-xs font-semibold text-navy"
                      >
                        Contexto adicional (opcional)
                      </label>
                      <textarea
                        id="additionalNotes"
                        rows={3}
                        maxLength={600}
                        placeholder="Ej. Prioridad en documentar incorporación de nuevos colaboradores y acuerdos de comité semanal."
                        value={additionalNotes}
                        onChange={(e) => setAdditionalNotes(e.target.value)}
                        className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border-subtle pt-5">
                  {step > 1 ? (
                    <Button
                      variant="secondary"
                      onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                      disabled={isSubmitting}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Anterior
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-muted">Paso {step} de 3</span>
                  )}

                  {step < 3 ? (
                    <Button onClick={handleNextStep}>
                      Continuar
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button type="submit" isLoading={isSubmitting}>
                      Crear espacio empresarial
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-6 sm:p-8">
              <form onSubmit={handleJoinSubmit} className="space-y-4" noValidate>
                {submitError && <Alert variant="danger">{submitError}</Alert>}

                <Alert variant="info">
                  El código debe corresponder a una invitación activa emitida para{' '}
                  <strong>{user?.email}</strong> por un administrador de la organización.
                </Alert>

                <Input
                  label="Código de invitación"
                  name="inviteCode"
                  placeholder="Pega aquí el código recibido"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  error={fieldErrors.inviteCode}
                  disabled={isSubmitting}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Input
                      label="Tu nombre completo"
                      name="joinFullName"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      error={fieldErrors.fullName}
                      disabled={isSubmitting}
                    />
                  </div>
                  <Select
                    label="Área o departamento"
                    name="joinDepartment"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    options={DEPARTMENT_OPTIONS}
                    error={fieldErrors.department}
                    disabled={isSubmitting}
                  />
                  <Input
                    label="Tu rol en la empresa"
                    name="joinJobTitle"
                    placeholder="Ej. Analista de Operaciones"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    error={fieldErrors.jobTitle}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="pt-2">
                  <Button type="submit" className="w-full" isLoading={isSubmitting}>
                    Validar invitación y unirme
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
