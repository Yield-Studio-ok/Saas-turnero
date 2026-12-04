# TURN-138 · Primera reserva del salón

La prueba del 3 y 4 de diciembre de 2026 usó PostgreSQL aislado, datos sintéticos y dos contextos independientes de Playwright. El panel usó el perfil móvil Pixel 7 y la reserva el perfil móvil iPhone 13. Queda pendiente una pasada en celulares físicos.

- El superadmin creó el salón y la cuenta de dueña desde el panel móvil.
- La dueña creó dos profesionales y dos servicios de 30 y 60 minutos. Guardó su disponibilidad de 09:00 a 18:00 con una pausa de 12:00 a 14:00 y copió el enlace de reserva.
- La clienta abrió el enlace sin sesión, eligió un horario, inició sesión y confirmó. La agenda mostró una sola reserva de 10:00 a 10:30 con el servicio y los datos de la clienta.
- La dueña registró un turno manual de 15:00 a 16:00 y canceló la reserva online. Consulté de nuevo la disponibilidad y confirmé que 10:00 volvió a ofrecerse. La pausa y el turno manual siguieron ocupados. PostgreSQL confirmó ambos estados.

El chequeo del detalle encontró un HTTP 500 en la consulta de reseñas de cliente sobre una base creada por migraciones. Agregué la migración de la tabla existente en el esquema Prisma, comprobé que el endpoint volvió a responder HTTP 200 y repetí el SQL sobre una base que ya tenía la tabla.

La evidencia local incluye capturas del alta, equipo, catálogo, disponibilidad, enlace, confirmación, agenda y turno manual.
