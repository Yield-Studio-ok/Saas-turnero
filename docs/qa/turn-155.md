# TURN-155 · Fuentes de datos públicas del salón

La comprobación usa datos sintéticos y dobles de Firestore y Prisma en `businesses.service.spec.ts`. La matriz registra la lógica del servicio. La presencia de salones exclusivos de Firestore en producción queda por inventariar.

| Datos disponibles | Perfil y catálogo en `BusinessesService`                                                                                                                                  | Directorio                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solo PostgreSQL   | Perfil y servicios activos en Prisma si Firestore está deshabilitado o la búsqueda del salón falla.                                                                       | Prisma si la colección de Firestore está vacía o su lectura falla. Un directorio de Firestore con resultados omite los salones exclusivos de PostgreSQL. |
| Solo Firestore    | Perfil desde `tenants`. Catálogo desde `tenants/{id}/services`, con respaldo en la colección raíz `services` filtrada por `businessId`.                                   | Firestore para perfil y subcolección de servicios.                                                                                                       |
| En ambos          | Perfil base desde Firestore. Prisma aporta servicios activos, branding gestionado, contacto y horarios donde están configurados. Un catálogo vacío de Prisma sigue vacío. | Firestore para los campos del directorio y el catálogo legado. Puede diferir del catálogo de reserva.                                                    |

## Rutas y consumidores

- `GET /business/public` sin filtros alimenta `/explorar`. El directorio también está disponible bajo los prefijos `/businesses` y `/tenants`.
- `GET /business/public/:identifier` alimenta `/local/[id]`. `/book/[businessId]` consume el alias `/businesses/public/:identifier`. Las variantes con parámetros de consulta y con `:id/public` llegan al mismo servicio de perfil.
- `GET /business/:id/services/public` y `GET /business/:id/services` extraen el catálogo del perfil. La ruta independiente `GET /services/public?businessId=...` ya consulta Prisma y la usa el alta manual de turnos.

## Alcance del retiro

Primero inventariar los salones y catálogos exclusivos de Firestore y reconciliar los salones presentes en ambas bases. Para mover el directorio a Prisma, verificar cobertura de salones, consistencia de servicios y paridad de los campos públicos. Luego se pueden retirar la lectura de `tenants` y el fallback de catálogo legado del servicio de perfil, comprobando las variantes de ruta y sus consumidores. Las escrituras espejo a `tenants` requieren su propio inventario de consumidores. Firebase Auth y sus roles quedan fuera del retiro de estas lecturas.
