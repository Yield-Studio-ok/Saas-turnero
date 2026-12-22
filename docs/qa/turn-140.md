# TURN-140 · Servicios por profesional y ficha interna de clienta

## 1. Servicios por profesional (`EmployeeService`)

Cada profesional del local puede tener asignaciones explícitas de servicios con duración y precio propios (`customDuration` y `customPrice`, ambos opcionales).

- **Configuración en panel:** desde `/dashboard/empleados`, el dueño o `superadmin` abre **Servicios** en la fila de un profesional para habilitar o deshabilitar prestaciones y definir overrides de duración (5 a 720 min) y precio (`>= 0`). El guardado usa `PUT /employees/:id/services` (con lectura en `GET /employees/:id/services`, `GET /employees/manage`, `GET /employees`, `GET /services`, `GET /services/public` y `GET /businesses/public/:identifier`).
- **Reserva pública y agenda rápida:** `/book/[businessId]` y `NuevoTurnoModal` filtran únicamente los profesionales habilitados para el servicio elegido y muestran/aplican la duración y el precio efectivos.
- **Disponibilidad, creación y reprogramación:** `AppointmentsService` resuelve `customDuration ?? service.duration` y `customPrice ?? service.price` en `getAvailableSlots`, `createAppointment`, `createStaffAppointment`, `getManagedAppointmentSlots` y `reschedule`, rechazando con HTTP 400 cualquier intento de agendar un profesional no habilitado o con una duración distinta a la efectiva.

### Compatibilidad con datos existentes

- Si un servicio **no tiene filas activas** (`isActive = true`) en `employee_services`, sigue disponible para todos los profesionales del local con su duración y precio base del catálogo.
- Si un servicio **sí tiene asignaciones activas**, solo los profesionales con `isActive = true` aparecen en la reserva y pueden ser agendados, aplicando sus overrides configurados o heredando el valor base cuando un override queda vacío (`null`).

### Nota sobre el tiempo de exposición de color

En este alcance, cada servicio ocupa un **bloque continuo único** (`startTime..endTime` igual a `customDuration ?? service.duration`), suficiente para reflejar diferencias de tiempo por profesional (por ejemplo, 90 min para una colorista senior frente a 120 min para otra profesional).

El **tiempo de exposición de color** (cuando la clienta permanece con el producto aplicado mientras la profesional atiende un corte intermedio) **sí requiere una regla y modelado propios** fuera de este ticket: implicaría dividir la duración en etapas (`aplicación` → `exposición/pausa libre` → `lavado/cierre`) y actualizar el motor de disponibilidad y los bloqueos transaccionales para permitir solapamiento controlado únicamente durante la ventana de exposición.

## 2. Ficha interna de clienta y notas de trabajo (`ClientWorkNote`)

Desde el detalle de un turno (`TurnoDetalleModal` → **Ficha interna**), el equipo autorizado del salón puede consultar:

- **Historial de visitas completadas** de esa clienta exclusivamente dentro del mismo local (`businessId`, verificando además que profesional y servicio pertenezcan al mismo `businessId`).
- **Notas internas de trabajo** (por ejemplo, fórmulas de tintura, oxidante, proporciones o técnicas aplicadas), guardadas con autor y fecha en `client_work_notes`.

### Seguridad y aislamiento

- Los endpoints `GET /appointments/:appointmentId/client-record` y `POST /appointments/:appointmentId/client-record/notes` requieren sesión autenticada y rol interno (`owner`, `employee` o `superadmin`). Las cuentas de clientes (`role = "user"`) y usuarios sin sesión reciben HTTP 403/401.
- El acceso se valida a través de `AppointmentsService.getAppointmentById`, garantizando aislamiento estricto por `businessId` (y restringiendo a cada empleado a los turnos de su propia agenda).
- La identidad de la clienta se agrupa por cuenta (`account:<customerAccountId>`), por correo identificable (`email:<email>`), o estrictamente al turno (`appointment:<appointmentId>`) para correos genéricos/temporales.

## 3. Verificación

```sh
pnpm --filter @boilerplate/api prisma:generate
pnpm --filter @boilerplate/api test
pnpm typecheck
```

Pruebas unitarias agregadas/actualizadas:

- `apps/api/src/modules/appointments/client-records.service.spec.ts`
- `apps/api/src/modules/employees/employees.service.spec.ts`
- `apps/api/src/modules/appointments/appointments.service.spec.ts`
- `apps/api/src/modules/businesses/businesses.service.spec.ts`
