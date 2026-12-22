# TURN-141 · Decisión de producto: señas, lista de espera o liberación inmediata

## Decisión adoptada para el piloto

La decisión para el piloto es avanzar únicamente con la **liberación inmediata de horarios mediante el enlace firmado de cancelación** (entregado en TURN-139). Tanto las **señas** como la **lista de espera** quedan fuera de este alcance inicial hasta recolectar evidencia operativa real de los salones participantes.

Esta decisión minimiza la fricción para reservar durante el arranque del piloto, elimina dependencias de cobro/reembolsos o colas de aviso en cascada y permite medir con datos concretos si el dolor predominante de los salones es **perder bloques largos por ausencias** (señas) o **no reocupar huecos con demanda insatisfecha** (lista de espera).

## Matriz comparativa

| Dimensión                           | Liberación inmediata por enlace (Piloto)                                                   | Señas / depósito previo (Proteger turnos largos)                                                          | Lista de espera (Recuperar huecos)                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Objetivo principal**              | Devolver el horario exacto a la agenda pública apenas el cliente cancela.                  | Reducir ausencias (`no-show`) y cancelaciones tardías en servicios largos y de alto valor.                | Cubrir huecos liberados cuando la agenda tiene demanda excedente.                                                                        |
| **Impacto esperado**                | Recuperación pasiva de huecos con margen y menos carga manual en recepción.                | Protección directa de ingresos en bloques de 90+ min difíciles de reponer sobre la hora.                  | Mayor ocupación en franjas pico al avisar de forma proactiva a clientes interesados.                                                     |
| **Fricción para el cliente**        | Mínima: un enlace firmado sin login para reprogramar o cancelar.                           | Media-alta: requiere pago anticipado y reglas claras de reembolso o reprogramación.                       | Baja-media: anotarse por fecha/franja y confirmar rápido cuando aparece un lugar.                                                        |
| **Complejidad técnica y operativa** | Baja (ya integrada con la transacción de disponibilidad de TURN-132 y enlace de TURN-139). | Alta: pasarela o validación de transferencia, vencimiento de reserva impaga, devoluciones y conciliación. | Media: gestión de preferencias (servicio/profesional/franja), disparo ante cancelación, expiración de ofertas y control de concurrencia. |
| **Riesgo principal**                | No frena ausencias sin aviso ni cancelaciones sobre la hora en trabajos largos.            | Caída de conversión en reservas online si se exige para servicios cortos o clientes nuevos.               | Baja utilidad si el salón no opera cerca de capacidad llena o si las cancelaciones llegan demasiado tarde.                               |
| **Cuándo priorizarla**              | Siempre como base operativa del piloto.                                                    | Cuando las ausencias o cancelaciones tardías en trabajos largos generan la mayor pérdida semanal.         | Cuando hay alta demanda sin cupo y los huecos liberados con margen quedan vacíos por falta de aviso.                                     |

## Criterios de registro de incidencias por salón

Durante el piloto (ventana sugerida de **2 a 4 semanas operativas** o al menos **40 turnos por salón**), cada salón debe registrar sus incidencias diferenciando siempre entre **trabajos cortos/estándar** (< 90 min, p. ej. corte, barba, brushing) y **trabajos largos** (>= 90 min o ticket >= 2x del servicio base, p. ej. coloración, balayage, alisados, tratamientos).

### Variables obligatorias a relevar

1. **Ausencias (`no-show`)**: cliente que no asiste sin cancelar. Registrar duración del servicio, si corresponde a trabajo largo o corto y tiempo ocioso efectivo.
2. **Cancelaciones**: distinguir **cancelaciones con margen** (>= 12 h de anticipación) de **cancelaciones tardías** (< 12 h o mismo día), indicando si se realizaron por enlace firmado o por aviso manual a recepción.
3. **Huecos generados y recuperación**: cuántos intervalos liberados por cancelación vuelven a reservarse antes del horario original y cuántos se pierden, separando franjas pico (viernes/sábado o tarde) de franjas valle.
4. **Demanda sin cupo**: consultas o intentos de reserva perdidos por falta de horarios disponibles en franjas pico (dato necesario para validar si una lista de espera tendría clientes reales para notificar).

### Planilla base de seguimiento por salón

| Salón     | Período                   | Turnos totales (cortos / largos) | Ausencias `no-show` (cortos / largos) | Cancelaciones con margen (>= 12 h) | Cancelaciones tardías (< 12 h, cortos / largos) | Huecos liberados recuperados / perdidos | Solicitudes sin cupo en pico | Observaciones del salón |
| --------- | ------------------------- | -------------------------------- | ------------------------------------- | ---------------------------------- | ----------------------------------------------- | --------------------------------------- | ---------------------------- | ----------------------- |
| _Salón A_ | _YYYY-MM-DD a YYYY-MM-DD_ | _-_                              | _-_                                   | _-_                                | _-_                                             | _-_                                     | _-_                          | _-_                     |

## Regla de decisión y alcance recomendado para el próximo ticket

Al cierre de la ventana de medición del piloto, los datos consolidados de todos los salones definen el primer ticket de producto a priorizar:

### Escenario A · Priorizar **Señas para trabajos largos**

- **Condición de disparo**: la mayor pérdida de facturación y tiempo de silla viene de ausencias o cancelaciones tardías (< 12 h) en **trabajos largos** (referencia: tasa combinada >= 10% en trabajos largos o >= 2 bloques largos perdidos por semana por salón que no logran cubrirse).
- **Alcance MVP del siguiente ticket**:
  - Configuración opcional **por servicio** (activable solo en trabajos largos, sin agregar fricción a cortes rápidos).
  - Monto fijo o porcentaje sugerido de seña con estado de confirmación (`pendiente_seña` / `confirmado`) y vencimiento automático del bloqueo si no se acredita a tiempo.
  - Política visible antes de reservar: reprogramación o conservación de seña si se avisa antes de la ventana definida por el salón (ej. 12 h o 24 h).
  - Primera iteración con registro de seña verificable (transferencia/comprobante o link de pago externo) antes de comprometer integración completa de reembolsos automáticos.

### Escenario B · Priorizar **Lista de espera para recuperar huecos**

- **Condición de disparo**: las ausencias en trabajos largos están controladas (< 5–10% tras los recordatorios de TURN-139), los salones operan con alta ocupación en pico (> 80%), registran demanda recurrente sin cupo y las cancelaciones con margen dejan huecos que no se reocupan a tiempo por falta de aviso proactivo.
- **Alcance MVP del siguiente ticket**:
  - Inscripción liviana en lista de espera por salón, servicio y rango horario/día (con teléfono WhatsApp validado).
  - Disparo automático al liberarse un intervalo por cancelación (reutilizando el evento de cancelación de TURN-139 y la cola idempotente de WhatsApp).
  - Aviso a interesados con enlace directo de reserva sobre el hueco liberado, garantizando exclusión mutua mediante el lock de disponibilidad existente para evitar doble reserva.

### Escenario C · Mantener la solución actual y optimizar recordatorios

- **Condición de disparo**: con el recordatorio automático 24 h antes y la autogestión por enlace firmado (TURN-139), las ausencias caen por debajo del 5% y la agenda pública reabsorbe naturalmente la mayoría de los huecos cancelados.
- **Acción recomendada**: no abrir aún señas ni lista de espera; ajustar únicamente ventanas de recordatorio o métricas de seguimiento en el panel.

## Verificación técnica de la liberación inmediata (alcance del piloto)

La liberación precisa del intervalo cancelado sin afectar el resto de la agenda ni duplicar créditos ante reintentos está verificada en:

- **Integración con PostgreSQL aislado**: `apps/api/src/modules/appointments/appointment-management.postgres.spec.ts` — abre un enlace firmado con reservas sintéticas, reprograma el turno y lo cancela dos veces mediante el mismo enlace; comprueba que la disponibilidad pública ofrece únicamente el intervalo cancelado, que las otras reservas siguen confirmadas en recepción y que el crédito del cliente se aplica una sola vez.
- **Pruebas unitarias (CI/local sin PostgreSQL)**: `apps/api/src/modules/appointments/appointment-management.service.spec.ts` — verifica cancelación idempotente por enlace firmado, preservación de otros turnos del mismo y otro local, bloqueo de nuevas modificaciones una vez cancelado y ausencia de créditos duplicados en reintentos.
