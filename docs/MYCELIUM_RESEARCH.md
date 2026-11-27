# Auditoría Técnica — Mycelium / AI Brain Starter

> **Fecha de inspección:** 2026-11-27  
> **Repositorio inspeccionado:** `https://github.com/mycelium-hq/ai-brain-starter` (rama `main`)  
> **Estado local en máquina de desarrollo:** No clonado localmente (`~/.claude/skills/ai-brain-starter` inexistente; workspace inicial vacío).

---

## 1. Qué es realmente Mycelium / AI Brain Starter

Tras inspeccionar directamente el repositorio oficial `mycelium-hq/ai-brain-starter` (archivos raíz, `README.md`, `scripts/` y `services/memory-api/`), se verificó lo siguiente:

- **Naturaleza del proyecto:** Es un sistema operativo de memoria local-first y harness de verificación en Python/Markdown diseñado principalmente para **Claude Code** (requiere Claude Code `>= 2.1.133`), basado en una bóveda (vault) local de archivos Markdown, hooks deterministas y un pipeline offline (`graphify_*`) que construye grafos de conocimiento en formato JSON de **NetworkX** (`node_link_data`).
- **Superficie HTTP oficial (`services/memory-api`):** Es un servicio mínimo en **FastAPI** que expone un espejo REST **estrictamente de solo lectura** de las herramientas MCP `graph-query`.

---

## 2. Contrato Real Verificado de `services/memory-api`

Extraído directamente de `services/memory-api/README.md`, `app.py`, `auth.py`, `graph_store.py` y `requirements.txt`:

### Dependencias reales (`services/memory-api/requirements.txt`)
- `fastapi>=0.110.0,!=0.136.3`
- `uvicorn[standard]>=0.27.0`
- `networkx>=3.0`
- `pydantic>=2.5.0`
- `python-multipart>=0.0.9`

### Variables de entorno del servicio Mycelium
- `MEMORY_API_TOKEN` *(obligatoria)*: Bearer token único. Si falta, los endpoints autenticados devuelven `503`.
- `GRAPH_JSON_PATH_PERSONAL` *(opcional)*: ruta local al `graph.json` personal.
- `GRAPH_JSON_PATH_TEAM` *(opcional)*: ruta local al `graph.json` de equipo.
- `MEMORY_API_PORT` *(opcional, defecto `8765`)*.

### Endpoints reales documentados

Todos los endpoints excepto `/healthz` exigen `Authorization: Bearer ${MEMORY_API_TOKEN}` y aceptan `scope=personal` (defecto) o `scope=team`:

| Método | Ruta | Parámetros / Cuerpo | Función real |
|---|---|---|---|
| `GET` | `/healthz` | — | Liveness check + lista de `scopes` cargados. |
| `GET` | `/search` | `?query=X&scope=&limit=20` | Búsqueda por subcadena sobre `id` y `name` de nodos. |
| `GET` | `/node/{node_id}` | `?scope=` | Atributos del nodo + vecinos principales. |
| `GET` | `/neighbors/{node_id}` | `?max_hops=1&limit=30&scope=` | Recorrido BFS hasta `max_hops`. |
| `GET` | `/path` | `?source=X&target=Y&scope=` | Camino más corto entre dos nodos. |
| `GET` | `/community/{node_id}` | `?limit=30&scope=` | Otros nodos en la misma comunidad. |
| `POST` | `/subgraph` | `{ concepts, max_hops, limit, scope }` | Subgrafo a partir de nodos semilla. |
| `GET` | `/top-nodes` | `?n=20&scope=` | Nodos con mayor grado de conectividad. |

---

## 3. Limitaciones y Bloqueos Identificados para un SaaS Multi-Tenant

1. **Sin endpoints de ingesta:** `services/memory-api` declara explícitamente *"Read-only by design. No ingestion endpoints."* Los archivos no pueden subirse a Mycelium por HTTP; el grafo se genera externamente con `graphify`.
2. **Sin multi-tenancy ni base de datos:** Carga los grafos en memoria al arrancar desde 1–2 archivos JSON estáticos (`personal` y `team`) con un único Bearer token global.
3. **Sin búsqueda semántica documental ni generación de respuestas:** Realiza consultas de grafo/subcadena sobre nodos (`c_*`), no chunking de PDF/DOCX ni generación conversacional con citas por párrafo.
4. **Sin instancia desplegada actualmente:** No existe todavía una instancia `memory-api` corriendo ni credenciales configuradas en este entorno.

---

## 4. Estrategia de Adaptador en UBIKA

Para respetar tanto el requerimiento de arquitectura SaaS multi-tenant como la integración limpia con Mycelium sin inventar endpoints:

1. **Capa de abstracción `MemoryEngineAdapter` (`src/types/memory.ts`):**
   - Desacopla completamente los módulos de UBIKA (`memory`, `assistant`) de cualquier proveedor concreto.
2. **Motor primario multi-tenant en Supabase (Etapas 4, 7 y 8):**
   - Ingesta de documentos en Supabase Storage, procesamiento y chunking en Edge Functions, almacenamiento en `documents` + `document_chunks` con `pgvector` + FTS y aislamiento RLS estricto por `organization_id`.
3. **Adaptador `MyceliumGraphAdapter` (`src/integrations/mycelium/`):**
   - Implementa únicamente las llamadas a los **8 endpoints reales** documentados de `services/memory-api`.
   - Opera obligatoriamente detrás de una **Supabase Edge Function proxy** (`VITE_MYCELIUM_PROXY_URL`) para no exponer jamás `MEMORY_API_TOKEN` en el cliente y validar pertenencia organizacional antes de consultar el grafo de equipo (`scope=team`).
   - Mientras no exista una instancia desplegada y configurada, informa estado `pending_configuration` de forma transparente en la interfaz.
4. **Modo Demostración explícito y separado (Etapa 8):**
   - Permitirá probar los 3 escenarios principales (Onboarding de empleado, Decisión de reunión, Estado operativo de proyectos) con datos de demostración claramente etiquetados (`MODO DEMO`), nunca disfrazados de respuesta real de Mycelium ni de datos productivos.
