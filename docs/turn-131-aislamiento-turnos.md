# TURN-131 · Aislamiento de turnos

## Diagnóstico

El seed anterior declaraba la cuenta `juan@barberiapremium.com` con rol `employee`, pero creaba los profesionales de demostración sin email. El login local buscaba la relación por email. Juan podía iniciar sesión sin `tenantId` ni `employeeId` y el dashboard sustituía esos campos por `demo-tenant` y `emp1`. La agenda también podía mostrar el primer profesional si el identificador de usuario no coincidía con el identificador profesional.

La lectura anterior de la API era pública y resolvía un negocio desconocido al primer negocio disponible. El hook de agenda conservaba los resultados de consultas previas al cambiar de negocio, profesional o fecha. Esas rutas explican por qué una asignación faltante podía terminar mostrando turnos de otra agenda. El seed anterior no asignaba explícitamente a Juan al Spa. Para atribuir el caso original a un registro persistido haría falta inspeccionar su entorno, que quedó fuera de esta verificación.

## Evidencia sintética antes de corregir

En PostgreSQL local, la cuenta sintética de Juan no coincidía con un profesional. La cuenta del Spa coincidía con `emp-local-premium` de `local-premium`. Los siguientes registros, fabricados para verificar la lectura de datos históricos, existían junto con tres turnos válidos.

| Turno sintético          | Negocio del turno | Negocio del profesional | Negocio del servicio |
| ------------------------ | ----------------- | ----------------------- | -------------------- |
| `fixture-cross-employee` | `local-basic`     | `local-premium`         | `local-basic`        |
| `fixture-cross-service`  | `local-basic`     | `local-basic`           | `local-premium`      |

El seed vincula a Juan con el profesional sintético existente `emp-local-basic` de Barbería Tradicional Basic. Los turnos cruzados de la prueba permanecen en la base aislada como evidencia. La API los excluye de la agenda y del resumen mensual. Los datos del incidente original requieren una revisión de sus relaciones antes de cualquier corrección.

## Contrato de agenda y reservas

- El inicio y la agenda de empleados leen turnos con sesión autenticada. La API verifica en PostgreSQL la asignación profesional y el negocio de cada turno, servicio y profesional.
- La agenda y el resumen del dueño verifican la titularidad del negocio persistida en PostgreSQL.
- La disponibilidad pública cuenta con una consulta que devuelve solamente rangos de tiempo ocupados. La agenda y las operaciones por ID requieren autorización de personal.
- Las reservas verifican el ID de negocio y que el servicio activo y el profesional pertenezcan a ese negocio. Un rechazo deja intactos los turnos, servicios y profesionales. La creación desde la agenda limita al empleado a su propio calendario.

## Verificación

La verificación usa una base PostgreSQL aislada. El fixture incluye un turno de Juan, uno de otro profesional de Barbería, uno del Spa y los dos registros cruzados de la tabla. Los resultados esperados son uno para Juan, dos para el dueño de Barbería y uno para el dueño del Spa. La comprobación de reservas inválidas compara los conteos de turnos, servicios y profesionales antes y después.
