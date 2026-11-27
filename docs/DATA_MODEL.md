# UBIKA — Modelo de Datos Inicial y Seguridad (Supabase / PostgreSQL)

> **Estado:** Diseño validado (Etapa 2). Las migraciones SQL versionadas se implementarán en `supabase/migrations/` durante la **Etapa 4**.

---

## 1. Extensiones Requeridas

- `pgcrypto` / `uuid-ossp`: generación de UUIDs seguros.
- `vector` (`pgvector`): almacenamiento e indexación HNSW de embeddings para búsqueda semántica en `document_chunks`.
- `pg_trgm`: soporte auxiliar para búsqueda textual tolerante en español e inglés.

---

## 2. Diagrama Entidad-Relación (Núcleo Multi-Tenant)

```mermaid
erDiagram
    organizations ||--o{ organization_members : has
    profiles ||--o{ organization_members : belongs
    organizations ||--o{ connected_sources : integrates
    organizations ||--o{ documents : owns
    connected_sources ||--o{ documents : provides
    documents ||--o{ document_chunks : splits_into
    organizations ||--o{ conversations : contains
    conversations ||--o{ messages : has
    organizations ||--o{ projects : manages
    organizations ||--o{ decisions : records
    organizations ||--o{ processes : documents
    organizations ||--o{ activity_logs : audits
    projects ||--o{ decisions : contextualizes
```

---

## 3. Catálogo de Tablas

### 3.1 Identidad y Multi-tenancy

| Tabla | Columnas Clave | Propósito |
|---|---|---|
| `profiles` | `id (FK auth.users)`, `full_name`, `email`, `avatar_url`, `job_title`, `department`, `onboarding_completed`, `default_organization_id`, `created_at`, `updated_at` | Perfil extendido del usuario autenticado. |
| `organizations` | `id`, `name`, `slug (unique)`, `company_size`, `industry`, `onboarding_metadata (jsonb)`, `created_by`, `created_at`, `updated_at` | Unidad de aislamiento (tenant) de toda memoria empresarial. |
| `organization_members` | `id`, `organization_id`, `user_id`, `role (owner/admin/member/viewer)`, `department`, `invited_by`, `joined_at`, `unique(organization_id, user_id)` | Membresía y control de acceso basado en roles (RBAC). |

### 3.2 Memoria Documental y Fuentes

| Tabla | Columnas Clave | Propósito |
|---|---|---|
| `connected_sources` | `id`, `organization_id`, `source_type (manual_upload/mycelium_graph/notion/drive/slack/custom)`, `name`, `status (active/pending_setup/error/disabled)`, `config_metadata (jsonb sin secretos)`, `last_synced_at`, `created_by`, `created_at` | Inventario real de fuentes de conocimiento conectadas o configuradas. |
| `documents` | `id`, `organization_id`, `source_id`, `title`, `file_name`, `mime_type`, `file_size_bytes`, `storage_path`, `category`, `tags (text[])`, `status (uploaded/processing/indexed/failed)`, `processing_error`, `chunk_count`, `checksum_sha256`, `uploaded_by`, `deleted_at`, `created_at`, `updated_at` | Registro maestro de documentos empresariales con ciclo de vida explícito y borrado seguro (`deleted_at`). |
| `document_chunks` | `id`, `organization_id`, `document_id (FK cascade)`, `chunk_index`, `content`, `token_count`, `metadata (jsonb: page, section, heading)`, `search_tsv (tsvector generado)`, `embedding (vector(1536))`, `created_at` | Fragmentos trazables al documento original para recuperación híbrida (FTS + semántica). |

### 3.3 Asistente Conversacional

| Tabla | Columnas Clave | Propósito |
|---|---|---|
| `conversations` | `id`, `organization_id`, `created_by`, `title`, `context_project_id (nullable)`, `is_demo (boolean default false)`, `created_at`, `updated_at` | Hilos de conversación con alcance organizacional. |
| `messages` | `id`, `organization_id`, `conversation_id (FK cascade)`, `sender_type (user/assistant/system)`, `sender_user_id`, `content`, `structured_response (jsonb: sourced_claims, inferences, missing_info)`, `citations (jsonb: document_id, chunk_id, excerpt, score)`, `engine_used`, `created_at` | Mensajes persistidos con separación auditable entre hechos citados, inferencias y vacíos de información. |

### 3.4 Operaciones Empresariales

| Tabla | Columnas Clave | Propósito |
|---|---|---|
| `projects` | `id`, `organization_id`, `name`, `code`, `description`, `status (planning/active/at_risk/on_hold/completed/archived)`, `priority`, `owner_id`, `start_date`, `target_date`, `pending_items (jsonb)`, `created_by`, `created_at`, `updated_at` | Proyectos operativos y seguimiento de estado/pendientes (Caso de Uso 3). |
| `decisions` | `id`, `organization_id`, `project_id (nullable)`, `title`, `description`, `decision_date`, `owner_id`, `rationale`, `expected_outcome`, `status (proposed/approved/superseded/reverted)`, `created_by`, `created_at`, `updated_at` | Memoria de decisiones con motivo, fecha y responsables (Caso de Uso 2). |
| `processes` | `id`, `organization_id`, `title`, `category`, `summary`, `steps (jsonb)`, `owner_id`, `status (draft/active/deprecated)`, `version`, `created_by`, `created_at`, `updated_at` | Procedimientos operativos estructurados (Caso de Uso 1). |

### 3.5 Relaciones de Trazabilidad y Auditoría

| Tabla | Columnas Clave | Propósito |
|---|---|---|
| `project_documents` | `organization_id`, `project_id`, `document_id`, `linked_by`, `created_at` | Asociación N:M entre proyectos y documentos. |
| `decision_documents` | `organization_id`, `decision_id`, `document_id`, `linked_by`, `created_at` | Respaldo documental N:M de cada decisión. |
| `process_documents` | `organization_id`, `process_id`, `document_id`, `linked_by`, `created_at` | Documentación oficial N:M asociada a un proceso. |
| `activity_logs` | `id`, `organization_id`, `actor_id`, `action`, `entity_type`, `entity_id`, `metadata (jsonb)`, `created_at` | Bitácora real de actividad para el Dashboard y auditoría de cumplimiento. |

---

## 4. Política de Seguridad (RLS y Storage)

### Funciones auxiliares `SECURITY DEFINER` (con `search_path = public`)

1. `is_org_member(org_id uuid) -> boolean`: verifica que `auth.uid()` exista en `organization_members` para `org_id`.
2. `has_org_role(org_id uuid, allowed_roles text[]) -> boolean`: valida que el rol del usuario esté dentro de `allowed_roles`.

### Matriz de Permisos por Rol

| Operación | `owner` | `admin` | `member` | `viewer` |
|---|:---:|:---:|:---:|:---:|
| Leer entidades de su organización | Sí | Sí | Sí | Sí |
| Leer entidades de otra organización | No | No | No | No |
| Subir documentos / crear proyectos, decisiones y procesos | Sí | Sí | Sí | No |
| Consultar asistente y crear conversaciones | Sí | Sí | Sí | Sí |
| Eliminar documentos / editar organización | Sí | Sí | Solo propios (docs) | No |
| Gestionar miembros y cambiar roles | Sí | Sí (excepto `owner`) | No | No |

### Supabase Storage (`organization-documents`, bucket privado)

- Estructura de ruta obligatoria: `{organization_id}/{document_id}/{sanitized_filename}`.
- Política RLS en `storage.objects`:
  - `SELECT`: `bucket_id = 'organization-documents'` y `is_org_member((storage.foldername(name))[1]::uuid)`.
  - `INSERT`: `has_org_role((storage.foldername(name))[1]::uuid, ARRAY['owner','admin','member'])`.
  - `DELETE`: `has_org_role((storage.foldername(name))[1]::uuid, ARRAY['owner','admin'])`.
- Las descargas y vistas previas se sirven exclusivamente mediante **Signed URLs** de corta duración, nunca mediante buckets públicos.
