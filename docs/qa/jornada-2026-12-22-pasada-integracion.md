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

## 3. Migraciones Prisma acumuladas para `prisma migrate deploy`

1. `20261207100000_counter_sale_receipts` (`TURN-147`)
2. `20261207110000_appointment_payment` (`TURN-148`)
3. `20261207120000_finance_expenses` (`TURN-149`)
4. `20261208120000_add_appointment_notifications` (`TURN-139`)
5. `20261208150000_client_work_notes` (`TURN-140`)
6. `20261209100000_employee_services` (`TURN-140`)
7. `20261222100000_appointment_agreed_price` (`TURN-140` / integración)

---

## 4. Refinamientos de la revisión senior · 23 de diciembre de 2026

> **Commits integrados en `develop`:**
>
> - `cf50b5b` — `fix(TURN-139): cerrar carrera en tránsito de WhatsApp, probar reprogramación por enlace y fechas dinámicas`
> - `43b1a5c` — `refactor(TURN-154): usar @scope para aislar la vista previa sin inflar especificidad`

### Qué se corrigió y verificó exactamente (1:1 con lo ejecutado)

1. **Carrera en tránsito de WhatsApp (`TURN-139`):**
   - `AppointmentsService.reschedule()` ahora limpia `leaseUntil: null`, `processedAt: null`, `deliveryStatus: null` y `attempts: 0` junto al nuevo `dueAt`, invalidando cualquier lease en tránsito (`where: { id: job.id, leaseUntil }` en `AppointmentNotificationsService` pasa a afectar 0 filas).
   - `AppointmentNotificationsService` emite `Idempotency-Key` por horario para recordatorios (`${job.id}:${appointment.date}T${appointment.startTime}`) y mantiene `job.id` para confirmaciones.
   - **Ejecutado en unit tests (`appointment-notifications.service.spec.ts`):** 3 pruebas nuevas con `fetch` retenido mediante Promise diferida mientras corre `reschedule()` — cubriendo resolución `200 OK`, `503` con reintento (`priorAttempts = 0`) y `503` terminal (`priorAttempts = 5`) — comprobando que el recordatorio del nuevo horario permanece pendiente y se entrega luego con el horario actualizado y una `Idempotency-Key` nueva.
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
