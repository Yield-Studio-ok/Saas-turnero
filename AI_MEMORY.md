# Memoria del Proyecto - Saas-turnero

Este documento contextualiza rápidamente al Orquestador y a los agentes sobre el estado actual del proyecto.

## Estado Actual (21 de diciembre de 2026)

- **Sprint 9 (Piloto peluquerías base):** Completado y mergeado (`c781e11`, `TURN-130` a `TURN-138`).
- **Sprint 10 (Épica `feature/epica-operacion-diaria-salon`):** Completado y mergeado en `develop` (`37029ae`). Incluye `TURN-142`, `TURN-143`, `TURN-144`, `TURN-145`, `TURN-146`, `TURN-147`, `TURN-148`, `TURN-149`, `TURN-150`, `TURN-151`, `TURN-152`, `TURN-153`, `TURN-154`, `TURN-155`.
- **Épica Piloto peluquerías — Seguimiento (`feature/epica-piloto-peluquerias-seguimiento`):** Completada y mergeada en `develop` (`82b664b`). Incluye `TURN-139`, `TURN-140`, `TURN-141`.
- **Resumen general y QA:** Ver `docs/qa/jornada-2026-12-21-resumen-general.md` y cada informe individual `docs/qa/turn-XXX.md`.
- **Política de Git para Épicas y Tickets:**
  1. Por cada épica, crear rama desde `develop` (`feature/epica-...`).
  2. Commitear tras completar cada ticket individual (`feat(TURN-XX): ...`, `fix(TURN-XX): ...`, `test(TURN-XX): ...`, `docs(TURN-XX): ...`).
  3. Al completar la épica, pushear la rama y mergearla a `develop` (`--no-ff`).
  4. Documentar cambios y verificaciones en `docs/qa/turn-XXX.md` y en el ticket de Plane.
- **Enrutamiento del Orquestador (Gemini Hydrogen, Carbon & Neon · BenchLM.ai):**
  - Dificultad 0: Usuario (Decisión de negocio / Credenciales).
  - Dificultad 1–3: `gemini-4-hydrogen` (`high`).
  - Dificultad 4–6: `gemini-4-carbon` (`medium`).
  - Dificultad 7: `gemini-4-carbon` (`high`).
  - Dificultad 8–9: `gemini-4-neon` (`high`).
  - Dificultad 10: `gemini-4-neon` (`xhigh`).

## Decisiones de Arquitectura Vigentes

- **Stack:** Monorepo `pnpm` (`apps/web`: Next.js App Router + Tailwind CSS v4 + Shadcn/Radix; `apps/api`: NestJS + Prisma + PostgreSQL/Neon; `oxlint`/`oxfmt` + `lefthook`).
- **Persistencia 100% en PostgreSQL/Neon:** Ventas de mostrador con recibo y descuento atómico de stock (`ProductSale`), egresos financieros (`FinanceExpense`), cobros presenciales (`expectedPaymentMethod`, `actualPaymentMethod`, `completedAt`), bloqueos (`EmployeeBlock`), servicios por profesional (`EmployeeService`), ficha/notas internas (`ClientWorkNote`) y cola idempotente de notificaciones WhatsApp (`AppointmentNotification`).
- **Agenda y Tema del Dashboard:** Grilla nativa `TurnoTimelineGrid` con rango único de jornada (`agenda-day.ts`), claro por defecto, y tema Claro/Oscuro global gestionado desde `dashboard/layout.tsx` + `dashboard-theme.css` con selector único en `dashboard-sidebar.tsx`.
- **Finanzas:** Consulta única `RepeatableRead` (`FinanceService.report`) compartida entre pantalla, CSV y PDF A4 programático (`jsPDF`).
- **Reseñas y Planes:** Elegibilidad unificada tras visita completada y finalizada en todas las rutas `POST /reviews*`; acceso a reseñas habilitado también para plan **Básico**. Personalización de branding público (fondo y acento hex) restringida a `PRO`/`PREMIUM` en API.
- **Gestión WhatsApp y Piloto:** Enlaces firmados (`/gestionar-turno`, 30 días) con cancelación idempotente que libera exactamente el slot cancelado; señas y lista de espera diferidas hasta recolectar métricas del piloto (`docs/qa/turn-141.md`).
