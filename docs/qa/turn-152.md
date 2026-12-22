# TURN-152 · Fondo y color de acento en la reserva pública

## Auditoría y verificación de criterios

- **Previsualizar, guardar y restaurar fondo y acento:**
  - En `apps/web/app/dashboard/perfil/page.tsx`, la sección de personalización avanzada ofrece presets y selector `type="color"` para color de acento (`primaryColor`), selector `type="color"` para fondo (`backgroundColor`) y el botón `"Restaurar colores predeterminados"`, que restablece `primaryColor: "#2563eb"` y `backgroundColor: null` (`DEFAULT_BOOKING_THEME`).
  - La vista previa en vivo (`Vista Previa de tu Portada en /book/{businessId}`) refleja al instante el fondo (`style={{ backgroundColor }}`) y el acento con contraste calculado (`bookingAccentStyle(bookingTheme.primaryColor).fill`).
  - Al enviar el formulario se persiste vía `PUT /businesses/my-profile` (`BusinessesService.updateMyProfile`), preservando `logoUrl` y `bannerUrl` y permitiendo restaurar `backgroundColor: null`.
- **Visible sin sesión y aislado por local:**
  - `GET /businesses/public/:identifier` (`BusinessesController.getPublicProfile`) es público (`@Public()`), y `apps/web/app/book/[businessId]/page.tsx` carga el perfil y su `bookingTheme` sin requerir autenticación.
  - `BusinessesService.updateMyProfile` resuelve el negocio del dueño con `ownedBusiness` y escribe exclusivamente en `where: { id: business.id }`. En `/book/[businessId]`, fondo y acento se aplican solo como estilos inline acotados a esa vista del local consultado, sin modificar estilos globales ni afectar a otros locales.
- **Controles legibles:**
  - `bookingAccentStyle(hex, isDark)` (`apps/web/lib/business-branding.ts`) calcula luminancia relativa WCAG: sobre botones/badges rellenos (`fill`) elige texto `#000` o `#fff` según contraste `>= 4.6`, y para bordes, íconos y precios (`ink`) exige relación `>= 4.5:1` contra la superficie (`#f8fafc` o `#1e293b`), haciendo fallback a `#0f172a` o `#f1f5f9`.
  - En `apps/web/app/book/[businessId]/page.tsx`, las tarjetas del flujo de reserva mantienen superficie sólida (`bg-white` / `bg-slate-900`) sobre el fondo personalizado, preservando legibilidad en los 4 pasos y en `BookingCalendar`.
- **Permisos por plan en API y UI:**
  - `BusinessesService.updateMyProfile` evalúa el plan real persistido en base (`business.plan !== SubscriptionPlan.BASIC`, o `superadmin`), ignorando cualquier `plan` manipulado en el token. Permite personalizar a planes `PRO` y `PREMIUM` y rechaza con `403 ForbiddenException` al plan `BASIC` si intenta modificar `primaryColor` o `backgroundColor`.
  - En `apps/web/app/dashboard/perfil/page.tsx`, `canCustomizeAdvanced` deshabilita los controles y omite esos campos del payload para plan Básico.
- **Sin CSS arbitrario:**
  - `BookingThemeDto` (`apps/api/src/modules/businesses/dto/update-my-business-profile.dto.ts`) restringe `primaryColor` y `backgroundColor` a `@Matches(/^#[0-9a-f]{6}$/i)` (con `null` permitido en `backgroundColor` para restaurar), y `apps/api/src/main.ts` aplica `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, rechazando propiedades extra o expresiones CSS como `url(...)`.
  - En frontend, `bookingThemeForDisplay` vuelve a validar ambos valores con `isHexColor` antes de aplicarlos.

## Verificación

- `pnpm --filter @boilerplate/api test -- business-booking-theme` (verifica persistencia y restauración en `PRO` y `PREMIUM`, lectura en `getPublicProfile`, bloqueo en `BASIC` incluso con `plan` alterado en token, y rechazo de expresiones CSS vs hex válido/`null`).
- `pnpm typecheck`
