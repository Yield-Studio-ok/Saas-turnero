# TURN-143 · QA de agenda del dueño clara, legible y con horario completo

## Alcance auditado

- `apps/web/lib/agenda-day.ts`
- `apps/web/lib/agenda-day.test.mjs`
- `apps/web/components/turnos/TurnoTimelineGrid.tsx`
- `apps/web/app/dashboard/turnos/page.tsx`

## Criterios verificados

| Criterio                                                              | Estado | Evidencia                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abre en claro por defecto                                             | OK     | `globals.css` (`#f8fafc` / `#0f172a`), `dashboard/layout.tsx` (`bg-slate-50`, `bg-white`), `turnos/page.tsx` y `TurnoTimelineGrid.tsx` (`bg-white text-slate-900`, tarjetas pastel claras).                                                                                         |
| Turno `22:30–23:00` completo                                          | OK     | Con cierre `23:00`, la grilla reserva `position(end) + 22px` de altura total (`1237px` desde `09:30`). La tarjeta de 30 min mide `45px` y cierra exacto en `23:00` con margen inferior para la etiqueta `23:00`.                                                                    |
| Lectura a 360px (día y semana)                                        | OK     | En `< md`, `TurnoTimelineGrid` renderiza tarjetas a ancho completo por cada día (1 día en vista Día, 7 días en vista Semana) mostrando horario (`font-mono`), servicio (`break-words`) y cliente (`break-words`), abriendo `TurnoDetalleModal` en un toque.                         |
| Único rango de jornada para etiquetas, altura, tarjetas y hora actual | OK     | `agendaDayRange(openHours, dates.flatMap(appointmentsFor))` calcula `{ start, end }` una sola vez y alimenta `agendaDaySlots(start, end)`, `position(minute)`, altura del eje, grilla de slots, tarjetas y línea de hora actual (`start <= currentMinute && currentMinute <= end`). |

## Ajustes realizados

1. **`apps/web/lib/agenda-day.ts`**:
   - Se flexibilizó el parser de `openHours` para aceptar horarios con hora de un dígito o sin espacios alrededor del guion (`9:30-23:00`, `09:30 – 23:00`, `09:30 - 23:00`) manteniendo el fallback seguro `09:00 - 20:00`.
   - Se extrajo `agendaDaySlots(start, end)` con `Math.max(0, ...)` para compartir el cálculo de cortes de media hora entre la UI y los tests.
2. **`apps/web/components/turnos/TurnoTimelineGrid.tsx`**:
   - Usa `agendaDaySlots(start, end)` directamente.
   - Se unificó la condición de la línea de hora actual a `start <= currentMinute && currentMinute <= end` para coincidir con el cierre inclusivo del rango.
   - Se añadió `leading-tight` al título del servicio en tarjetas de escritorio para evitar recortes en turnos de 30 minutos (`45px`).
3. **`apps/web/lib/agenda-day.test.mjs`**:
   - Suite ejecutable con `node --test` que valida apertura a la media hora (`09:30`), cierre `23:00` con turno `22:30–23:00`, formatos/fallback de `openHours`, expansión por citas fuera de horario (antes de apertura y después de cierre) y `agendaWeek`.

## Validación ejecutada

- `node --test apps/web/lib/agenda-day.test.mjs` → 4/4 tests OK.
- `pnpm --filter @boilerplate/web typecheck` → 0 errores.
- `pnpm exec oxlint apps/web/lib/agenda-day.ts apps/web/lib/agenda-day.test.mjs apps/web/components/turnos/TurnoTimelineGrid.tsx apps/web/app/dashboard/turnos/page.tsx` → 0 errores.
