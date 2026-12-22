# TURN-154 · Tema claro y oscuro para todo el dashboard

## Arquitectura del tema

- **Preferencia única centralizada en el layout del dashboard (`apps/web/app/dashboard/layout.tsx`):**
  - Estado inicial `"light"` en primera visita (sin depender de `prefers-color-scheme`), garantizando tema claro por defecto.
  - Persistencia en `localStorage` bajo la clave `turnero.dashboard.theme` con manejo tolerante a fallos en navegadores privados/restringidos; se mantiene al navegar entre rutas del dashboard y al recargar la página.
  - Atributo `data-dashboard-theme={theme}` aplicado en el contenedor raíz de `DashboardLayout` (envolviendo también `ProtectedRoute` para evitar destellos claros al recargar en modo oscuro).
- **Selector único en el sidebar (`apps/web/components/dashboard-sidebar.tsx`):**
  - Botón accesible (`type="button"`, `aria-label="Tema oscuro"`, `aria-pressed={theme === "dark"}`) con ícono `Sun`/`Moon` y texto `Modo claro` / `Modo oscuro`, visible tanto en el sidebar de escritorio como en el drawer móvil, sin selectores duplicados por pantalla.
- **Paleta y alcance aislado (`apps/web/app/dashboard/dashboard-theme.css`):**
  - Todas las reglas viven dentro de `@media screen` y bajo `[data-dashboard-theme="dark"]`, preservando intactas la landing pública, las reservas públicas (`/book/*`, `/reservar`), los estilos de impresión (`@media print`), la API y Prisma.
  - Paleta oscura de alto contraste (`--dashboard-canvas: #0b1220`, `--dashboard-surface: #111c2e`, `--dashboard-subtle: #18263b`, `--dashboard-raised: #24354e`, `--dashboard-line: #3a4b64`, `--dashboard-title: #eff5ff`, `--dashboard-text: #c6d3e6`, `--dashboard-muted: #a5b6cd`) + `color-scheme: dark` para inputs nativos (`date`, `time`, scrollbars).
  - Especificidad controlada con `:where(...)` en bordes genéricos para conservar acentos semánticos (azul, esmeralda, ámbar, rojo/rosa), estados `hover`/`focus`/`disabled`/`aria-pressed`, `CustomSelect` (`[role="listbox"]`), botones `input[type="file"]::file-selector-button`, anillos (`ring-*`) y gráficos Recharts (ejes, grilla, cursor y tooltips).

## Archivos modificados

- `apps/web/app/dashboard/dashboard-theme.css` (nuevo)
- `apps/web/app/dashboard/layout.tsx`
- `apps/web/components/dashboard-sidebar.tsx`
- `docs/qa/turn-154.md` (nuevo)

## Pantallas, menús y modales verificados

- **Shell y navegación (escritorio y móvil):** `dashboard/layout.tsx` (header, popover de notificaciones, menú de usuario, drawer móvil), `dashboard-sidebar.tsx` (dueño y empleado), `Chatbot.tsx`, `protected-route.tsx`.
- **Agenda:** `dashboard/turnos/page.tsx`, `TurnoTimelineGrid.tsx` (bloques de turnos por estado con borde semántico, grilla horaria sticky, selector día/semana y vista móvil), `TurnoDetalleModal.tsx` (cabecera, banner cancelado, notas, reprogramación, subdiálogos `AlertDialog` de completar visita y cancelar turno), `NuevoTurnoModal.tsx`.
- **Venta de mostrador:** `dashboard/ventas/page.tsx` y `empleado-ventas.tsx` (banner de turno, carrito, botones de método de pago `bg-blue-50/70`, catálogo con ítem seleccionado `bg-blue-50/80`, botón deshabilitado `disabled:bg-slate-300`, tabla de historial y paginación).
- **Finanzas y egresos:** `dashboard/finanzas/page.tsx` (filtros de fecha nativos, tarjetas KPI, `AreaChart` de Recharts y tabla de movimientos) y `gasto-modal.tsx` (modal, inputs, `CustomSelect` y anillo de ícono `ring-rose-50/50`).
- **Catálogo y equipo:** `dashboard/catalogo/page.tsx`, `dashboard/empleados/page.tsx` (tablas con `hover:bg-slate-50/60`, enlaces destructivos `hover:text-rose-800`, toasts, modales de alta/edición y `ConfirmDeleteModal`).
- **Perfil, disponibilidad, reseñas, recompensas, legal y analíticas:** `dashboard/page.tsx` (KPIs y `BarChart`), `dashboard/perfil/page.tsx` (inputs deshabilitados, selector de acento `border-gray-900`, `AccountAvatar`, `ImageUpload` con `::file-selector-button`, enlaces copiables), `dashboard/disponibilidad/page.tsx`, `dashboard/reviews/page.tsx`, `dashboard/recompensas/page.tsx`, `dashboard/legal/page.tsx` y `dashboard/analiticas/page.tsx` (`PaywallModal`).
- **Controles compartidos:** `CustomSelect` (`components/ui/custom-select.tsx`, resaltado por teclado y mouse en `[role="listbox"]`), `AlertDialog` y `ConfirmDeleteModal`.

## Verificación ejecutada

- `pnpm --filter @boilerplate/web typecheck` -> **0 errores**.
- `pnpm exec oxlint apps/web/app/dashboard/layout.tsx apps/web/components/dashboard-sidebar.tsx` -> **0 warnings, 0 errores**.
- `pnpm exec oxfmt --check apps/web/app/dashboard/dashboard-theme.css apps/web/app/dashboard/layout.tsx apps/web/components/dashboard-sidebar.tsx` -> **formato limpio**.
- `pnpm --filter @boilerplate/web build` -> **compilación de producción exitosa (22/22 rutas)**, validando Tailwind/PostCSS sobre `dashboard-theme.css`.
- Auditoría estática de clases Tailwind en todas las pantallas y componentes del dashboard: 100% de fondos claros (`bg-white`, `bg-*-50/100/200/300` con opacidades) y textos oscuros (`text-*-600..950`) cubiertos bajo `[data-dashboard-theme="dark"]`.
