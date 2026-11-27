export interface ServiceDescriptor {
  id:
    | 'authentication'
    | 'organizations'
    | 'users'
    | 'documents'
    | 'file_processing'
    | 'knowledge_retrieval'
    | 'assistant'
    | 'projects'
    | 'decisions'
    | 'processes';
  name: string;
  targetStage: number;
  implemented: boolean;
  responsibility: string;
}

/**
 * Explicit registry of UBIKA decoupled business services.
 * Guarantees transparency: no service is marked implemented until backed by real logic & validation.
 */
export const SERVICE_REGISTRY: readonly ServiceDescriptor[] = [
  {
    id: 'authentication',
    name: 'Auth Service',
    targetStage: 5,
    implemented: false,
    responsibility: 'Registro, inicio/cierre de sesión, recuperación y persistencia con Supabase Auth.',
  },
  {
    id: 'organizations',
    name: 'Organization Service',
    targetStage: 5,
    implemented: false,
    responsibility: 'Creación de organizaciones, onboarding empresarial y aislamiento multi-tenant.',
  },
  {
    id: 'users',
    name: 'Users & Roles Service',
    targetStage: 6,
    implemented: false,
    responsibility: 'Gestión de perfiles, miembros de organización y permisos RBAC.',
  },
  {
    id: 'documents',
    name: 'Document Service',
    targetStage: 7,
    implemented: false,
    responsibility: 'Carga en Supabase Storage, metadatos, clasificación y eliminación segura.',
  },
  {
    id: 'file_processing',
    name: 'File Processing Service',
    targetStage: 7,
    implemented: false,
    responsibility: 'Extracción verificada (PDF/DOCX/TXT/MD), chunking e indexación trazable.',
  },
  {
    id: 'knowledge_retrieval',
    name: 'Knowledge Retrieval Service',
    targetStage: 8,
    implemented: false,
    responsibility: 'Búsqueda híbrida (FTS + pgvector) y enriquecimiento opcional con Mycelium.',
  },
  {
    id: 'assistant',
    name: 'UBIKA Assistant Service',
    targetStage: 8,
    implemented: false,
    responsibility: 'Conversaciones persistidas con evidencia citada, inferencias y detección de vacíos.',
  },
  {
    id: 'projects',
    name: 'Projects Service',
    targetStage: 9,
    implemented: false,
    responsibility: 'Gestión de proyectos, responsables, estados y vínculos documentales.',
  },
  {
    id: 'decisions',
    name: 'Decisions Service',
    targetStage: 9,
    implemented: false,
    responsibility: 'Registro auditable de decisiones, motivo, resultado esperado y respaldo.',
  },
  {
    id: 'processes',
    name: 'Processes Service',
    targetStage: 9,
    implemented: false,
    responsibility: 'Catálogo de procedimientos operativos, versiones y documentos asociados.',
  },
] as const;
