---
name: progress-tracker
description: >-
  Estado vivo del desarrollo y hoja de ruta de El Panda Ahorrador. Consultar al
  iniciar una sesión para saber en qué fase va el proyecto y actualizar al
  terminar cualquier tarea o corrección.
---

# 📊 Seguimiento de Progreso del Proyecto (Progress Tracker)

**Última actualización:** 2026-12-16

> **Instrucción para el agente:** Al finalizar cualquier tarea, mueve los ítems correspondientes entre secciones (`🟢 Completado`, `🔴 En Progreso / Próximo Paso`, `🟡 Backlog`) y registra la fecha.

---

## 🟢 Completado

### Auditoría General Integral y Plan de Remediación en 6 Bloques (Completada el 2026-12-16)
- [x] **Bloque 1 — Seguridad Crítica, Anti-IDOR en Lecturas y Avatares:**
  - Cerrada regresión IDOR agregando `resolveOwnership` + `assertOwnership` en las 10 rutas `GET` por ID (`years`, `months`, `weeks`, `incomes`, `challenges`, `summary`) y `resolveOwnership` en `GET /api/categories` y `GET /api/payment-methods`.
  - Corregida fuga multi-tenant de categorías personalizadas en `summary.repository` y `week.service` (`WHERE user_id IS NULL OR user_id = ?`).
  - Blindada subida de avatares (`/api/profile/avatar`) con `multer.memoryStorage()` (2 MB), verificación de *magic bytes* binarios (JPEG/PNG/GIF/WEBP), extensión cerrada ignorando `originalname`, creación recursiva de `uploads/avatars`, limpieza del archivo previo, cabeceras `nosniff` + `CSP sandbox` en `/uploads` y `uploadLimiter`.
  - Protección anti-CSRF en `/api/auth/refresh` y `/api/auth/logout`, exclusión de `localhost` en CORS de producción, sanitización de `X-Request-Id`, `loginIpLimiter` anti-spraying y renovación limpia de tokens en `PUT /api/profile/password` (eliminando sesión zombie).
- [x] **Bloque 2 — Precisión Contable, `PUT` Parciales de Gastos, `real_amount` (`NULL` vs `0`) e Iconos:**
  - Corregido `budgetBreakdown` en `MonthLayoutPage.tsx` para no sumar gastos extra dentro de *"Total General Presupuestado"*, separado `savingInput` de `savedMonthSaving`, añadida alerta visual cuando `"Retiro de ahorros"` supera la alcancía acumulada, y filtradas categorías en `$ 0` en el Doughnut anual (`YearDashboardPage.tsx` con `savingsBalanceBeforeYear` y etiqueta `"Presupuestado"`).
  - Reparadas actualizaciones parciales en `ExpenseService` (sin sobrescribir `category_id` ni `real_amount`), resolución de `payment_method_id` a nombre, `decimalNumbers: true` en MySQL y `real_amount` nullable (`⏳ Pendiente` cuando es `null` vs `$ 0` ejecutado), eliminando `PUT` espurios en `AmountInputCell`.
  - Unificado sistema de iconos con `<CategoryIcon />` (compatible con emojis y clases `fa-*` heredadas) y selector de emojis en `SettingsPage.tsx`.
- [x] **Bloque 3 — Reparación E2E de Compartición (`/share/*`) y Experiencia `viewer` (`?viewAs=`):**
  - Alineados los contratos de `AuthService` con `/api/share/*` y `/api/admin/users/*`.
  - Habilitado `/share` y selector de propietario activo en `Navbar` para usuarios `viewer`, inyección automática de `?viewAs=` en Axios y modo solo lectura (`canEdit` / `isReadOnly`) en todas las pantallas.
- [x] **Bloque 4 — Migraciones Versionadas (`schema_migrations`), Auto-Deploy Render, Transacciones SQL y Optimización CleverCloud:**
  - Creada migración `003-integrity-and-nullable-real-amount.sql` y runner automático e idempotente de arranque `startup-migrations.js` (ejecutado en `server.js` antes de abrir puerto, con reintentos ante `ER_TOO_MANY_USER_CONNECTIONS` y `maxIdle: 2`), eliminando `CREATE TABLE` en runtime de `payment-method` y `recurrence`.
  - Implementado `db.withTransaction` en `createYear`, series recurrentes, rotación atómica de `refreshToken`, eliminación de categorías y renombrado de medios de pago (incluyendo `expense_recurrences`), más purga automática de `refresh_tokens` expirados.
  - Reducido `getAnnualSummary` de 61 queries a 1 query `GROUP BY` y `getMonthCategoryWeeklyBreakdown` de ~200+ queries a 3 queries agregadas.
- [x] **Bloques 5 y 6 — Zona Horaria `America/Bogota`, UX/Accesibilidad, Code Splitting, Limpieza Angular, Docker y CI:**
  - Unificada fecha actual en `America/Bogota` en backend (`getTodayInBogota`) y frontend (`getBogotaTodayISO`), cierre con `Escape` y ARIA en modales, bloqueo contra doble clic (`isSubmitting`), refresco inmediato de la campana del `Navbar`, `React.lazy` + `manualChunks` (bundle inicial reducido de `606 kB` a `68.6 kB`).
  - Eliminados todos los archivos residuales de Angular 19 (`front/.angular/`, `src/index.html`, `src/styles.scss`, `src/environments/`, `src/assets/`) y `email.service.ts`; activado `noUnusedLocals: true`; endurecidos los 3 `Dockerfile` (sin `root` + `HEALTHCHECK`) y `front/nginx.conf`; creada suite `test:audit` (`npm test` unificado) y workflow `.github/workflows/ci.yml`.

### Corrección de Ahorros Acumulados y Retiros Multimes (Completada el 2026-11-02)
- [x] **Cálculo de Saldo Acumulado de Ahorros Histórico:**
  - `month.repository.getSavingsAccumulatedBeforeMonth` calcula la alcancía previa acumulada cronológicamente antes del mes consultado ($\sum \text{Ahorrado previo} - \sum \text{Retiros previos}$).
  - `MonthService.getMonthDetails` retorna `savingsBalanceBefore`.
  - En `MonthLayoutPage.tsx` (`Ingresos & Ahorro` y `Resumen del Mes`): desglose transparente de saldo anterior, aporte del mes, retiros del mes, movimiento neto mensual y saldo total disponible en ahorros.
  - En `YearDashboardPage.tsx` y `summary.repository`: cálculo de `savingsWithdrawn` y `savingsNet` con desglose explícito en tarjetas y tabla anual (Ahorro Aportado, Retiro de Ahorros y Ahorro Neto).


### Fase 0 — Contención y Seguridad Crítica (Completada el 2026-10-28)
- [x] **Prompt 1 (Git y Secretos):**
  - Repositorio Git inicializado y conectado a `origin/main`.
  - `.gitignore` raíz configurado (excluye `.env`, `back/logs/`, `back/uploads/`, `front/dist/`, `front/.angular/`, `*.tsbuildinfo`).
  - `back/.env.example` limpiado con placeholders y `front/.env.example` creado.
  - `back/src/config/environment.js` valida variables obligatorias al arranque (fail-fast) y elimina secretos hardcodeados en producción.
- [x] **Prompt 2 (CORS, Pool MySQL, `server.js` y Health Check):**
  - CORS restringido estrictamente a `allowedOrigins` en `back/src/app.js`.
  - Pool MySQL ajustado a `connectionLimit: 4` (`DB_CONNECTION_LIMIT`), con `enableKeepAlive` y `maxIdle`.
  - Separación entre `back/src/app.js` y `back/src/server.js` con *graceful shutdown* (`SIGTERM`/`SIGINT`).
  - `GET /api/health` verifica conectividad real a MySQL (`SELECT 1` con timeout de 3s) y reporta `version` y `uptime`.
  - `Dockerfile` multi-etapa unificado en la raíz del proyecto.
- [x] **Prompt 3 (Anti-IDOR en Escrituras):**
  - Creado `back/src/repositories/ownership.repository.js` y `back/src/middlewares/resource-ownership.middleware.js` (`assertOwnership`).
  - Protegidas todas las rutas de escritura (`incomes`, `expenses` budget/extra/series, `challenges/progress`, `years`, `categories`, `payment-methods`).
  - Verificación de propiedad del nuevo `month_id` cuando cambia la fecha de un gasto o ingreso.
  - Script de verificación `back/src/scripts/test-ownership.js` incluido.
- [x] **Prompt 4 (Anti-IDOR en Lecturas y Defensa en Profundidad):**
  - Protegidas todas las rutas `GET` por ID (`years`, `months`, `weeks`, `incomes`, `challenges`, `summary`).
  - Filtrado por `userId` en repositorios (`year.repository`, `month.repository`, `expense.repository`, `summary.repository`, `week.repository`).
  - Corregido bug en `summary.repository.getAnnualSummary` cuando una consulta devuelve filas vacías (`Cannot read properties of undefined (reading 'total')`).
- [x] **Sistema de Memoria del Proyecto:**
  - Creados `AGENTS.md`, `back/AGENTS.md`, `front/AGENTS.md` y las 4 skills en `.agents/skills/`.

### Fase 1 — Seguridad Base (Completada el 2026-10-28)
- [x] **Prompt 5 (Helmet, Rate Limiting, `AppError`, `X-Request-Id` y Privacidad en Logs):**
  - Instalados `helmet` y `express-rate-limit` en `back/`.
  - Configurado `app.set('trust proxy', 1)`, `app.use(helmet())` y `express.json({ limit: '100kb' })` en `back/src/app.js`.
  - Implementados rate limiters en `back/src/middlewares/rate-limit.middleware.js`: `/api/auth/login` (5/15m por IP+email en minúsculas), `/api/auth/register` (5/1h por IP), `/api/auth/refresh` (30/15m) y global `/api` (300/15m) con respuesta `429`.
  - Creada clase `AppError` en `back/src/utils/app-error.js` y migrados todos los `throw { statusCode, message }` del backend.
  - Reescrito `error-handler.middleware.js` junto con `request-id.middleware.js` (`X-Request-Id`), manejo de `MulterError` (`LIMIT_FILE_SIZE` → `400`), `CORS` (`403`) y ocultamiento de detalles/stack en errores 500.
  - Eliminado registro de emails en texto plano en nivel `info` en `request-logger`, repositorios, servicios y controladores usando `userId` y `logger.maskEmail` (`j***@dominio.com`).
- [x] **Prompt 6 (Refresh Tokens Opacos, Rotación por Familias, Cookie `httpOnly`, Caché de Usuario 60s y Cola 401 en Axios):**
  - Creada migración `back/database/migrations/001-refresh-tokens.sql` (`refresh_tokens`: `id`, `user_id` FK CASCADE, `token_hash` CHAR(64) UNIQUE, `family_id` CHAR(36), `expires_at`, `revoked_at`, `created_at`, `user_agent`, `ip`, `INDEX(user_id)`).
  - Separado criptográficamente el Access Token (`JWT_ACCESS_SECRET`, `typ: 'access'`, payload `{ sub, role }`, `15m`) del Refresh Token (64 bytes aleatorios con `crypto.randomBytes`, hash SHA-256 en BD, enviado en cookie `httpOnly`, `Secure`/`SameSite=None` en prod y `Lax` en dev, `path=/api/auth`, `maxAge=7d`).
  - Implementada rotación en `POST /api/auth/refresh` y revocación completa de la familia (`family_id`) si se reutiliza un token ya revocado.
  - Creados endpoints `POST /api/auth/logout` y `POST /api/auth/logout-all`, y revocación automática de todos los refresh tokens al cambiar contraseña o desactivar un usuario desde admin.
  - Actualizado `auth.middleware.js` para exigir `typ === 'access'`, cargar el usuario desde BD con caché en memoria de 60 s (`is_active` y rol real desde BD).
  - En el frontend (`front/src/services/api.ts`, `AuthContext.tsx`, `ProtectedRoute.tsx`, `SettingsPage.tsx`): `withCredentials: true`, access token solo en memoria, recuperación inicial de sesión vía `/auth/refresh` con loader, cola de refresh único para 401 concurrentes, eliminación de `panda_access_token`/`panda_refresh_token` de `localStorage`, y botón `"Cerrar sesión en todos los dispositivos"`.
- [x] **Prompt 7 (Reglas de Categorías/Gastos, `must_change_password` en Creación por Admin, Whitelist en `adminUpdateUser` y Normalización de Email/Username):**
  - En `category.service.updateCategory`: bloqueada la edición de categorías globales (`user_id IS NULL`) con `403 "No puedes modificar categorías predeterminadas"` salvo rol `admin`; `404` si pertenece a otro usuario; validación de `name` (≤ 50), `color` (hex `#RRGGBB`) e `icon` (≤ 30, `[a-z0-9- ]`); y verificación de duplicados (`409`) al renombrar.
  - En `expense.service.js` y `recurrence.service.js`: verificado al crear o editar gastos que `category_id` sea global o pertenezca a `effectiveUserId` (`400` en caso contrario) y que `payment_method` pertenezca al usuario o sea `"Retiro de ahorros"` (`400` en caso contrario).
  - En `auth.service.adminCreateUser`: eliminada la contraseña fija `'Temporal123!'`; si no se envía contraseña se genera una aleatoria criptográficamente segura de 16 caracteres que cumple `_validatePasswordStrength` y se devuelve una sola vez en la respuesta; validación de fortaleza si el admin envía contraseña.
  - Creada migración `back/database/migrations/002-must-change-password.sql` (`users.must_change_password BOOLEAN NOT NULL DEFAULT FALSE`), activada en `TRUE` al crear usuarios por admin y limpiada a `FALSE` en `changePassword`.
  - Si `must_change_password` es `TRUE`, el login devuelve el flag, el backend bloquea los demás endpoints con `403` (`code: 'PASSWORD_CHANGE_REQUIRED'`) en `auth.middleware.js`, y el frontend (`ForceChangePasswordPage.tsx`, `ProtectedRoute.tsx`, `LoginPage.tsx`, `api.ts`) redirige a `/change-password`.
  - En `adminUpdateUser` (y `toggleUserStatus`/`adminDeleteUser`): lista blanca explícita (`name`, `email`, `username`, `role`, `isActive`), bloqueo de auto-degradación o auto-desactivación del propio admin y bloqueo para impedir que el sistema quede sin ningún `admin` activo.
  - Normalización y validación de `email` (`trim` + `toLowerCase` + regex) y `username` (`trim`, 3–30 caracteres, `[a-zA-Z0-9_.]`) en `register`, `updateProfile`, `adminCreateUser` y `adminUpdateUser`.
- [x] **Prompt 8 (Validación Centralizada con Zod y Verificación Fecha-Mes):**
  - Instalado `zod` en `back/` y creado `back/src/middlewares/validate.middleware.js` (`validate({ body, params, query })`), que responde `400 { success: false, message: 'Datos inválidos', errors: [{ field, message }] }` y reemplaza `req.body`, `req.params` y `req.query` por los datos parseados y normalizados.
  - Creados los esquemas en `back/src/validators/` (`common`, `auth`, `profile`, `year`, `month`, `week`, `income`, `saving`, `expense`, `challenge`, `category`, `payment-method`, `share`, `admin`, `summary`).
  - Aplicado `validate` en las 14 rutas de `back/src/routes/` y eliminadas las validaciones manuales duplicadas en controladores y servicios manteniendo las reglas de negocio.
  - Agregada verificación en `income.service.js`, `expense.service.js` y `recurrence.service.js` para asegurar que la fecha (`YYYY-MM-DD`) del ingreso o gasto pertenezca al año y mes (`month_id`) indicado (`400` en caso contrario).
  - Creado script de prueba `back/src/scripts/test-prompt8.js` (`npm run test:prompt8`).

---

## 🔴 En Progreso / Próximo Paso: Evolución Opcional (Fase 3 Extendida)

- [ ] Almacenamiento externo persistente para avatares (Cloudinary / S3 / Render Persistent Disk) con conversión a WebP (`sharp`).
- [ ] Subdivisión adicional de páginas extensas (`MonthLayoutPage.tsx`, `WeekDetailPage.tsx`) en subcomponentes con CSS Modules y tests de componentes con Vitest + Testing Library.
- [ ] Observabilidad externa (Sentry) y backups cifrados automatizados de MySQL.

---

## 🟡 Backlog

### Nuevo módulo "Mi Negocio & Renta" (diseño aprobado el 2026-12-16; ver decision-log)
- [ ] **Fase A:** CRUD de `clients`, `billing_documents` y `document_payments`, más un script para importar el Excel "Gestión de Servicios Freelance" (2025–2026).
- [ ] **Fase B:** `incomes.income_type`, pago → ingreso automático, gastos reembolsables, `payment_methods.kind` y módulo oculto para `viewer`.
- [ ] **Fase C:** Informe de renta (certificado 220, PILA, bienes y deudas al 31-dic, semáforo de topes en UVT, asistente de 5 pasos, exportación PDF/Excel y checklist). Meta: año gravable 2026, antes de marzo de 2027.
- [ ] **Fase D:** PDF de la cuenta de cobro, recordatorio de PILA y adjuntos de soportes.

- [ ] Integración opcional con Cloudinary / S3 + `sharp` para avatares persistentes entre redeploys en Render Free.
- [ ] Suite de pruebas de componentes en Frontend (Vitest + React Testing Library).
- [ ] Integración con Sentry y workflow programado de backups cifrados de MySQL.

---

## 🐛 Deuda Técnica Pendiente
1. **Avatares en almacenamiento local del contenedor:** La subida ya está blindada por *magic bytes*, límite de 2 MB y cabeceras `CSP sandbox` + `nosniff`, pero en Render Free (sin Persistent Disk) la carpeta `uploads/avatars` se reinicia en cada redeploy hasta conectar un bucket externo o disco persistente.
