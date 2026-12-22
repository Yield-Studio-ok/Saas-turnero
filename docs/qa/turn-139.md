# TURN-139 · Gestión de turnos por WhatsApp

Recepción prepara el mensaje desde el detalle de un turno futuro con teléfono internacional. **Abrir WhatsApp** abre el borrador para que recepción pueda revisarlo y enviarlo. El enlace permite consultar, reprogramar o cancelar ese turno. Vence en 30 días. Los cambios usan la misma transacción y validación de disponibilidad que la agenda.

La reserva puede pedir consentimiento para enviar confirmación y recordatorio. La confirmación se encola al reservar y el recordatorio se programa 24 horas antes. Si una reserva se crea con menos anticipación, recibe una confirmación. Una reprogramación reajusta el recordatorio pendiente. La cola usa PostgreSQL, reintenta con espera creciente y conserva la misma clave de idempotencia para cada aviso.

## Configurar la entrega

Activá `NEXT_PUBLIC_WHATSAPP_AUTOMATION_ENABLED=true` al compilar el sitio cuando exista un puente de entrega. Configurá `WHATSAPP_PUBLIC_WEB_URL` y `WHATSAPP_DELIVERY_URL` en la API. El puente recibe un POST JSON con `kind`, `to`, `recipient`, `business`, `service`, `date`, `startTime` y `manageUrl`. Debe deduplicar por `Idempotency-Key` y devolver 2xx al confirmar la entrega al proveedor. Para un puente externo, usá HTTPS y configurá `WHATSAPP_DELIVERY_TOKEN` como credencial Bearer.

## Pruebas unitarias (CI y local sin PostgreSQL)

Las pruebas unitarias corren siempre en `pnpm --filter @boilerplate/api test` con Prisma y `fetch` mockeados, sin requerir una base externa:

```sh
pnpm --filter @boilerplate/api test appointment-management.service.spec appointment-notifications.service.spec
```

- `apps/api/src/modules/appointments/appointment-management.service.spec.ts`:
  - Preparación de borrador WhatsApp por staff autorizado, normalización de teléfono internacional y rechazo de teléfonos sin código de país o usuarios sin permiso sobre el local.
  - Aislamiento del token firmado al turno y negocio exactos; rechazo de tokens alterados, firmados con otra clave o vencidos (>30 días).
  - Reprogramación fallida por conflicto de agenda (`409`) conserva intactos el horario original y los recordatorios pendientes; reprogramación válida mueve el turno y reajusta el recordatorio a 24 horas antes.
  - Cancelación por enlace idempotente: los reintentos mantienen `status: "cancelled"` y `canManage: false`, no duplican el crédito del cliente ni alteran otros turnos.
- `apps/api/src/modules/appointments/appointment-notifications.service.spec.ts`:
  - Normalización de teléfonos internacionales y encolado al reservar con `whatsappOptIn`: confirmación inmediata y recordatorio 24 horas antes (o al inicio del turno si se reservó con menos anticipación para permitir reajuste posterior).
  - Reclamo concurrente por lease (dos workers en paralelo envían un único intento), reintento tras HTTP 503 con backoff exponencial conservando exactamente la misma cabecera `Idempotency-Key`, y entrega final marcada como `delivered`.
  - Reajuste del recordatorio pendiente al reprogramar, postergación defensiva si el turno se movió más adelante, omisión (`skipped`) si el turno fue cancelado, marcado como `failed` al agotar `maxAttempts` y rechazo de puentes externos no HTTPS.

## Verificar con PostgreSQL aislado (datos sintéticos)

Aplicá las migraciones a un PostgreSQL aislado, generá el cliente Prisma y ejecutá:

```sh
APPOINTMENT_TEST_DATABASE_URL=<url-aislada> pnpm --filter @boilerplate/api test --runInBand appointment-management.postgres.spec
```

La prueba del puente usa un servidor HTTP local simulado. Verifica confirmación, recordatorio, reprogramación y un reintento con la misma clave tras HTTP 503. Las pruebas de gestión verifican alcance, vencimiento del enlace, conflicto y reflejo en la agenda. La entrega a un número real queda pendiente de configurar y verificar con un proveedor de WhatsApp.
