import { decisionService } from './decision.service';
import { documentService } from './document.service';
import { processService } from './process.service';
import { projectService } from './project.service';

export interface SeedEnterpriseInput {
  organizationId: string;
  userId: string;
  onStep?: (label: string) => void;
}

export interface SeedEnterpriseResult {
  documentsCreated: number;
  projectsCreated: number;
  decisionsCreated: number;
  processesCreated: number;
}

const SEED_DOCUMENTS = [
  {
    fileName: 'arquitectura-seguridad-multitenant-2026.md',
    title: 'Estándar de Arquitectura Cloud Multi-Tenant y Seguridad RLS',
    category: 'Tecnología',
    tags: ['arquitectura', 'rls', 'supabase', 'seguridad'],
    content: `# Estándar de Arquitectura Cloud Multi-Tenant y Seguridad RLS

## 1. Principio rector de aislamiento
Toda tabla operativa de la plataforma debe incluir \`organization_id\` obligatorio y políticas Row-Level Security (RLS) activas en PostgreSQL verificadas mediante \`auth.uid()\`. Ningún cliente frontend puede utilizar llaves privilegiadas.

## 2. Recuperación semántica e indexación
Los documentos corporativos se fragmentan en bloques de 600 a 900 caracteres con solapamiento contextual y se indexan con vectores normalizados L2 de 1536 dimensiones (\`pgvector\`) combinados con búsqueda léxica en español.

## 3. Criterios de auditoría y cambios destructivos
Cualquier eliminación de proyectos, decisiones o procesos requiere rol \`owner\` o \`admin\`, registro en \`activity_logs\` y confirmación explícita humana antes de ejecutarse.`,
  },
  {
    fileName: 'politica-comercial-b2b-sla-2026.md',
    title: 'Política Comercial B2B, Precios Enterprise y Acuerdos SLA',
    category: 'Finanzas y Legal',
    tags: ['comercial', 'b2b', 'sla', 'contratos'],
    content: `# Política Comercial B2B y Acuerdos de Nivel de Servicio (SLA)

## 1. Enfoque comercial vigente
Se priorizan cuentas corporativas de 25 a 500 colaboradores bajo modalidad de suscripción anual prepagada en USD. Los descuentos superiores al 15% requieren aprobación escrita de Dirección General.

## 2. Compromisos de disponibilidad y soporte
- **Disponibilidad mensual garantizada:** 99.9% en servicios críticos.
- **Tiempo de respuesta ante incidentes Severidad 1:** máximo 15 minutos desde la alerta.
- **Onboarding ejecutivo garantizado:** puesta en marcha completa en menos de 5 días hábiles.

## 3. Pasarela de cobro recurrente
Todos los nuevos contratos corporativos se procesan mediante cobro automatizado con facturación electrónica vinculada, eliminando conciliaciones manuales por hojas de cálculo.`,
  },
  {
    fileName: 'manual-respuesta-incidentes-operativos.md',
    title: 'Manual Operativo de Respuesta a Incidentes y Continuidad',
    category: 'Operaciones',
    tags: ['incidentes', 'sop', 'continuidad', 'postmortem'],
    content: `# Manual Operativo de Respuesta a Incidentes Críticos

## Objetivo
Reducir el tiempo medio de recuperación (MTTR) por debajo de 45 minutos y preservar el aprendizaje institucional tras cada evento operativo.

## Procedimiento obligatorio
1. **Detección y clasificación (0–15 min):** Confirmar impacto en clientes activos y declarar severidad S1 o S2.
2. **Contención inmediata (15–30 min):** Activar comandante de incidente y ejecutar rollback verificado si la causa proviene del último despliegue.
3. **Comunicación ejecutiva:** Notificar estado claro cada 30 minutos a cuentas Enterprise afectadas.
4. **Post-mortem sin culpables (<24 h):** Documentar causa raíz, decisión correctiva y actualizar el proceso en UBIKA Memory.`,
  },
] as const;

export const enterpriseSeedService = {
  async seedRealisticEnterpriseCase({
    organizationId,
    userId,
    onStep,
  }: SeedEnterpriseInput): Promise<SeedEnterpriseResult> {
    const docIds: string[] = [];

    for (let i = 0; i < SEED_DOCUMENTS.length; i += 1) {
      const spec = SEED_DOCUMENTS[i]!;
      onStep?.(`Indexando documento ${i + 1}/${SEED_DOCUMENTS.length}: ${spec.title}`);
      const file = new File([spec.content], spec.fileName, { type: 'text/markdown' });
      const uploaded = await documentService.uploadAndProcessDocument({
        organizationId,
        userId,
        file,
        title: spec.title,
        category: spec.category,
        tags: [...spec.tags],
      });
      docIds.push(uploaded.documentId);
    }

    const [archDocId, commercialDocId, incidentDocId] = docIds;
    const today = new Date().toISOString().slice(0, 10);

    onStep?.('Creando proyectos estratégicos y vinculando evidencia...');
    const expansionProjectId = await projectService.createProject({
      organizationId,
      actorId: userId,
      name: 'Expansión Cuentas Enterprise LatAm Q4',
      code: 'ENT-Q4',
      description:
        'Despliegue comercial y onboarding acelerado de 15 clientes corporativos anuales con cumplimiento estricto de SLA 99.9%.',
      status: 'active',
      priority: 'high',
      ownerId: userId,
      startDate: today,
      targetDate: null,
      pendingItems: [
        'Validar matriz de descuentos corporativos con finanzas',
        'Completar plantilla de onboarding en 5 días hábiles',
        'Auditar métricas de retención del primer cohorte',
      ],
      documentIds: [commercialDocId, archDocId].filter((id): id is string => Boolean(id)),
    });

    const billingProjectId = await projectService.createProject({
      organizationId,
      actorId: userId,
      name: 'Migración Pasarela Recurrente Multi-Moneda',
      code: 'PAY-02',
      description:
        'Automatización total de cobros anuales B2B y conciliación contable sin intervención manual.',
      status: 'active',
      priority: 'critical',
      ownerId: userId,
      startDate: today,
      targetDate: null,
      pendingItems: [
        'Ejecutar pruebas de webhooks de renovación anual',
        'Desactivar flujo heredado de conciliación por CSV',
      ],
      documentIds: [commercialDocId].filter((id): id is string => Boolean(id)),
    });

    // Intentionally at_risk without linked docs so the proactive Memory Gap Radar shines live in demos
    await projectService.createProject({
      organizationId,
      actorId: userId,
      name: 'Portal de Autoservicio de Auditoría Clientes v2',
      code: 'AUD-V2',
      description:
        'Módulo para exportación directa de evidencias de seguridad por clientes corporativos; presenta retraso en definición de alcance.',
      status: 'at_risk',
      priority: 'high',
      ownerId: userId,
      startDate: today,
      targetDate: null,
      pendingItems: [
        'Documentar especificación funcional y plan de mitigación',
        'Definir controles de exportación firmada',
      ],
      documentIds: [],
    });

    onStep?.('Registrando decisiones estratégicas e historial de cambios...');
    await decisionService.createDecision({
      organizationId,
      actorId: userId,
      projectId: expansionProjectId,
      title: 'Priorizar contratos anuales B2B con SLA 99.9% garantizado',
      description:
        'Se estandariza la oferta comercial en contratos anuales corporativos con onboarding menor a 5 días hábiles.',
      decisionDate: today,
      ownerId: userId,
      rationale:
        'Incrementa la previsibilidad de ingresos recurrentes y reduce la rotación temprana.',
      expectedOutcome: 'Incremento del 35% en valor anual de contrato (ACV).',
      status: 'approved',
      documentIds: [commercialDocId].filter((id): id is string => Boolean(id)),
    });

    await decisionService.createDecision({
      organizationId,
      actorId: userId,
      projectId: billingProjectId,
      title: 'Adoptar cobro recurrente automatizado frente a facturación manual',
      description:
        'Toda nueva cuenta corporativa operará sobre cobro recurrente automatizado con webhooks auditables.',
      decisionDate: today,
      ownerId: userId,
      rationale:
        'Elimina errores humanos de facturación y acelera la activación comercial en 3 semanas.',
      expectedOutcome: 'Cero atrasos por conciliación manual.',
      status: 'approved',
      documentIds: [commercialDocId, archDocId].filter((id): id is string => Boolean(id)),
    });

    // Superseded decision still attached to an active project so the Gap Radar demonstrates contradiction detection
    await decisionService.createDecision({
      organizationId,
      actorId: userId,
      projectId: billingProjectId,
      title: 'Conciliación mensual manual mediante archivos CSV',
      description:
        'Esquema anterior donde operaciones conciliaba pagos corporativos manualmente al cierre de cada mes.',
      decisionDate: today,
      ownerId: userId,
      rationale: 'Usado durante la etapa piloto inicial con menos de 5 clientes.',
      expectedOutcome: 'Reemplazado por automatización directa.',
      status: 'superseded',
      documentIds: [],
    });

    onStep?.('Publicando procesos operativos verificables (SOP)...');
    await processService.createProcess({
      organizationId,
      actorId: userId,
      title: 'Onboarding Ejecutivo de Clientes Enterprise (5 días)',
      category: 'Operaciones Comerciales',
      summary:
        'Secuencia estandarizada para activar una nueva organización corporativa con memoria documental y roles configurados.',
      steps: [
        'Crear organización aislada y asignar Owner ejecutivo del cliente',
        'Configurar departamentos, cargos y emitir códigos de invitación de un solo uso',
        'Ingerir lote inicial de manuales, políticas y actas clave en UBIKA Memory',
        'Validar sesión ejecutiva con el Copiloto y entregar reporte base de trazabilidad',
      ],
      ownerId: userId,
      status: 'active',
      version: 2,
      documentIds: [commercialDocId, archDocId].filter((id): id is string => Boolean(id)),
    });

    await processService.createProcess({
      organizationId,
      actorId: userId,
      title: 'Protocolo de Respuesta a Incidentes Severidad 1',
      category: 'Ingeniería y SRE',
      summary:
        'Flujo crítico de atención en menos de 15 minutos, mitigación controlada y post-mortem obligatorio en 24h.',
      steps: [
        'Clasificar severidad S1 en menos de 15 minutos y abrir canal de crisis',
        'Ejecutar mitigación inmediata o rollback verificado del despliegue afectado',
        'Emitir actualización ejecutiva cada 30 minutos a clientes con SLA activo',
        'Publicar acta post-mortem en UBIKA Memory y vincular decisión preventiva',
      ],
      ownerId: userId,
      status: 'active',
      version: 1,
      documentIds: [incidentDocId, archDocId].filter((id): id is string => Boolean(id)),
    });

    return {
      documentsCreated: SEED_DOCUMENTS.length,
      projectsCreated: 3,
      decisionsCreated: 3,
      processesCreated: 2,
    };
  },
};
