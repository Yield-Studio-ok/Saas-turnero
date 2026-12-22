# TURN-142 · Auditoría UI-Slop-Bot (SlopGuard) del Turnero

## 1. Resumen de la auditoría

Se auditaron las tres vistas operativas clave del Turnero en **móvil (360–390px)** y **escritorio (1440px)** aplicando los criterios del **SlopGuard Benchmark v2.0** (`/home/lean/Escritorio/Proyectos/UI-Bot/benchmark/cliches.yaml`) y sus métricas DOM (`src/runner/dom-metrics.ts`, `src/scoring/engine.ts`):

- **Estética Visual (40%)**: `purple-indigo-gradient`, `glassmorphism-overkill` (`backdropFilterCount`), `extreme-rounded` (`border-radius >= 24px` / `extremeRoundedCount`), `gratuitous-shadows`, `neon-void`.
- **Semántica y UX (35%)**: `empty-corporate-buzzwords`, `floating-center-pricing-popular`, `bento-grid-overkill` (widgets falsos/inertes), `canonical-hero-pill` (chispas/píldoras gratuitas junto a H1), `fake-social-proof`, jerarquía y completitud de flujos.
- **Técnica y Accesibilidad (25%)**: `low-contrast-opacity` (contraste WCAG AA 4.5:1 texto normal / 3:1 texto grande y abuso de `opacity-40..60`), `lack-of-real-states` (estados vacíos, carga, error con reintento, overflow en 360px, foco visible de teclado y semántica ARIA/labels).

### Vistas cubiertas

1. **Reserva pública**: `apps/web/app/book/[businessId]/page.tsx` y `apps/web/components/booking/booking-calendar.tsx`
2. **Agenda**: `apps/web/app/dashboard/turnos/page.tsx`, `apps/web/components/turnos/TurnoTimelineGrid.tsx` y `apps/web/components/turnos/TurnoDetalleModal.tsx`
3. **Perfil**: `apps/web/app/dashboard/perfil/page.tsx`

> **Alcance de ediciones de código**: Para minimizar superposición y evitar conflictos de merge con ramas activas de Agenda (`TURN-143`, `TURN-145`, `TURN-153`), las correcciones de código de este cierre se concentraron en `apps/web/app/book/[businessId]/page.tsx`, `apps/web/components/booking/booking-calendar.tsx` y `apps/web/app/dashboard/perfil/page.tsx`. Los hallazgos remanentes de Agenda quedan documentados con ubicación exacta en la sección 2.3.

---

## 2. Hallazgos detectados y corregidos

### 2.1 Correcciones previas en la rama (`94a0de6` y `23fa4d8`)

| Commit    | Archivo                                   | Criterio                    | Hallazgo y corrección aplicada                                                                                                                                                                                                                                                 |
| --------- | ----------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `94a0de6` | `apps/web/app/book/[businessId]/page.tsx` | Overflow móvil / Semántica  | La barra de progreso de 4 pasos usaba `div` con `overflow-x-auto` en móvil. Se migró a `<ol aria-label="Progreso de la reserva">` en `grid-cols-4` en móvil (visible sin scroll horizontal en 360px), `aria-current="step"` y chevrones ocultos en pantallas chicas.           |
| `23fa4d8` | `apps/web/app/book/[businessId]/page.tsx` | Accesibilidad / Legibilidad | Las tarjetas de servicios del Paso 1 eran `<div onClick>` no operables por teclado y truncaban descripciones con `line-clamp-1` y bajo contraste. Se reemplazaron por `<button type="button" aria-pressed>` con `break-words` y contraste `text-slate-600` / `text-slate-300`. |
| `23fa4d8` | `apps/web/app/dashboard/perfil/page.tsx`  | `low-contrast-opacity`      | El subtítulo de cabecera de `PerfilNegocio` usaba `text-gray-500`; se subió a `text-gray-600` para mejorar contraste sobre blanco.                                                                                                                                             |

### 2.2 Nuevos hallazgos corregidos en este cierre

#### Reserva pública (`apps/web/app/book/[businessId]/page.tsx`)

1. **Bloqueo de teclado y lectores de pantalla en Paso 2 (`Profesional`)** — _Técnica / Accesibilidad_
   - **Problema**: Las tarjetas de profesionales seguían usando `<div onClick>` sin foco ni estado semántico, impidiendo completar la reserva solo con teclado.
   - **Solución**: Se convirtieron a `<button type="button" aria-pressed={isSelected}>` con contenido de fraseo válido (`<span>`), `w-full text-left`, anillo `focus-visible` y contraste `text-slate-600`/`text-slate-300` en el rol.
2. **Contraste insuficiente en botones primarios deshabilitados y pasos inactivos** — _`low-contrast-opacity`_
   - **Problema**: Los CTA `Continuar` y `Confirmar Mi Turno` usaban `text-white` sobre `disabled:bg-slate-300` (ratio ~1.48:1, falla WCAG AA). Además, los pasos inactivos (`bg-slate-200 text-slate-500` -> 3.66:1) y etiquetas sobre `bg-slate-50/50` (`text-slate-500` -> 4.46:1) caían bajo 4.5:1.
   - **Solución**: Se definieron estilos deshabilitados accesibles en claro (`disabled:bg-slate-200 disabled:text-slate-600`) y oscuro (`disabled:bg-slate-800 disabled:text-slate-400`), y se ajustaron pasos inactivos y subtítulos a `text-slate-700`/`text-slate-600` (claro) y `text-slate-300` (oscuro). Se agregó `type="button"` y `focus-visible:ring-2` a todos los controles de navegación.
3. **Contenedores con `rounded-3xl` (24px) y badge decorativo `<Sparkles>` junto al H1** — _`extreme-rounded` / `canonical-hero-pill`_
   - **Problema**: Las tarjetas principales usaban `rounded-3xl` (24px, umbral exacto que dispara `extremeRoundedCount` en `dom-metrics.ts`) y un ícono decorativo `Sparkles` en píldora junto al nombre del local.
   - **Solución**: Se bajó el radio a `rounded-2xl` (16px), se ajustó el padding móvil (`px-3`/`p-4 sm:p-8`) para aprovechar mejor 360px y se eliminó la píldora decorativa `Sparkles`.
4. **Foco eliminado en input de teléfono y riesgo de solapamiento con ícono** — _Accesibilidad / Overflow móvil_
   - **Problema**: `#booking-phone` declaraba `focus:outline-none` sin reemplazo de foco visible ni `pr-10` para el ícono `Phone`, provocando superposición con números largos en 360px.
   - **Solución**: Se agregó `pr-10`, anillo `focus:ring-2 focus:ring-blue-500` en teléfono y `<select>` de pago, y `aria-hidden="true"` en íconos decorativos.
5. **Estados de error, confirmación, vacío y resumen en 360px** — _`lack-of-real-states` / `low-contrast-opacity`_
   - **Problema**: `bookingError` en `text-rose-600` sobre fondo oscuro (`bg-slate-900`) quedaba en 3.68:1; los errores de carga/horarios y estados vacíos carecían de jerarquía visual; el resumen del Paso 4 no tenía `gap-3`/`break-words` ni soporte `isDark` en el divisor punteado; y los pies de paso sin `flex-wrap` podían desbordar en 360px.
   - **Solución**: Se encapsularon alertas y estados vacíos/confirmación con contraste AA para modo claro y oscuro, botones `Reintentar` con target táctil claro, filas de resumen con `gap-3 text-right break-words`, divisor condicionado por `isDark`, y pies de paso con `flex-wrap gap-3`.

#### Calendario de reservas (`apps/web/components/booking/booking-calendar.tsx`)

6. **Accesos rápidos `Hoy` / `Mañana` sin feedback visual de selección y riesgo de overflow** — _Semántica y UX_
   - **Problema**: Los botones `Hoy` y `Mañana` actualizaban `aria-pressed` pero no cambiaban su estilo visual al estar seleccionados, y su fila no usaba `flex-wrap`.
   - **Solución**: Se aplicó `style={isSelected ? accent : undefined}` y `border-transparent` cuando el acceso rápido coincide con `value`, y `flex-wrap` en la cabecera.
7. **Opacidad baja (`opacity-35`/`opacity-40`) y ausencia de `focus-visible`** — _`low-contrast-opacity` / Accesibilidad_
   - **Problema**: Los días pasados y el botón de mes anterior dependían de `disabled:opacity-35`/`disabled:opacity-40` (señal directa del cliché `low-contrast-opacity`) y ningún botón del calendario tenía indicador `focus-visible` explícito.
   - **Solución**: Se reemplazó la opacidad difusa por estado deshabilitado nítido (`disabled:cursor-not-allowed`, `disabled:line-through` y tonos legibles `text-slate-600`/`text-slate-400`), se añadió `focus-visible:ring-2` en todos los botones e `aria-hidden="true"` en chevrones.

#### Perfil (`apps/web/app/dashboard/perfil/page.tsx`)

8. **Etiquetas `<label>` sin asociación programática (`htmlFor`/`id`)** — _Accesibilidad_
   - **Problema**: Ningún `<label>` en `EmpleadoPerfil` ni en los bloques básicos/horarios/branding/integraciones de `PerfilNegocio` estaba asociado con `htmlFor`/`id`; además, el título `Tema Visual de la Página` usaba `<label>` para un grupo de botones.
   - **Solución**: Se vincularon todos los campos mediante `htmlFor`/`id` explícitos y se migraron los selectores de tema y color de acento a `role="group"` con `aria-labelledby` y `aria-pressed`.
9. **Colisión y desbordamiento en móvil 360px** — _Overflow móvil / `bento-grid-overkill`_
   - **Problema**: En planes básicos, el badge `Desbloquea con Plan PRO` usaba `absolute top-4 right-4`, pisando el título `"Personalización Avanzada de Marca"` en 360px. La cabecera de `Personalización Estética` no envolvía con `flex-wrap`. La **Vista Previa en Vivo** comprimía logo + texto + botón en una fila horizontal y renderizaba un `<button>Reservar Turno</button>` inerte que simulaba interactividad. Los inputs de Integraciones carecían de `min-w-0` dentro de `flex`, y `EmpleadoPerfil` usaba `p-8` fijo en móvil.
   - **Solución**: Se eliminó el posicionamiento absoluto del badge PRO a favor de un layout `flex-wrap`, se agregó `flex-wrap` a la cabecera, se apiló la vista previa en móvil (`flex-col sm:flex-row`) reemplazando el botón falso por un `<span aria-hidden="true">`, se añadió `min-w-0` y `break-all` donde corresponde, y se ajustó `EmpleadoPerfil` a `p-4 sm:p-8`.
10. **Fallas severas de contraste y targets táctiles chicos** — _`low-contrast-opacity`_
    - **Problema**: El texto auxiliar del email de empleado (`text-gray-400` -> 2.54:1), `"Personalizado:"` en color de acento (`text-gray-400` -> 2.43:1) y el encabezado de vista previa (`text-slate-500` sobre `bg-slate-50` -> 4.46:1) fallaban WCAG AA. Los presets de portada usaban `opacity-60` y medían `28px` de alto (`h-7 w-14`) sin `aria-pressed`. El bloque PRO bloqueado bajaba todo su contenedor a `opacity-80`.
    - **Solución**: Se elevaron los textos a `text-gray-600`/`text-gray-700`/`text-slate-700`, se quitaron `opacity-60`/`opacity-80`, se subieron presets de portada a `h-11 w-16` con `aria-pressed` y `aria-label`, y el selector `type="color"` a `size-11`.
11. **Estados de error/carga/copiado incompletos** — _`lack-of-real-states`_
    - **Problema**: Si fallaba `/businesses/my-profile`, no había botón `Reintentar`. Los toasts de éxito y el estado `Cargando perfil del local...` no tenían `role="status"`. El copiado al portapapeles no manejaba errores ni deshabilitaba el botón si `directLink` estaba vacío. También se corrigió el warning de `oxlint` (`Array#sort` -> `Array#toSorted` en galería).
    - **Solución**: Se agregó estado `profileAttempt` + botón `Reintentar`, `role="status"` + `aria-live="polite"` en confirmaciones, caja de alerta visible en errores, y helper `copyToClipboard` con fallback de error.

### 2.3 Hallazgos auditados en Agenda (trazados para tickets de Agenda sin edición cruzada)

Se auditaron `apps/web/app/dashboard/turnos/page.tsx`, `apps/web/components/turnos/TurnoTimelineGrid.tsx` y `apps/web/components/turnos/TurnoDetalleModal.tsx`. La base actual ya resuelve bien la separación móvil (`md:hidden`) vs escritorio (`md:block`), la región scrolleable por teclado (`tabIndex={0}`), los controles responsive de cabecera (`bb8fca1`) y los textos en español (`1250b1d`). Quedan identificados los siguientes puntos para atender en la línea de Agenda (`TURN-143`/`145`/`153`) sin generar conflictos ahora:

- **`TurnoDetalleModal.tsx:68-75, 147`** (`fake-social-proof` / `lack-of-real-states`): `getClienteDatos` sintetiza teléfono `+54 9 11 5555-1234` y correo `@example.com` cuando `cliente` llega como string, y la fecha cae en el literal `"Hoy, 11 de Septiembre 2026"`. Conviene omitir teléfono/email inexistentes y mostrar `"Fecha sin definir"`.
- **`TurnoDetalleModal.tsx:265-303, 475, 642`** (Overflow móvil 360px): El badge `#${turno.id}` en cabecera no trunca IDs UUID largos; la grilla de 4 tarjetas (`grid-cols-2`) y el footer de 3 botones sin `flex-wrap` pueden apretarse en 360px.
- **`TurnoDetalleModal.tsx:718-828`** (Accesibilidad): En el diálogo "Completar Turno", los `<label>` no tienen `htmlFor`/`id`, las estrellas de calificación carecen de `aria-label`/`aria-pressed`, y `Asistencia` usa `grid-cols-3` para solo 2 opciones.
- **`TurnoTimelineGrid.tsx:100, 115, 155, 180`** (Foco y target móvil): Los botones `Anterior`, `Hoy`, `Siguiente`, días de la semana y `Agendar` carecen de `focus-visible:ring-*` y están ligeramente por debajo de `44px` de alto en móvil.
- **`turnos/page.tsx:176-191, 261`** (Atajos y estado vacío/carga): El listener de atajos (`N`, `W`, `D`) no descarta combinaciones con modificadores (`e.ctrlKey || e.metaKey || e.altKey`), pudiendo interceptar `Ctrl+D`/`Cmd+N`. Además, cuando aún no hay profesionales cargados, el botón `Nuevo Turno` aparece deshabilitado sin explicar el motivo en la interfaz.

---

## 3. Hallazgos descartados (con justificación)

1. **`backdrop-blur-xs` en el fondo del modal `TurnoDetalleModal.tsx:254`** (_`glassmorphism-overkill`_)
   - **Descartado**: El benchmark v2.0 de SlopGuard establece explícitamente como excepción legítima los _"modales flotantes focalizados"_. No hay tarjetas traslúcidas anidadas ni pérdida de contraste sobre el contenido del modal (`bg-white` sólido).
2. **Opción `Púrpura VIP (#8b5cf6)` en el selector de acento de `dashboard/perfil/page.tsx:32` e ícono `indigo-600` en badge de rol** (_`purple-indigo-gradient`_)
   - **Descartado**: No hay gradientes púrpura-índigo forzados ni texto con `bg-clip-text`. `#8b5cf6` es una de seis opciones sólidas que el dueño del salón puede elegir voluntariamente para su marca, y `bookingAccentStyle()` calcula automáticamente el contraste del texto (`#000` o `#fff`) y la tinta (`ink >= 4.5:1`).
3. **`scale-[1.01]` en tarjeta de servicio seleccionada en `book/[businessId]/page.tsx:454`** (_`floating-center-pricing-popular`_)
   - **Descartado**: No es una tabla de precios con columna central inflada ni badge "Most Popular", sino micro-feedback de selección activa del usuario acompañado de borde de acento y check.
4. **Formato de fecha `YYYY-MM-DD` en confirmación y resumen de Paso 4 (`book/[businessId]/page.tsx:393, 751`)**
   - **Descartado**: Es inequívoco y compacto en 360px, y modificarlo ahora no resuelve un bloqueo de comprensión ni accesibilidad y podría alterar expectativas existentes en comprobantes/pruebas.
5. **Gradiente oscuro sobre el banner de portada (`from-black/75 via-black/25 to-transparent`) en `book/[businessId]/page.tsx:299` y `perfil/page.tsx:721`**
   - **Descartado**: Es un velo funcional sutil sobre fotografía sin texto superpuesto directo (el nombre del local está debajo del banner sobre superficie sólida blanca o `slate-900`), por lo que no degrada legibilidad.

---

## 4. Estado de capturas en vivo y comandos `slopguard`

En este worktree aislado no hay servidores locales levantados (`next dev` / API NestJS) ni cuentas autenticadas de prueba sembradas para ejecutar Playwright contra rutas protegidas (`/dashboard/turnos`, `/dashboard/perfil`) ni `GEMINI_API_KEY` configurada para el proveedor de visión de SlopGuard. Por ello, la auditoría se completó por inspección estática exhaustiva del DOM/JSX/CSS contra `cliches.yaml` y `dom-metrics.ts`, más verificación con `tsc --noEmit` y `oxlint` (incluyendo reglas `jsx-a11y`).

### Comandos exactos para ejecutar capturas en vivo con `slopguard`

Una vez levantados backend (`:3001`) y frontend (`:3000`) con un salón de prueba (`<BUSINESS_ID>`) y un archivo `storageState.json` de Playwright para sesión de dueño/empleado:

```bash
# Binario local de UI-Slop-Bot (SlopGuard v0.2.0)
SLOPGUARD="node /home/lean/Escritorio/Proyectos/UI-Bot/dist/cli.js"

# 1. Reserva pública (sin autenticación) — móvil 375px + escritorio 1440px
$SLOPGUARD audit "http://localhost:3000/book/<BUSINESS_ID>" \
  --viewports 375,1440 \
  --provider gemini \
  --threshold 25 \
  --env dev \
  --output ./slopguard-report/book

# 2. Agenda autenticada (requiere storageState.json de dueño o empleado)
$SLOPGUARD audit "http://localhost:3000/dashboard/turnos" \
  --viewports 375,1440 \
  --auth ./storageState.json \
  --provider gemini \
  --threshold 25 \
  --env dev \
  --output ./slopguard-report/turnos

# 3. Perfil autenticado (dueño / empleado)
$SLOPGUARD audit "http://localhost:3000/dashboard/perfil" \
  --viewports 375,1440 \
  --auth ./storageState.json \
  --provider gemini \
  --threshold 25 \
  --env dev \
  --output ./slopguard-report/perfil
```

> Nota: Para verificar el puntaje estricto previo a producción (penalizando mocks como `fake-social-proof`), reemplazar `--env dev` por `--env prod --ci --strict`.
