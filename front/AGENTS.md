# 🌸 Frontend (`front/`) — Contexto y Reglas para el Agente

> **Regla de mantenimiento:** Cualquier cambio en rutas de React, servicios HTTP, tipos o vistas dentro de `front/` **debe** reflejarse en este archivo y en [`.agents/skills/progress-tracker/SKILL.md`](../.agents/skills/progress-tracker/SKILL.md).

---

## 1. Estructura de Directorios

```text
front/
├── index.html                           # HTML raíz de Vite (fuentes Caveat/Comfortaa + FontAwesome)
├── vite.config.ts                       # Puerto 4200, alias @ -> ./src, proxy /api y /uploads -> localhost:3000 y manualChunks
├── nginx.conf                           # Configuración SPA segura para contenedor standalone de Nginx (puerto 8080)
├── Dockerfile                           # Multi-etapa (build con Vite -> nginx-unprivileged alpine)
└── src/
    ├── main.tsx                         # Punto de montaje React 18
    ├── App.tsx                          # BrowserRouter + AuthProvider + ToastProvider + Rutas con React.lazy / Suspense
    ├── index.css                        # Sistema de diseño principal (Glassmorphism Panda, variables CSS)
    ├── config/
    │   └── environment.ts               # Exporta API_BASE_URL (default '/api') desde import.meta.env.VITE_API_URL
    ├── context/
    │   ├── AuthContext.tsx              # Sesión global, selector ?viewAs= para viewer/admin, flag canEdit/isReadOnly
    │   └── ToastContext.tsx             # Notificaciones emergentes (success, error, warning, info)
    ├── components/
    │   ├── PaymentMethodSelect.tsx      # Selector reutilizable de medios de pago
    │   └── common/
    │       ├── CategoryIcon.tsx         # Renderizador universal compatible con emojis y clases legacy fa-*
    │       ├── Navbar.tsx               # Barra superior, selector de propietario (?viewAs=) y campana reactiva
    │       ├── NotificationsModal.tsx   # Modal accesible de gastos presupuestados pendientes/vencidos
    │       ├── RecurrenceScopeModal.tsx # Selector accesible con teclado de alcance ('single' | 'future' | 'all')
    │       ├── ProtectedRoute.tsx       # Guardia de navegación por autenticación y rol
    │       ├── ModalPortal.tsx          # Portal React con bloqueo de scroll y pila de cierre con tecla Escape
    │       └── ChineseDecoration.tsx    # Decoración visual temática
    ├── pages/
    │   ├── auth/                        # LoginPage.tsx, RegisterPage.tsx, ForceChangePasswordPage.tsx
    │   ├── landing/                     # LandingPage.tsx (inicio, accesos directos al día/semana/mes actual)
    │   ├── years/                       # YearListPage.tsx, YearDashboardPage.tsx (gráficos Chart.js)
    │   ├── months/                      # MonthLayoutPage.tsx (tabs: Calendario, Ingresos & Ahorro, Resumen, Retos)
    │   ├── weeks/                       # WeekDetailPage.tsx (presupuesto vs real semanal + gastos extra)
    │   ├── settings/                    # SettingsPage.tsx (perfil, contraseña, avatar, categorías con emojis, medios de pago)
    │   ├── share/                       # ShareManagementPage.tsx (compartir finanzas y selector para viewers)
    │   └── admin/                       # UserManagementPage.tsx (CRUD administrativo de usuarios)
    ├── services/
    │   ├── api.ts                       # Instancia Axios (withCredentials, X-Requested-With, inyección ?viewAs=, cola 401)
    │   ├── api.service.ts               # Cliente tipado de negocio (años, meses, semanas, gastos, ingresos, retos, resumen)
    │   └── auth.service.ts              # Cliente tipado de autenticación, perfil, admin (/admin/users) y share (/share/*)
    ├── types/
    │   └── index.ts                     # Interfaces TypeScript de todas las entidades y DTOs
    └── utils/
        └── formatters.ts                # formatCurrency (COP), toSafeNumber, getBogotaTodayISO y evento de campana
```

---

## 2. Reglas Obligatorias del Frontend

1. **Cliente HTTP único (`src/services/api.ts`):**
   - Todas las llamadas al backend deben realizarse a través de la instancia `api` (o mediante los métodos tipados en `ApiService` / `AuthService`), nunca con `fetch` directo ni `axios` crudo, para garantizar la inyección del token JWT, la cabecera anti-CSRF `X-Requested-With`, el parámetro `?viewAs=` y el manejo de expiración (`401`).
2. **Tipado estricto (`src/types/index.ts`):**
   - Toda nueva respuesta o payload del backend debe tener su interfaz en `src/types/index.ts`. `noUnusedLocals` está activado en `tsconfig.json`.
   - En gastos presupuestados, `real_amount === null` representa *Pendiente de pago*, mientras `real_amount === 0` representa un gasto resuelto en `$ 0`.
3. **Permisos y Modo Solo Lectura (`canEdit` / `isReadOnly`):**
   - Usar `const { canEdit } = useAuth();` en cualquier vista que permita crear, editar o eliminar registros para ocultar/deshabilitar controles cuando un usuario `viewer` (o un `admin` en modo `?viewAs=`) esté inspeccionando datos.
4. **Formato de Moneda, Fechas e Iconos:**
   - Usar siempre `formatCurrency(valor)` y `getBogotaTodayISO()` de `src/utils/formatters.ts`.
   - Renderizar iconos de categorías mediante `<CategoryIcon icon={cat.icon} />` para soportar tanto emojis como identificadores FontAwesome heredados.
5. **Modales y Notificaciones:**
   - Renderizar modales dentro de `<ModalPortal isOpen={...} onClose={...}>` con `role="dialog"` y `aria-modal="true"` para habilitar cierre accesible con `Escape`.

---

## 3. Comandos Útiles

```bash
cd front
npm run dev       # Servidor de desarrollo Vite en http://localhost:4200
npm run build     # Typecheck estricto (tsc -b) + empaquetado de producción con code-splitting en front/dist
npm run preview   # Vista previa local del build de producción
```
