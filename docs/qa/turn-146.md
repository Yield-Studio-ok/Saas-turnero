# TURN-146 · Invitación de empleados con Google o contraseña

## Auditoría y verificación de criterios

- **Invitación por correo electrónico:**
  - En `apps/web/app/dashboard/empleados/page.tsx`, el dueño registra o actualiza al empleado con correo normalizado (`POST /employees`, `PATCH /employees/:id`) y dispara la invitación mediante `POST /employees/:id/invite` seguido de `sendPasswordResetEmail` apuntando a `/login?employee=1`.
  - `EmployeesService.invite` (`apps/api/src/modules/employees/employees.service.ts`) verifica propiedad del local, presencia de correo y asignación única (`assignments === 1`), y llama a `FirebaseService.prepareEmployeeInvitation` (`apps/api/src/modules/auth/firebase.service.ts`), que reutiliza el usuario existente en Firebase Auth o lo crea de forma idempotente sin duplicar cuentas.
- **Acceso unificado (contraseña o Google) al mismo correo verificado:**
  - En `apps/web/lib/auth-context.tsx`, `loginWithGoogle` captura `auth/account-exists-with-different-credential` y guarda la credencial OAuth para vincularla mediante `linkWithCredential` cuando el usuario ingresa con su contraseña verificada, evitando cuentas duplicadas.
  - En `AuthService.verifyToken` (`apps/api/src/modules/auth/auth.service.ts`), la asignación de local se resuelve desde el padrón actual en PostgreSQL comparando correo case-insensitive solo si `emailVerified === true` y existe exactamente una asignación (`employees.length === 1`), ignorando `tenantId` obsoletos del token.
  - Si el correo aún no está verificado o no coincide con una única asignación, no se elevan privilegios ni se asigna `tenantId`.
- **Empleado sin local visible y bloqueado (navegación, URL y API):**
  - **Navegación y URL:** `apps/web/app/dashboard/layout.tsx` envuelve todas las rutas `/dashboard/*` con `ProtectedRoute` (`apps/web/components/protected-route.tsx`). Un empleado sin `tenantId` visualiza la pantalla `"Sin local asignado"` sin barra lateral ni acceso a `/dashboard/disponibilidad`, `/dashboard/ventas` ni `/dashboard/catalogo`. En `/login?employee=1`, un usuario aún en rol `user` ve `"Acceso al equipo pendiente"` con opción para reenviar verificación por correo y queda bloqueado de `/dashboard/*`.
  - **API — Disponibilidad (`schedules`):** `SchedulesService.requireScope` (`apps/api/src/modules/schedules/schedules.service.ts`) rechaza inmediatamente con `403 Forbidden` a cualquier empleado sin `tenantId` (con o sin `businessId` en la consulta) en lectura/reemplazo de horarios y lectura/alta/baja de bloqueos.
  - **API — Stock y ventas (`products`):** `ProductsService.requireSalesAccess` (`apps/api/src/modules/products/products.service.ts`) bloquea con `403 Forbidden` el listado de mostrador, ventas y ventas de turno a empleados sin local o ajenos al negocio; las rutas de inventario (`POST/GET/PATCH/DELETE /products`) exigen propiedad del negocio (`checkBusinessOwnership`).

## Refuerzos agregados

- `apps/api/src/modules/schedules/schedules.service.ts`: rechazo explícito con `ForbiddenException` al inicio de `requireScope` cuando `user.role === "employee" && !user.tenantId`, garantizando `403` incluso en llamadas sin `businessId` (como `GET /schedules/blocks`).
- `apps/api/src/modules/schedules/schedules.service.spec.ts`: prueba unitaria de bloqueo completo para empleado sin local (`findAllByBusiness`, `replace`, `createBlock`, `getBlocks` con y sin `businessId`, `deleteBlock`).
- `apps/api/src/modules/auth/auth.service.spec.ts`: prueba unitaria verificando que un correo verificado presente en múltiples locales queda sin `tenantId` ni `employeeId`.

## Pruebas ejecutadas

- `pnpm --filter @boilerplate/api test -- auth schedules`
- `pnpm typecheck`
