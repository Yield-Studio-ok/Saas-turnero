# TURN-147 · Stock del dueño y carrito de mostrador

## Auditoría y verificación de criterios

- **Productos activos con stock visibles en mostrador:**
  - `GET /products/counter?businessId=...` (`ProductsController.findCounter` -> `ProductsService.findCounterProducts`) devuelve solo productos activos (`deletedAt: null`) del negocio autorizado.
  - En `apps/web/components/empleado-ventas.tsx`, los productos con `stock > 0` figuran como `"Disponible"` y habilitados para agregar al carrito; los agotados aparecen deshabilitados (`"Sin stock"`) sin exponer stock numérico ni costos/márgenes, y tras cada intento de venta el mostrador refresca el catálogo contra el servidor.
- **Carrito multi-ítem y un único medio de pago:**
  - `CreateCartSaleDto` (`apps/api/src/modules/products/dto/create-sale.dto.ts`) valida un arreglo no vacío de ítems (`1..100`, cantidades enteras `>= 1`) y un único `paymentMethod` (`efectivo`, `tarjeta` o `transferencia`).
  - `ProductsService.registerCart` consolida cantidades por `productId` y guarda todas las líneas bajo el mismo `receiptId` y `paymentMethod`.
- **Cálculo de precios y total en servidor:**
  - El frontend (`POST /products/sales/cart`) solo envía `businessId`, `items` (`productId`, `quantity`), `paymentMethod` y opcionalmente `clientName`.
  - Tanto `registerCart` como `registerSale` ignoran cualquier importe enviado por el navegador y calculan `unitPrice = product.price` y `total = Math.round(product.price * quantity * 100) / 100` con el precio almacenado en PostgreSQL.
- **Descuento atómico y protección contra sobreventa concurrente:**
  - `ProductsService.registerCart` ejecuta dentro de `prisma.$transaction`, ordenando los `productId` para evitar deadlocks entre carritos simultáneos.
  - Cada producto descuenta existencias con `tx.product.updateMany({ where: { id, businessId, deletedAt: null, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } })`.
  - Si cualquier línea devuelve `count !== 1` (stock insuficiente, producto en papelera o carrera ganada por otra venta sobre la última unidad), lanza `409 ConflictException` y revierte toda la transacción sin descuentos ni ventas parciales.
- **Ajuste de existencias exclusivo del dueño:**
  - **API:** `create`, `findAllByBusiness`, `findOne`, `update`, `setTrashed` y `remove` en `ProductsService` exigen `checkBusinessOwnership` (`403 Forbidden` para empleados).
  - **UI y URL:** `apps/web/components/dashboard-sidebar.tsx` oculta `"Catálogo"` para empleados; `empleado-ventas.tsx` solo muestra `"Administrar inventario"` al dueño; y `apps/web/app/dashboard/catalogo/page.tsx` bloquea explícitamente el acceso directo por URL si `user.role === "employee"`.

## Refuerzos agregados

- `apps/api/src/modules/products/products.service.spec.ts`: pruebas unitarias explícitas para:
  1. Carrito multi-ítem con cálculo server-side e ignorando importes alterados del cliente (`registerCart` y `registerSale`).
  2. Rechazo total con rollback atómico cuando un ítem del carrito no tiene stock suficiente (`ConflictException`).
  3. Carrera simultánea por la última unidad (`updateMany` `count: 1` vs `count: 0` -> la operación perdedora recibe `ConflictException` y el stock queda en `0`).
  4. Bloqueo a empleados para crear, editar stock, archivar o eliminar productos (`ForbiddenException`), además del bloqueo de empleados sin local en mostrador y carrito.
- `apps/web/app/dashboard/catalogo/page.tsx`: guarda de rol en UI para rechazar el acceso directo por URL a empleados (`user.role === "employee"`).

## Pruebas ejecutadas

- `pnpm --filter @boilerplate/api test -- products`
- `pnpm typecheck`
