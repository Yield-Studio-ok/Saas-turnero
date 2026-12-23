# Pasada de Integración del Coordinador · 22 de diciembre de 2026

> **Rama integrada:** `develop`
> **Commits de esta pasada:**
>
> - `ba08144` — `docs: incorporar pasada de integración del coordinador y DoD estricto en orquestador.md`
> - `08ca9f0` — `fix(TURN-140): congelar precio pactado y respetar duración reservada al reprogramar`
> - `e26cb35` — `fix(TURN-154): aislar vista previa pública del tema oscuro del dashboard`
> - `7752681` — `fix(TURN-148): alinear fixtures de suites PostgreSQL con reglas de cierre y horarios`

---

## 1. Recorridos cross-ticket verificados sobre `develop` integrado

| #   | Recorrido cruzado                                                                                                                                                                    | Tickets                              | Estado de implementación                                                                                                                                                                                                                         | Evidencia automatizada (entorno local)                                                                                                                                                         | Validación viva pendiente                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Reservar con tarifa/duración por profesional → cambiar tarifa/duración en `EmployeeService` → consultar agenda → reprogramar desde recepción y enlace público → cancelar y acreditar | `TURN-139` × `TURN-140`              | Integrado en `develop` (`08ca9f0`). Persiste `agreedPrice` en `Appointment` (migración `20261222100000_appointment_agreed_price`) y preserva `bookedDuration` al reprogramar.                                                                    | `appointments.service.spec.ts` (suite `Cross-ticket integration: TURN-139 x TURN-140`, 5 pasos PASS) + `appointment-management.service.spec.ts` + `appointment-notifications.service.spec.ts`. | Ejecutar `appointment-management.postgres.spec.ts` contra PostgreSQL migrado y probar entrega real al puente WhatsApp (`WHATSAPP_DELIVERY_URL`). |
| 2   | Vender última unidad de stock en carrito multi-ítem y carrera concurrente                                                                                                            | `TURN-146` × `TURN-147`              | Integrado en `develop` (`37029ae`). Precios server-side y descuento atómico `stock >= quantity` dentro de `$transaction`.                                                                                                                        | `products.service.spec.ts` (carrito multi-ítem, stock insuficiente con rollback, carrera por última unidad y bloqueo de empleado) PASS.                                                        | Verificación de bloqueo concurrente real bajo PostgreSQL vivo en entorno de staging.                                                             |
| 3   | Cerrar visita finalizada con medio real → acreditar puntos → habilitar reseña (incluido Plan Básico)                                                                                 | `TURN-137` × `TURN-148` × `TURN-149` | Integrado en `develop` (`37029ae`, `7752681`). Fixture de `rewards.postgres.spec.ts` separado en `pastDate` (`2026-01-05`) para cierre/reseña y `futureDate` (`2027-01-04`) para canjes.                                                         | `reviews.service.spec.ts`, `reviews.controller.spec.ts`, `appointments.service.spec.ts`, `finance.service.spec.ts` PASS + compilación estricta `tsc --noEmit` de `rewards.postgres.spec.ts`.   | Ejecutar `rewards.postgres.spec.ts` con `REWARDS_TEST_DATABASE_URL` contra PostgreSQL migrado.                                                   |
| 4   | Tema oscuro en dashboard sin alterar Vista Previa de reserva pública configurada en claro                                                                                            | `TURN-152` × `TURN-154` × `TURN-145` | Integrado en `develop` (`e26cb35`). Contenedor de preview aislado con `data-dashboard-theme-isolate="true"` y `colorScheme` explícito; toda regla descendiente de `[data-dashboard-theme="dark"]` en `dashboard-theme.css` excluye ese subárbol. | `node --test apps/web/app/dashboard/dashboard-theme.test.mjs` (2/2 PASS), `agenda-day.test.mjs` (4/4 PASS), LightningCSS + `@tailwindcss/postcss` (0 errores), `pnpm typecheck` (0 errores).   | Smoke test visual en navegador móvil (360/390px) y auditoría en vivo con `slopguard audit` (`TURN-142` / `TURN-145`).                            |

---

## 2. Separación estricta de estado vs evidencia

- **Integrado y verificado automáticamente en `develop`:**
  - `pnpm --filter @boilerplate/api prisma:generate` → OK (7 migraciones acumuladas).
  - `pnpm --filter @boilerplate/api test` → **16/16 suites unitarias PASS (129/129 tests, 0 fallos)**.
  - `node --test apps/web/lib/agenda-day.test.mjs apps/web/app/dashboard/dashboard-theme.test.mjs` → **6/6 PASS**.
  - `pnpm typecheck` (`@boilerplate/api` + `@boilerplate/web`) → **0 errores**.
  - `pnpm --filter @boilerplate/api build` (`nest build`) → **OK**.
- **Pendiente de verificación en entorno vivo (motivo por el cual `TURN-139`, `TURN-142` y `TURN-145` vuelven a `In Progress` en Plane):**
  1. `TURN-139`: prueba real con `APPOINTMENT_TEST_DATABASE_URL` + entrega real contra proveedor WhatsApp (`WHATSAPP_DELIVERY_URL`, `WHATSAPP_DELIVERY_TOKEN`).
  2. `TURN-142`: corrida en vivo de `slopguard audit` con capturas antes/después en móvil y escritorio sobre reserva pública, agenda y perfil.
  3. `TURN-145`: comprobación visual interactiva en navegador a 360px/390px (incluyendo modo oscuro + vista previa pública).
  4. `rewards.postgres.spec.ts`: corrida en vivo con `REWARDS_TEST_DATABASE_URL` tras `prisma migrate deploy`.

---

## 3. Migraciones Prisma en el repositorio (17 totales · 8 nuevas desde Sprint 9)

> Nota: `prisma:generate` únicamente genera el cliente TypeScript y **no** demuestra que las migraciones sean aplicables; la aplicabilidad sobre PostgreSQL se valida con `prisma migrate deploy` (verificada independientemente 17/17 en Sección 6).

Últimas 8 migraciones incorporadas en esta tanda (sobre las 9 previas, total **17** en `apps/api/prisma/migrations/`):

1. `20261207100000_counter_sale_receipts` (`TURN-147`)
2. `20261207110000_appointment_payment` (`TURN-148`)
3. `20261207120000_finance_expenses` (`TURN-149`)
4. `20261208120000_add_appointment_notifications` (`TURN-139`)
5. `20261208150000_client_work_notes` (`TURN-140`)
6. `20261209100000_employee_services` (`TURN-140`)
7. `20261222100000_appointment_agreed_price` (`TURN-140` / integración)
8. `20261223100000_notification_generation` (`TURN-139` — columna `generation` en `AppointmentNotification`)

---

## 4. Refinamientos de la revisión senior · 23 de diciembre de 2026 (Ronda 1)

> **Commits integrados en `develop`:**
>
> - `cf50b5b` — `fix(TURN-139): cerrar carrera en tránsito de WhatsApp, probar reprogramación por enlace y fechas dinámicas`
> - `43b1a5c` — `refactor(TURN-154): usar @scope para aislar la vista previa sin inflar especificidad`

### Qué se corrigió y verificó exactamente (1:1 con lo ejecutado en Ronda 1)

1. **Carrera en tránsito de WhatsApp (`TURN-139`):**
   - `AppointmentsService.reschedule()` limpia `leaseUntil: null`, `processedAt: null`, `deliveryStatus: null` y `attempts: 0` junto al nuevo `dueAt`, invalidando cualquier lease en tránsito (`where: { id: job.id, leaseUntil }` en `AppointmentNotificationsService` pasa a afectar 0 filas).
   - **Nota de precisión sobre lo ejecutado en `cf50b5b`:** en esa ronda, las 3 pruebas de carrera (`200 OK`, `503` reintentable y `503` terminal) comprobaron la conservación del estado pendiente en los tres casos, pero solo el escenario `200 OK` ejecutó además la segunda entrega con nueva clave; los dos `503` terminaban comprobando el estado pendiente. Esto quedó corregido y parametrizado en Ronda 2 (`de76ed5`, Sección 5).
2. **Mutación real de reprogramación por enlace público (`TURN-139` × `TURN-140`):**
   - **Ejecutado en unit tests (`appointments.service.spec.ts`):** tras cambiar `EmployeeService` de 60 min/$15.000 a 90 min/$25.000, el test ahora ejecuta `service.reschedule(...)` tanto como `owner` como con el actor del enlace firmado `{ appointmentId, businessId }`, comprobando rechazo `400` con 90 min y reprogramación exitosa con 60 min conservando `agreedPrice: 15000`.
3. **Aislamiento de Vista Previa sin inflación de especificidad (`TURN-152` × `TURN-154`):**
   - `apps/web/app/dashboard/dashboard-theme.css` reemplazó las exclusiones `:not(...)` repetidas por un bloque único `@scope ([data-dashboard-theme="dark"]) to ([data-dashboard-theme-isolate])` dentro de `@media screen` (con `:where(:not(:scope))` en el selector de superficies para conservar `--dashboard-canvas` en el contenedor raíz de `layout.tsx`).
   - **Ejecutado en pruebas automatizadas (`dashboard-theme.test.mjs`, 3/3 PASS):** valida atributo `data-dashboard-theme-isolate="true"` y `colorScheme` en `perfil/page.tsx`, estructura `@scope` sin reglas descendientes fugadas ni `:not(...)` repetidos, y compilación estricta con LightningCSS (`errorRecovery: false`).
   - **Sigue pendiente en entorno vivo:** inspección visual en navegador real de un dashboard en modo oscuro renderizando una vista previa de reserva en tema claro.
4. **Fixture dinámico en `rewards.postgres.spec.ts`:**
   - Reemplazadas las fechas fijas `"2026-01-05"` / `"2027-01-04"` por `mondayOffset(-2)` y `mondayOffset(2)` relativos a `new Date()` en UTC, con asserts `bookingDayOfWeek === 1`.
   - **Ejecutado en local:** compilación estricta `tsc --noEmit` (0 errores). La ejecución en vivo contra PostgreSQL queda pendiente de corrida con `REWARDS_TEST_DATABASE_URL` y `APPOINTMENT_TEST_DATABASE_URL` en esta máquina.

### Resumen de verificación en `develop` (`43b1a5c`)

- `pnpm --filter @boilerplate/api test`: **16/16 suites unitarias PASS (132/132 tests; 2 suites Postgres skipped sin DB local)**.
- `node --test apps/web/lib/agenda-day.test.mjs apps/web/app/dashboard/dashboard-theme.test.mjs`: **7/7 PASS**.
- `pnpm typecheck` (`api` + `web`) y `pnpm --filter @boilerplate/api build`: **0 errores**.
- **Pendientes en vivo (sin cambios en Plane — siguen en `In Progress`):** `TURN-139` (proveedor real de WhatsApp + corrida Postgres con el nuevo `Idempotency-Key`), `TURN-142` (`slopguard audit` en navegador móvil/escritorio) y `TURN-145` (verificación visual en navegador móvil 360/390px y contraste renderizado de preview clara dentro de dashboard oscuro).

---

## 5. Cierre de hallazgos P1/P2 de la revisión senior · 23 de diciembre de 2026 (Ronda 2)

> **Commits integrados en `develop`:**
>
> - `de76ed5` — `fix(TURN-139): validar lease antes de enviar y versionar recordatorios por generación`
> - `bc9d40d` — `test(TURN-154): detectar fugas fuera de @scope y verificar estilos computados en Chromium`

### Qué se corrigió y verificó exactamente (1:1 con lo ejecutado)

1. **P1 — Carrera previa al envío y versionado por generación (`TURN-139`):**
   - `AppointmentNotificationsService.deliverPending()` valida la propiedad del lease (`findFirst({ where: { id: job.id, leaseUntil } })`) antes de llamar al puente externo y abandona el envío si `reschedule()` invalidó el lease. Si el cierre `delivered` devuelve `count === 0`, registra `logger.warn` (ventana residual documentada en 1 línea).
   - Nueva columna `generation Int @default(0)` en `AppointmentNotification` (migración `20261223100000_notification_generation`). `AppointmentsService.reschedule()` omite el reinicio cuando `(date, startTime, endTime)` no cambia e incrementa `generation` cuando sí cambia. Los recordatorios emiten `Idempotency-Key: ${job.id}:g${notification.generation}`.
   - **Ejecutado en `appointment-notifications.service.spec.ts` bajo un único reloj controlado (`jest.useFakeTimers().setSystemTime`):**
     - Carrera previa al envío (`claim` → `reschedule()` → `findFirst`): 0 envíos con lease perdido y entrega posterior del nuevo horario con `:g1`.
     - Carrera en tránsito parametrizada con `it.each` para `200 OK`, `503` reintentable y `503` terminal: **los 3 escenarios** comprueban la conservación del estado pendiente **y** ejecutan la segunda entrega validando contenido, horario actualizado, nueva clave `:g1` y estado final `delivered`.
     - Versionado por generación: `A → B → C` (3 entregas `:g0`, `:g1`, `:g2`) y `A → B → A` (clave nueva `:g2` sin colisión con `:g0`).
     - Guardado del mismo horario (no-op sin incrementar `generation`) y escenario `< 24 h` post-entrega documentando el comportamiento actual (`skipped` al llegar `start <= now`).
   - **Propuesta de política de reprogramación (pendiente de aprobación antes de ampliar funcionalidad, detalle en `docs/qa/turn-139.md`):** crear tipo dedicado `reschedule` inmediato (`dueAt = now`, `Idempotency-Key: ${appointmentId}:reschedule:g${generation}`) para turnos con `whatsappOptIn` al cambiar horario, manteniendo `reminder` a 24 h solo si faltan `>= 24 h` y omitiéndolo si faltan `< 24 h`.
2. **P2 — Endurecimiento de pruebas CSS `@scope`, `lightningcss` y estilos computados en Chromium (`TURN-152` × `TURN-154`):**
   - `lightningcss` (`1.32.0`) declarado como `devDependency` directa en `apps/web/package.json` (`pnpm-lock.yaml` actualizado).
   - `apps/web/app/dashboard/dashboard-theme.test.mjs` recorre el AST real de `lightningcss` exigiendo que toda regla de estilo viva dentro de `@media screen { @scope ([data-dashboard-theme="dark"]) to ([data-dashboard-theme-isolate]) { ... } }` e incluye 2 casos negativos (regla `.bg-white` en raíz y regla fuera de `@scope` dentro de `@media screen`).
   - `apps/web/app/dashboard/dashboard-theme.browser.test.mjs` ejecuta Chromium `156.0.8078.4` (`getComputedStyle`) sobre un documento HTML aislado con utilidades Tailwind mínimas simuladas y el archivo real `apps/web/app/dashboard/dashboard-theme.css`, comprobando que `#dash` renderiza fondo/texto oscuros mientras `#preview` (`data-dashboard-theme-isolate="true"`) y `#outside` conservan fondo blanco y texto oscuro. **Alcance exacto:** verifica el motor CSS `@scope` real en Chromium; **no** reemplaza la inspección visual interactiva de la app Next.js completa en móvil (`TURN-145` / `TURN-142`).

### Evidencia ejecutada sobre `develop` unificado (`bc9d40d`)

- `pnpm --filter @boilerplate/api prisma:generate`: **OK** (generación de cliente TypeScript; no valida aplicabilidad SQL).
- `pnpm --filter @boilerplate/api test`: **16/16 suites unitarias PASS (137/137 tests; 2 suites Postgres / 4 tests skipped sin DB local)**.
- `node --test apps/web/lib/agenda-day.test.mjs apps/web/app/dashboard/dashboard-theme.test.mjs apps/web/app/dashboard/dashboard-theme.browser.test.mjs`: **8/8 PASS** (incluyendo Chromium `156.0.8078.4` en documento aislado).
- `pnpm typecheck` (`@boilerplate/api` + `@boilerplate/web`): **0 errores**.
- `tsc --noEmit` estricto (`--strictPropertyInitialization false`) sobre `appointment-management.postgres.spec.ts` y `rewards.postgres.spec.ts`: **0 errores**.
- `pnpm --filter @boilerplate/api build` (`nest build`): **OK**.
- `pnpm --filter @boilerplate/web build` (`next build --webpack`): **OK** (23/23 páginas estáticas, 0 errores).

---

## 6. Refinamientos finales P2/P3 y validación independiente PostgreSQL · 23 de diciembre de 2026 (Ronda 3)

### Validación independiente ejecutada sobre `develop` (`aab6f62`)

- **Migraciones desde PostgreSQL vacío (`prisma migrate deploy`):** **17/17 PASS**.
- **Integración PostgreSQL (`appointment-management.postgres.spec.ts` + `rewards.postgres.spec.ts`):** **4/4 PASS**.
- **Unitarias API:** **137/137 PASS** · **Agenda/CSS/Chromium aislado:** **8/8 PASS** · **Typecheck API/Web:** **0 errores**.

### Refinamientos incorporados en Ronda 3

1. **P2 — Test de regresión de pérdida de lease verificado por mutación (`TURN-139`):**
   - El test en `appointment-notifications.service.spec.ts` ahora adelanta el turno en el mismo día (`12:00 → 11:00`), donde `reminderAt <= jobNow`, evitando que la guarda de postergación oculte una ausencia de validación de `leaseUntil`.
   - Verificado por mutación temporal: con `findFirst({ where: { id: job.id } })` **falla** (`Expected 0 calls, Received 1`); con `where: { id: job.id, leaseUntil }` **pasa**.
2. **P2 — Reloj por trabajo en lotes lentos dentro de `deliverPending()` (`TURN-139`):**
   - `deliverPending()` evalúa `jobNow = new Date()` por cada trabajo del lote (y `settledAt = new Date()` al cerrar/reintentar) en lugar del `now` inicial del lote.
   - Nueva prueba simulando un puente lento (+6 s en el trabajo 1): el trabajo 2 (cuyo turno ya empezó) se marca `skipped` sin invocar `fetch`. También verificado por mutación temporal (`jobNow = now` hace que el test falle con 2 llamadas a `fetch`).
3. **P2 — Transición de claves de idempotencia (`TURN-139`):**
   - Documentada en `docs/qa/turn-139.md` la condición de despliegue con cola `AppointmentNotification` vacía antes de aplicar `20261223100000_notification_generation` (al no existir tráfico real en producción).
4. **P2 — Portabilidad y fallo explícito en prueba de navegador (`TURN-154`):**
   - Eliminada la ruta absoluta a `UI-Bot`; `playwright-core` declarado como `devDependency` directa en `apps/web/package.json`.
   - Si falta Chromium al ejecutar `dashboard-theme.browser.test.mjs`, la prueba **falla explícitamente** (`AssertionError`) en lugar de omitirse silenciosamente. Verificado tanto en verde (Chromium `156.0.8078.4`) como en rojo (`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/nonexistent`).
5. **P3 — Metodología en `orquestador.md` y cierre de documentación:**
   - Corregido el recuento total de migraciones (**17 totales**, 8 desde Sprint 9) y la referencia al método real `deliverPending()`.
   - Incorporadas en `orquestador.md` las reglas de prueba de mutación obligatoria, precisión 1:1 en documentación y fallo explícito sin rutas personales.

### Pendientes reales en entorno vivo (pasan a la siguiente fase de auditoría funcional)

1. `TURN-139`: entrega contra proveedor real de WhatsApp (`WHATSAPP_DELIVERY_URL` / `WHATSAPP_DELIVERY_TOKEN`) + implementación en próximo ticket de la política funcional aprobada de reprogramación/cancelación.
2. `TURN-142` y `TURN-145`: auditoría funcional E2E por roles (Cliente, Dueño/Recepción, Empleado, Superadmin) en navegador móvil (360/390px) y escritorio sobre la app Next.js completa + `slopguard audit`.
