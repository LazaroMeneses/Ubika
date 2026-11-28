# UBIKA — Despliegue y Seguridad de Supabase (Etapa 4)

## Proyecto Enlazado

- **Project Ref:** `vffvefbvfzdjwaactbbl`
- **URL pública:** `https://vffvefbvfzdjwaactbbl.supabase.co`
- **Clave cliente:** `VITE_SUPABASE_ANON_KEY` configurada en `.env.local` (ignorado por Git).
- **Regla de seguridad crítica:** Nunca coloques la clave secreta (`sb_secret_*` / `service_role`) en `.env.local` bajo `VITE_*` ni en ningún archivo versionado. Las claves secretas solo pertenecen a **Supabase Edge Function Secrets** (`supabase secrets set`).

---

## Cómo aplicar las migraciones SQL

### Opción A — Supabase Dashboard (Recomendada si no tienes Supabase CLI instalado)

1. Abre el **SQL Editor** en tu proyecto de Supabase (`https://supabase.com/dashboard/project/vffvefbvfzdjwaactbbl/sql/new`).
2. Copia y ejecuta el contenido completo de [`supabase/DEPLOY_ALL_STAGE4.sql`](DEPLOY_ALL_STAGE4.sql) (o ejecuta en orden los 4 archivos de `supabase/migrations/`):
   1. `202611270001_extensions_and_enums.sql`
   2. `202611270002_core_tables.sql`
   3. `202611270003_indexes_triggers_and_rpc.sql`
   4. `202611270004_rls_and_storage_policies.sql`
3. Verifica en **Database → Tables** que las 16 tablas aparezcan con **RLS Enabled** y en **Storage → Buckets** que exista el bucket privado `organization-documents`.

### Opción B — Supabase CLI (`npx supabase`)

```bash
npx supabase login
npx supabase link --project-ref vffvefbvfzdjwaactbbl
npx supabase db push
```

---

## Verificación post-migración recomendada en SQL Editor

```sql
-- 1. Confirmar que TODAS las tablas en public tienen RLS habilitado
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Confirmar bucket privado organization-documents
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'organization-documents';

-- 3. Confirmar extensión pgvector instalada
SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pgcrypto', 'pg_trgm');
```

---

## Configuración de Auth Redirect URLs (Vercel + Local + Android)

En **Authentication → URL Configuration**:
- **Site URL:** `https://ubika-nine.vercel.app`
- **Additional Redirect URLs:**
  - `https://ubika-nine.vercel.app/**`
  - `http://localhost:5173/**`
  - `capacitor://localhost`
  - `http://localhost`

---

## Despliegue de Edge Functions (Etapas 7 y 8)

Las Edge Functions están listas en `supabase/functions/`:
- `process-document`: procesamiento en servidor para `text/plain` y `text/markdown` invocando `save_document_chunks`.
- `mycelium-proxy`: proxy autenticado de solo lectura hacia los 8 endpoints verificados de `mycelium-hq/ai-brain-starter/services/memory-api`.

```bash
# Configurar secretos SOLO en el servidor (nunca en VITE_*)
npx supabase secrets set MYCELIUM_API_URL=https://tu-instancia-mycelium.ejemplo
npx supabase secrets set MEMORY_API_TOKEN=tu-token-privado

# Desplegar funciones
npx supabase functions deploy process-document
npx supabase functions deploy mycelium-proxy
```

Luego configura en `.env.local` / Vercel:
```text
VITE_MYCELIUM_PROXY_URL=https://vffvefbvfzdjwaactbbl.supabase.co/functions/v1/mycelium-proxy
```
