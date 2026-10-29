# 📋 CONTEXTO Y ESTADO DEL PROYECTO: SAAS-TURNERO (Yield Studio)

> **Documento de Continuidad para Arch Linux / Antigravity**
> Fecha de consolidación: 2026-10-29
> Estado: **Épica 17 Completada (Tickets 28 al 30 resueltos)**

---

## 1. 🏗️ Arquitectura y Stack Tecnológico

- **Monorepo:** Turborepo / pnpm.
- **Frontend (`apps/web`):** Next.js 14 (App Router), Tailwind CSS, TypeScript, Radix UI / Shadcn.
- **Backend (`apps/api`):** Node.js / Fastify / NestJS con TypeScript.
- **Base de Datos & ORM:** PostgreSQL (Neon Serverless en la nube vía `.env.neon` / Docker local) + Prisma ORM (`apps/api/prisma/schema.prisma`).
- **Tooling & Calidad:** Biome / oxlint / oxfmt, Lefthook pre-commit hooks.

---

## 2. 🚀 Últimos Hitos Implementados (Última Sesión)

- **Commit:** `78edd52 feat(epic-17): resolve tickets 28 to 30`
- **Épica 17 - Funcionalidades Clave Añadidas:**
  1. **Papelera de reciclaje y Soft-Delete en Catálogo:** Sistema de borrado lógico con posibilidad de restauración de servicios/turnos.
  2. **Dashboard Financiero Avanzado:** Métricas dinámicas por períodos temporales (diario, semanal, mensual).
  3. **Modal de Gastos:** Registro y cálculo de egresos asociados al negocio.
  4. **Exportaciones:** Generación y descarga de reportes en PDF y CSV.

---

## 3. 🎯 Próximos Pasos Prioritarios (Al retomar en Arch Linux)

1. **Validación QA de Épica 17:** Probar flujos completos de exportación y papelera en entorno Linux nativo.
2. **Planificación de Épica 18:** Definir el siguiente conjunto de tickets (ej: expansión multi-tenant, notificaciones automáticas vía WhatsApp/Email o pasarela de pagos).
3. **Levantar Entorno en Linux:**
   ```bash
   pnpm install
   pnpm dev
   ```

---

## 4. 🔑 Variables de Entorno y Configuración

- Archivos: `.env`, `.env.example`, `.env.neon`.
- La base de datos corre con Neon PostgreSQL (`.env.neon`). En Linux no requiere levantar contenedores locales pesados de Postgres para desarrollo si se apunta a Neon.
