# TURN-149 · Informe financiero descargable con cifras del salón

## Resumen de cambios

- **Persistencia real de egresos:**
  - Migración Prisma (`20261207120000_finance_expenses`) agrega el modelo `FinanceExpense` en PostgreSQL asociado a cada `Business`.
  - `POST /businesses/:businessId/finance/expenses` valida concepto, categoría, fecha e importe y persiste el egreso para que sobreviva recargas.
- **Fuente única de consulta y agregación:**
  - `GET /businesses/:businessId/finance?from=YYYY-MM-DD&to=YYYY-MM-DD` (`FinanceService.report`) consulta en una transacción `RepeatableRead` los turnos completados con `paidAmount`, ventas de mostrador (`ProductSale`) y egresos (`FinanceExpense`) del local y período, calculando totales exactos en centavos (`service`, `product`, `expense`, `result`).
  - `apps/web/app/dashboard/finanzas/page.tsx`, `apps/web/lib/finance-report.ts` (CSV) y `apps/web/lib/finance-pdf.ts` (PDF A4) consumen exactamente el mismo objeto `FinanceReport` devuelto por la API.
- **Exportación PDF A4 independiente (sin impresión del navegador):**
  - Se reemplazó `window.print()` por generación programática en `jsPDF` (`createFinancePdf`) con encabezado del local, período, moneda (`ARS`), subtotales de servicios/productos/egresos/resultado, tabla multipágina con encabezado repetido, tildes preservadas y paginación (`Página X de Y`), sin URL ni cabeceras del navegador.

## Verificación

- `pnpm --filter @boilerplate/api test -- finance` (`finance.service.spec.ts`: permisos por rol/local, validación y persistencia de gastos, agregación exacta de totales en centavos y rechazo de períodos invertidos).
- `pnpm typecheck` en API y Web con 0 errores.
