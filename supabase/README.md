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

## Configuración de Auth Redirect URLs (para Etapa 5 y Etapa 10 Android)

En **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:5173` (y tu dominio de producción cuando despliegue)
- **Additional Redirect URLs:**
  - `http://localhost:5173/**`
  - `capacitor://localhost`
  - `http://localhost`
