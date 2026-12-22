# TURN-148 · Reseñas de visitas realizadas y registro de medio de pago

## Resumen de cambios

- **Medio de pago presencial (reserva y cierre):**
  - Migración Prisma (`20261207100000_appointment_payment_and_completion`) agrega `expectedPaymentMethod`, `actualPaymentMethod` y `completedAt` en `Appointment`.
  - En la reserva pública (`apps/web/app/book/[businessId]/page.tsx`) se permite elegir `cash` (Efectivo), `card` (Tarjeta) o `transfer` (Transferencia) con aviso explícito de pago en el local.
  - Al cerrar el turno en `TurnoDetalleModal.tsx` y `AppointmentsService.completeAppointment`, se registra el `actualPaymentMethod` real (sobrescribiendo el anticipado si el cliente paga con otro medio) y se bloquea completar visitas futuras con `appointmentHasEnded` (`salon-clock.ts`).
- **Reseñas solo tras visitas completadas (incluido Plan Básico):**
  - Tanto `POST /reviews` como `POST /reviews/appointment` pasan por `ReviewsService.create`, exigiendo `appointmentId`, titularidad de cuenta, estado completado, horario ya finalizado y ausencia de reseña previa (`SELECT ... FOR UPDATE`), otorgando el extra de puntos una única vez.
  - `GET /reviews/eligible` y `apps/web/app/review/page.tsx` excluyen turnos futuros, cancelados o ya reseñados.
  - Se removió el paywall de plan `PRO` en `apps/web/app/dashboard/reviews/page.tsx` para habilitar el módulo de reseñas también en plan **Básico**, eliminando el fallback a reseñas mock cuando la API responde vacío.

## Verificación

- `pnpm --filter @boilerplate/api test -- reviews appointments` (tests unitarios de `ReviewsService`, `ReviewsController` y `AppointmentsService`: rechaza sin `appointmentId`, turnos futuros, cancelados, ajenos y duplicados; verifica registro de `actualPaymentMethod` distinto al esperado y bloqueo de cierre anticipado).
- `pnpm typecheck` en API y Web con 0 errores.
