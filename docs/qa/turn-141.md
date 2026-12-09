# TURN-141 · Liberación de horarios por cancelación

La decisión del piloto es avanzar con la cancelación desde el enlace de gestión. Las señas y la lista de espera quedan fuera de este alcance.

La prueba de integración de TURN-139 abrió un enlace firmado con reservas sintéticas en un PostgreSQL aislado. El cliente reprogramó el turno y lo canceló dos veces mediante el mismo enlace. La disponibilidad pública volvió a ofrecer únicamente el intervalo cancelado. La agenda de recepción conservó las otras reservas como confirmadas y mostró el turno gestionado como cancelado. El reintento aplicó una sola vez el crédito existente del cliente.

La verificación está en `apps/api/src/modules/appointments/appointment-management.postgres.spec.ts`.
