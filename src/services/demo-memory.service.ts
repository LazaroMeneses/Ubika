import type { StructuredAssistantResponse } from './knowledge-retrieval.service';

export interface DemoPromptPreset {
  id: 'onboarding' | 'decisions' | 'projects';
  label: string;
  category: string;
  question: string;
}

export const DEMO_PROMPT_PRESETS: readonly DemoPromptPreset[] = [
  {
    id: 'onboarding',
    label: 'Caso 1 · Incorporación',
    category: 'Recuperación de procesos',
    question: '¿Dónde está documentado el proceso para incorporar un nuevo empleado?',
  },
  {
    id: 'decisions',
    label: 'Caso 2 · Decisiones',
    category: 'Recuperación de decisiones',
    question: '¿Qué acordamos en la última reunión sobre el proyecto?',
  },
  {
    id: 'projects',
    label: 'Caso 3 · Estado operativo',
    category: 'Estado de proyectos',
    question: 'Resume el estado de nuestros proyectos y los principales pendientes.',
  },
] as const;

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Isolated Demonstration Adapter (clearly labeled `isDemoData: true`).
 * Strictly separated from live Supabase / Mycelium queries so the 3 MVP use cases
 * can be demonstrated transparently before real company data is uploaded.
 */
export function queryDemoSandboxMemory(query: string): StructuredAssistantResponse {
  const q = normalize(query);

  if (/(incorporar|onboarding|nuevo empleado|colaborador|proceso|procedimiento)/.test(q)) {
    return {
      summary:
        '[MODO DEMO] Encontré 2 fuentes de demostración que documentan el procedimiento de incorporación de nuevos empleados.',
      sourcedClaims: [
        {
          statement:
            'El procedimiento oficial está documentado en el Manual de Onboarding Operativo (v2.1): 1) Solicitud de correo y accesos a TI 48 h antes del ingreso, 2) Entrega de equipo e inducción en Día 1, 3) Asignación de mentor y metas de 30 días en Semana 1.',
          citationIds: ['demo-doc-onboarding'],
        },
        {
          statement:
            'El responsable del proceso interno PROC-RRHH-04 es la Coordinación de Personas y Operaciones, con revisión trimestral de anexos.',
          citationIds: ['demo-proc-onboarding'],
        },
      ],
      inferences: [
        'Para perfiles técnicos suele añadirse acceso a repositorios y entornos de prueba, aunque ese detalle debe confirmarse con Ingeniería.',
      ],
      missingInformation: [
        'El conjunto de demostración no incluye un anexo específico para contrataciones remotas internacionales.',
      ],
      citations: [
        {
          id: 'demo-doc-onboarding',
          entityType: 'document',
          entityId: 'demo-doc-1',
          title: '[DEMO] Manual_Onboarding_Operativo_v2.1.pdf',
          subtitle: 'Datos de demostración · Categoría: RRHH y Talento · Pág. 3',
          excerpt:
            '“48 horas antes del ingreso, Operaciones solicita aprovisionamiento de cuentas a TI y agenda la sesión de inducción para el Día 1 a las 09:00…”',
          storagePath: null,
          canOpenDocument: false,
        },
        {
          id: 'demo-proc-onboarding',
          entityType: 'process',
          entityId: 'demo-proc-1',
          title: '[DEMO] Proceso: Incorporación de Colaboradores (PROC-RRHH-04)',
          subtitle: 'Datos de demostración · Versión 2 · Responsable: Coordinación de Personas',
          excerpt:
            '“Checklist obligatorio: alta de accesos TI, firma de confidencialidad, inducción operativa y seguimiento al día 30.”',
          storagePath: null,
          canOpenDocument: false,
        },
      ],
      engineUsed: 'demo_sandbox',
      isDemoData: true,
      myceliumStatusNote:
        'Modo Demostración activo: esta respuesta usa un conjunto de prueba controlado y NO consulta datos reales de Supabase ni Mycelium.',
    };
  }

  if (/(acordamos|reunion|decision|comite|acta|acuerdo)/.test(q)) {
    return {
      summary:
        '[MODO DEMO] Encontré 2 referencias de demostración sobre los acuerdos de la última reunión del proyecto.',
      sourcedClaims: [
        {
          statement:
            'En el comité del 18 de noviembre de 2026 (Proyecto Atlas) se aprobó priorizar la Fase 1 de memoria documental y RBAC antes de activar conectores externos.',
          citationIds: ['demo-dec-atlas'],
        },
        {
          statement:
            'Dirección de Operaciones quedó responsable de recopilar 10 documentos operativos reales para la validación piloto de la semana siguiente.',
          citationIds: ['demo-doc-acta'],
        },
      ],
      inferences: [
        'Los conectores automáticos con Slack y Google Drive pasan a la siguiente iteración posterior al piloto.',
      ],
      missingInformation: [
        'El acta de demostración no especifica el presupuesto aprobado para integraciones de Fase 2.',
      ],
      citations: [
        {
          id: 'demo-dec-atlas',
          entityType: 'decision',
          entityId: 'demo-dec-1',
          title: '[DEMO] Decisión DEC-014 · Alcance Fase 1 Proyecto Atlas',
          subtitle: 'Datos de demostración · Fecha: 2026-11-18 · Responsable: Dirección de Operaciones',
          excerpt:
            '“Motivo: validar trazabilidad documental y aislamiento multi-tenant en operación real antes de habilitar integraciones de terceros.”',
          storagePath: null,
          canOpenDocument: false,
        },
        {
          id: 'demo-doc-acta',
          entityType: 'document',
          entityId: 'demo-doc-2',
          title: '[DEMO] Acta_Comite_Proyecto_Atlas_18Nov.docx',
          subtitle: 'Datos de demostración · Categoría: Decisiones y Actas · Sección 3',
          excerpt:
            '“Acuerdo #3: Dirección de Operaciones entregará el lote inicial de 10 manuales y actas de prueba antes del viernes.”',
          storagePath: null,
          canOpenDocument: false,
        },
      ],
      engineUsed: 'demo_sandbox',
      isDemoData: true,
      myceliumStatusNote:
        'Modo Demostración activo: datos de ejemplo separados de tu memoria real.',
    };
  }

  if (/(proyecto|proyectos|estado|pendiente|pendientes|resumen|resume)/.test(q)) {
    return {
      summary:
        '[MODO DEMO] Resumen operativo generado sobre los proyectos de demostración disponibles, señalando explícitamente datos faltantes.',
      sourcedClaims: [
        {
          statement:
            'Proyecto Atlas [PRJ-001] (Estado: Activo · Meta: 15 dic 2026): base multi-tenant y permisos RBAC listos; pendientes: cargar lote de 10 procedimientos de prueba y revisar roles del equipo comercial.',
          citationIds: ['demo-prj-atlas'],
        },
        {
          statement:
            'Estandarización de Compras [PRJ-004] (Estado: En riesgo · Meta: 05 dic 2026): pendiente aprobación de la matriz de montos límite por Dirección Financiera.',
          citationIds: ['demo-prj-compras'],
        },
      ],
      inferences: [
        'Estandarización de Compras presenta el mayor riesgo de cumplimiento de plazo por dependencia de firma financiera.',
      ],
      missingInformation: [
        'El proyecto “Portal de Proveedores” no tiene fecha objetivo ni responsable registrado en los datos disponibles.',
        'No se encontraron actas recientes para el proyecto de automatización contable en los últimos 21 días.',
      ],
      citations: [
        {
          id: 'demo-prj-atlas',
          entityType: 'project',
          entityId: 'demo-prj-1',
          title: '[DEMO] Proyecto: [PRJ-001] Atlas',
          subtitle: 'Datos de demostración · Estado: Activo · Responsable: Laura Méndez',
          excerpt:
            '“Pendientes abiertos: (1) Subir lote inicial de 10 procedimientos, (2) Revisar permisos de equipo comercial.”',
          storagePath: null,
          canOpenDocument: false,
        },
        {
          id: 'demo-prj-compras',
          entityType: 'project',
          entityId: 'demo-prj-2',
          title: '[DEMO] Proyecto: [PRJ-004] Estandarización de Compras',
          subtitle: 'Datos de demostración · Estado: En riesgo · Responsable: Carlos Navarro',
          excerpt:
            '“Bloqueo actual: pendiente firma de política de montos límite por Dirección Financiera.”',
          storagePath: null,
          canOpenDocument: false,
        },
      ],
      engineUsed: 'demo_sandbox',
      isDemoData: true,
      myceliumStatusNote:
        'Modo Demostración activo: datos de ejemplo separados de tu memoria real.',
    };
  }

  return {
    summary:
      '[MODO DEMO] Esta pregunta está fuera de los 3 escenarios de demostración precargados. UBIKA no inventa información sin respaldo.',
    sourcedClaims: [],
    inferences: [],
    missingInformation: [
      `No existen documentos de demostración que respondan a "${query.trim()}".`,
      'Prueba uno de los 3 casos de uso de demostración (Incorporación, Decisiones o Estado de proyectos) o cambia a "Memoria real" tras subir documentos en /memory.',
    ],
    citations: [],
    engineUsed: 'demo_sandbox',
    isDemoData: true,
    myceliumStatusNote:
      'Modo Demostración activo: respuestas estrictamente acotadas a los 3 escenarios de prueba.',
  };
}
