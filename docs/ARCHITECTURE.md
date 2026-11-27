# UBIKA — Arquitectura del Sistema (MVP 0.1)

> **Estado:** Aprobado para implementación por etapas (Etapa 2 completada).  
> **Nota de marca:** El nombre **UBIKA** es provisional y está pendiente de validación legal y de marca.

---

## 1. Principios Arquitectónicos

1. **Memoria empresarial multi-tenant real:** Toda entidad de negocio pertenece estrictamente a una `organization_id`. El aislamiento se hace cumplir en PostgreSQL mediante **Row Level Security (RLS)** y políticas de **Supabase Storage**, nunca únicamente en el frontend.
2. **Independencia del motor de IA/memoria:** UBIKA abstrae la recuperación y síntesis de conocimiento detrás de la interfaz `MemoryEngineAdapter` (`src/types/memory.ts`). Esto permite combinar **Supabase (`pgvector` + FTS)**, un adaptador de grafo para **Mycelium (`services/memory-api`)**, y proveedores LLM intercambiables sin acoplar la UI ni el modelo de dominio.
3. **Veracidad y trazabilidad estricta:** El asistente clasifica explícitamente cada afirmación en tres categorías:
   - `sourced` (respaldado por fragmentos de documentos reales o registros de la organización),
   - `inferred` (inferencia explicitada a partir de evidencia parcial),
   - `missing` (información no encontrada en las fuentes disponibles).
   Nunca se presentan datos simulados como datos reales ni integraciones pendientes como activas.
4. **Base de código única Web + Android:** Una sola SPA React + TypeScript + Vite compilada a web y empaquetada con **Capacitor** para Android, respetando áreas seguras (`env(safe-area-inset-*)`), navegación táctil y persistencia segura de sesión.
5. **Separación de responsabilidades:** Los componentes visuales no ejecutan consultas directas ni lógica de negocio; consumen hooks de dominio (`@tanstack/react-query`) respaldados por servicios tipados en `src/services/`.

---

## 2. Arquitectura por Capas

```mermaid
flowchart TB
    subgraph Client["Cliente Único (Web + Android Capacitor)"]
        UI["Pages & Feature Modules (src/features/*)"]
        Hooks["Domain Hooks & React Query"]
        Services["Business Services (src/services/*)"]
        Adapters["Integration Layer (src/integrations/*)"]
        UI --> Hooks --> Services --> Adapters
    end

    subgraph Supabase["Supabase Platform (Multi-tenant + RLS)"]
        Auth["Supabase Auth (JWT + Session Persistence)"]
        DB["PostgreSQL + pgvector + FTS (RLS per org)"]
        Storage["Supabase Storage (Org-scoped Buckets)"]
        Edge["Supabase Edge Functions (Ingestion, Retrieval, Assistant, Proxies)"]
    end

    subgraph External["Motores Externos (Opcionales / Desacoplados)"]
        Mycelium["Mycelium services/memory-api (Read-only NetworkX Graph)"]
        LLM["LLM / Embeddings Provider (Server-side only)"]
    end

    Adapters -->|HTTPS + JWT| Auth
    Adapters -->|PostgREST + RLS| DB
    Adapters -->|Signed URLs + RLS| Storage
    Adapters -->|Authenticated Invoke| Edge
    Edge -->|Service Role / Scoped User JWT| DB
    Edge -->|Bearer Token server-side| Mycelium
    Edge -->|API Key server-side| LLM
```

---

## 3. Estructura de Carpetas

```text
Ubika/
├── docs/                           # Documentación viva (arquitectura, datos, Mycelium, plan)
├── supabase/
│   ├── migrations/                 # Migraciones SQL versionadas (Etapa 4+)
│   └── functions/                  # Edge Functions de procesamiento, RAG y proxy (Etapas 7-8)
├── tests/                          # Pruebas unitarias y de flujos críticos (Vitest)
├── src/
│   ├── app/                        # Punto de montaje, providers, router y ErrorBoundary
│   ├── components/
│   │   ├── brand/                  # Identidad visual UBIKA (logotipo minimalista, wordmark)
│   │   ├── feedback/               # ErrorBoundary, EmptyState, LoadingState, StatusBanner
│   │   └── ui/                     # Primitivas reutilizables (Button, Card, Badge, Input...)
│   ├── layouts/                    # AppShell responsive (Desktop sidebar + Mobile/Android nav)
│   ├── pages/                      # Vistas de entrada por ruta
│   ├── features/                   # Módulos funcionales aislados por dominio
│   │   ├── authentication/
│   │   ├── onboarding/
│   │   ├── dashboard/
│   │   ├── memory/
│   │   ├── assistant/
│   │   ├── documents/
│   │   ├── projects/
│   │   ├── decisions/
│   │   ├── processes/
│   │   ├── organization/
│   │   └── settings/
│   ├── services/                   # Servicios de negocio desacoplados de la UI
│   ├── integrations/
│   │   ├── supabase/               # Cliente tipado y guardas de configuración
│   │   └── mycelium/               # Contratos exactos y adaptador proxy de memory-api
│   ├── hooks/                      # Hooks transversales (sesión, viewport, safe-area)
│   ├── types/                      # Tipos de dominio, resultados y contratos de adaptadores
│   ├── utils/                      # Validación de entorno (Zod), errores centralizados, cn()
│   └── styles/                     # Tailwind CSS v4 + design tokens UBIKA
└── android/                        # Proyecto Capacitor Android (generado en Etapa 10)
```

---

## 4. Servicios de Negocio (Fronteras)

Cada área de negocio tendrá un módulo de servicio independiente en `src/services/`:

| Servicio | Responsabilidad |
|---|---|
| `auth.service` | Registro, login, logout, recuperación de contraseña y estado de sesión con Supabase Auth. |
| `organization.service` | Creación de organizaciones, incorporación por invitación, onboarding empresarial y métricas agregadas. |
| `user.service` | Perfil de usuario, listado de miembros, asignación de roles (`owner`, `admin`, `member`, `viewer`) y permisos. |
| `document.service` | Metadatos de documentos, carga segura a Supabase Storage, clasificación, estado y eliminación consistente. |
| `file-processing.service` | Invocación de Edge Function para extracción real (TXT/MD/PDF/DOCX), chunking, embeddings y trazabilidad. |
| `knowledge-retrieval.service` | Búsqueda híbrida (FTS + `pgvector`) filtrada por organización y permisos + enriquecimiento opcional vía Mycelium. |
| `assistant.service` | Gestión de conversaciones/mensajes, contexto conversacional y respuestas estructuradas con citas verificables. |
| `project.service` | CRUD de proyectos, estados, responsables, documentos y decisiones asociadas. |
| `decision.service` | Registro y consulta de decisiones con motivo, resultado esperado, responsables y evidencia documental. |
| `process.service` | Registro, clasificación y consulta de procesos y procedimientos operativos con documentos vinculados. |

---

## 5. Estrategia de Seguridad

- **Cero secretos en el cliente:** Solo `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` viven en el bundle cliente. Claves de LLM, `SUPABASE_SERVICE_ROLE_KEY` y `MEMORY_API_TOKEN` viven exclusivamente en Supabase Edge Functions / entorno servidor.
- **Validación dual:** Esquemas Zod en el cliente para UX inmediata + constraints SQL, triggers y validación en Edge Functions en el backend.
- **RLS por defecto:** Ninguna tabla empresarial opera sin `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` y políticas explícitas basadas en `organization_members`.
- **Auditoría:** Todas las acciones relevantes (subida/eliminación de documentos, creación de decisiones, cambios de rol) registran entrada en `activity_logs`.
