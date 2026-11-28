# UBIKA — Company Memory Platform (MVP 0.1)

> **"Your company has a memory."** / **"Tu empresa tiene memoria."**  
> *Connected knowledge. Shared intelligence.*  
> *Aviso:* El nombre **UBIKA** es provisional y está pendiente de validación legal y de marca.

---

## Estado Actual del Proyecto

- **Etapa 1 (Completada):** Inspección del entorno y auditoría técnica de `mycelium-hq/ai-brain-starter`.
- **Etapa 2 (Completada):** Arquitectura modular, dependencias, estructura de carpetas y modelo de datos multi-tenant con RLS.
- **Etapa 3 (Completada):** Base funcional React 19 + TypeScript + Vite 6 + Tailwind CSS v4, tokens visuales UBIKA, layout responsive compatible con Capacitor, validaciones de entorno, adaptador contractual de Mycelium y suite de pruebas Vitest.
- **Etapa 4 (Completada):** Entorno `.env.local` configurado con clave pública, migraciones SQL aplicadas en Supabase remoto (`supabase/migrations/0001..0005`), políticas RLS en 16 tablas, bucket privado `organization-documents` y cliente TypeScript tipado (`database.types.ts`).
- **Etapa 5 (Completada):** Autenticación completa con Supabase Auth (registro, login, logout, recuperación y restablecimiento de contraseña, persistencia de sesión), protección de rutas (`ProtectedRoute`, `PublicOnlyRoute`, `OnboardingRoute`), Onboarding empresarial de 3 pasos (crear organización vía `create_organization_with_owner` o unirse por invitación vía `accept_organization_invitation`) y selector multi-organización en el workspace.
- **Etapa 6 (Completada):** Dashboard operativo conectado 100% a consultas reales de Supabase (`documents`, `connected_sources`, `conversations`, `projects`, `decisions`, `processes`, `organization_members`, `activity_logs`) y módulo Settings completo con edición de perfil, organización, listado y cambio de roles RBAC, generación/revocación de códigos de invitación y cambio de contraseña.
- **Etapa 7 (Completada):** Módulo Memory & Documents completo con subida segura al bucket privado `organization-documents` (SHA-256 + RLS), extractores verificados (`pdfjs-dist` para PDF, `mammoth` para DOCX, UTF-8 para TXT y MD con secciones), chunking trazable en `document_chunks`, inspector de metadatos/fragmentos con Signed URLs, catálogo de fuentes (`connected_sources`) y eliminación segura vía `soft_delete_document`. *(Incluye migración opcional `0006` para permitir indexación atómica también a rol `member` y Edge Function de referencia `supabase/functions/process-document`.)*
- **Etapa 8 (Completada):** UBIKA Assistant con historial persistido en `conversations`/`messages`, recuperación real sobre `document_chunks` (`search_organization_chunks`) + `processes` + `decisions` + `projects`, respuestas estructuradas (Evidencia respaldada / Inferencias explicitadas / Información no encontrada), citas clicables con Signed URLs, Edge Function proxy `mycelium-proxy` de solo lectura y Modo Demostración estrictamente separado para los 3 casos de uso.
- **Etapa 9 (Completada):** Módulos operativos completos de **Projects**, **Decisions** y **Processes** con CRUD, responsables de organización, estados, pendientes/pasos estructurados, relaciones N:M con documentos de Memory (apertura vía Signed URLs), trazabilidad en `activity_logs` e integración en tiempo real con el Dashboard y UBIKA Assistant (10/10 servicios desacoplados implementados).
- **Integración IA Real y Copiloto Operativo (Google Gemini + Vercel API Routes):** Rutas serverless privadas `/api/ai-health`, `/api/embeddings` (`gemini-embedding-001`, 1536 dimensiones normalizadas L2 en `pgvector` vía migración `0007`) y `/api/assistant` (`gemini-flash-lite-latest` con validación de JWT Supabase, lectura del rol real en `organization_members`, salida JSON estricta y filtro anti-alucinación de citas). UBIKA Assistant genera reportes ejecutivos exportables (copiar, descargar `.md` o guardar/indexar directo en Memory) y ejecuta creación/edición en **Projects**, **Decisions** y **Processes** bajo RBAC + RLS, exigiendo confirmación explícita en UI antes de cualquier eliminación (`owner`/`admin`). Degrada con elegancia a recuperación FTS/estructurada si `GEMINI_API_KEY` aún no está configurada en Vercel.
- **Eliminación de Cuentas Segura (Confirmación Directa por Contraseña):** Flujo directo en `Settings → Cuenta y seguridad` respaldado por `/api/account-delete` y migración `0008` (`prepare_account_deletion` + cascada `ON DELETE SET NULL` para preservar memoria compartida). Valida el JWT de Supabase, verifica la contraseña actual del usuario + palabra `ELIMINAR`, impide dejar organizaciones compartidas sin propietario y purga archivos privados de organizaciones individuales antes de eliminar `auth.users` (sin dependencia de SMTP).
- **Etapa 10 (Completada):** Empaquetado nativo **Android con Capacitor 7** (`app.ubika.memory`, `androidScheme: 'https'`, `capacitor.config.ts`), hook nativo `useCapacitorAndroid` (StatusBar `#101827`, botón Atrás hardware y ocultamiento de barra inferior al abrir teclado), íconos oficiales UBIKA en 5 densidades, splash screens Deep Navy, CORS habilitado para `https://localhost`, script `scripts/build-android-apk.ps1` y compilación verificada del APK debug real (`android/app/build/outputs/apk/debug/app-debug.apk`, 6.95 MB) con JDK 21.

---

## Documentación Técnica

- [Arquitectura del sistema](docs/ARCHITECTURE.md)
- [Modelo de datos y seguridad RLS](docs/DATA_MODEL.md)
- [Auditoría técnica de Mycelium / AI Brain Starter](docs/MYCELIUM_RESEARCH.md)
- [Plan de implementación y riesgos](docs/IMPLEMENTATION_PLAN.md)

---

## Instalación y Desarrollo Local

### Requisitos
- Node.js `>= 22`
- npm `>= 10` (o pnpm)

### Pasos

```bash
# 1. Instalar dependencias
npm install

# 2. Crear archivo de entorno local (no commitear)
cp .env.example .env.local

# 3. Iniciar servidor de desarrollo
npm run dev
```

### Scripts disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia Vite en modo desarrollo (`http://localhost:5173`). |
| `npm run typecheck` | Verificación estricta de tipos TypeScript sin emitir archivos. |
| `npm run lint` | Análisis estático con ESLint + TypeScript ESLint. |
| `npm run test` | Ejecuta las pruebas unitarias y de componentes con Vitest. |
| `npm run build` | Compila verificación TypeScript (`tsc -b`) + bundle de producción Vite. |
| `npm run preview` | Sirve localmente el bundle compilado en `dist/`. |
| `npm run cap:sync` | Compila `dist/` y sincroniza assets y plugins con Capacitor Android. |
| `npm run android:apk` | Compila el APK debug real en `android/app/build/outputs/apk/debug/app-debug.apk` usando JDK 21. |
| `npm run cap:open:android` | Abre el proyecto nativo `android/` en Android Studio. |

---

## Variables de Entorno

Consulta [`.env.example`](.env.example).  
**Regla de seguridad:** Nunca coloques claves privadas (`SUPABASE_SERVICE_ROLE_KEY`, claves de LLM o `MEMORY_API_TOKEN`) en variables `VITE_*`.
