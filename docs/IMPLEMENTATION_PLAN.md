# UBIKA — Plan de Implementación por Etapas (MVP 0.1)

## Estado General

| Etapa | Alcance | Estado | Gate de Verificación |
|---|---|---:|---|
| **Etapa 1** | Inspección del entorno local y auditoría de Mycelium / AI Brain Starter | Completada | Herramientas, SDKs y endpoints reales documentados |
| **Etapa 2** | Arquitectura definitiva, dependencias, estructura y modelo de datos | Completada | `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/MYCELIUM_RESEARCH.md` |
| **Etapa 3** | Base React + TypeScript + Vite + Tailwind CSS + sistema visual UBIKA + esqueleto modular | Completada | `tsc`, `eslint`, `vitest`, `vite build` en verde |
| **Etapa 4** | Supabase: migraciones SQL versionadas, `pgvector`, RLS, Storage policies y tipos generados | Completada | SQL aplicado en Supabase remoto, RLS activo y migración `0005` de grants para `authenticated` añadida |
| **Etapa 5** | Autenticación (Supabase Auth), protección de rutas, onboarding y gestión de organizaciones | Completada | Login/Registro/Recuperación, guardas de rutas, onboarding de 3 pasos, RPCs reales y selector multi-org |
| **Etapa 6** | Workspace operativo, Dashboard con métricas reales, Settings (perfil, org, miembros y roles) | Completada | Indicadores derivados de tablas reales (`documents`, `connected_sources`, `projects`, `decisions`, `conversations`, `activity_logs`), Settings con invitaciones y RBAC verificado |
| **Etapa 7** | Módulo Memory & Documents: subida a Storage, estados, metadatos, procesador real y eliminación segura | Completada | Subida a Storage privado con SHA-256, extractores reales (`pdfjs-dist`, `mammoth`, UTF-8/MD), chunking en `document_chunks`, Signed URLs, inspector, fuentes y `soft_delete_document` |
| **Etapa 8** | UBIKA Assistant + recuperación híbrida + adaptador Mycelium proxy + Modo Demo separado (3 casos de uso) | Completada | Conversaciones persistidas, recuperación real sobre `document_chunks`/`processes`/`decisions`/`projects`, citas clicables vía Signed URLs, Edge Function `mycelium-proxy` y Modo Demo separado |
| **Etapa 9** | Módulos Projects, Decisions y Processes vinculados a documentos y actividad real | Completada | CRUD completo con responsables, pendientes/pasos, vínculos N:M (`project_documents`, `decision_documents`, `process_documents`) con Signed URLs, RBAC y 10/10 servicios implementados |
| **IA y Copiloto Operativo (Gemini + Vercel API)** | Rutas serverless `/api/*` con Google Gemini (`gemini-flash-lite-latest` + `gemini-embedding-001` 1536-dim `pgvector`), generación de reportes exportables/guardables en Memory y acciones operativas en Projects/Decisions/Processes | Completada | Validación JWT Supabase + rol real en `organization_members`, migración `0007`, ejecución directa bajo RBAC+RLS con confirmación explícita para eliminaciones, filtro anti-alucinación y fallback determinista si falta `GEMINI_API_KEY` |
| **Eliminación de Cuentas Segura** | Borrado permanente de cuenta en `Settings → Cuenta y seguridad` con verificación directa por contraseña (`/api/account-delete`) | Completada | Migración `0008` (`ON DELETE SET NULL`, `prepare_account_deletion`), verificación de contraseña + `ELIMINAR` sin dependencia de SMTP, purga de Storage y bloqueo si es único Owner de org compartida |
| **Etapa 10** | Capacitor Android: configuración, ciclo de vida nativo, íconos/splash UBIKA, CORS `https://localhost` y APK de prueba | Completada | `cap sync android` + `.\gradlew.bat assembleDebug` (JDK 21) → `app-debug.apk` (6.95 MB) generado y verificado junto a suite Vitest/ESLint/TS en verde |

---

## Riesgos Técnicos Identificados y Mitigación

1. **Desajuste de versiones de Java para Android (Alto — Etapa 10):**
   - *Hallazgo:* En este equipo `java` en `PATH` apunta a JRE 1.8.0_51 y `JAVA_HOME` apunta a GraalVM Java 11, pero **JDK 21 (`C:\Program Files\Java\jdk-21.0.10`)** ya está instalado.
   - *Mitigación:* Capacitor 7 / Android Gradle Plugin 8 requieren JDK 17 o 21. En la Etapa 10 se configurará `JAVA_HOME=C:\Program Files\Java\jdk-21.0.10` en los scripts de build Android y documentación.
2. **Ausencia local de Supabase CLI y Docker (Medio — Etapa 4):**
   - *Hallazgo:* Ni `supabase` CLI ni `docker` están instalados localmente.
   - *Mitigación:* Mantener migraciones SQL 100% estándar e idempotentes en `supabase/migrations/` aplicables tanto vía `npx supabase db push` como vía SQL Editor de un proyecto Supabase remoto una vez provistas las credenciales.
3. **Desalineación arquitectónica de Mycelium `memory-api` (Alto — Etapa 8):**
   - *Hallazgo:* `services/memory-api` es de solo lectura, en memoria y single-tenant (sin ingesta de documentos ni RLS).
   - *Mitigación:* Usar Supabase (`pgvector` + FTS + RLS) como memoria documental multi-tenant primaria y conectar Mycelium como enriquecedor de grafo vía Edge Function proxy mediante `MemoryEngineAdapter`.
4. **Parsing de PDF/DOCX seguro y fiel (Medio — Etapa 7):**
   - *Hallazgo:* Soportar formatos sin parser verificado rompe trazabilidad y calidad de recuperación.
   - *Mitigación:* Habilitar únicamente formatos cuyo extractor real esté implementado y probado (`TXT`, `MD`, `PDF`, `DOCX` con librerías reales en Edge Function/worker), rechazando tipos no soportados con mensaje claro.
5. **Privacidad y aislamiento multi-tenant en Storage y Assistant (Crítico — Etapas 4, 7 y 8):**
   - *Mitigación:* RLS estricto en todas las tablas y en `storage.objects`, validación de JWT en Edge Functions antes de consultar chunks o invocar el proxy de Mycelium, y prohibición total de claves privadas en variables `VITE_*`.
6. **Tipografías externas offline en Android (Bajo — Etapa 10):**
   - *Mitigación:* Cargar Google Fonts con fallbacks limpios en web y evaluar empaquetado local con `@fontsource` antes del APK final para garantizar estética offline.
