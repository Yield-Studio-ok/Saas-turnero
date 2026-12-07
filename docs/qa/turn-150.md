# TURN-150 · Asistente del panel

Una consulta como «¿Cómo me organizo mejor?» llega al clasificador de Gemini porque no coincide con las consultas que el asistente reconoce localmente. La prueba hizo que Gemini devolviera HTTP 503 con cuentas sintéticas de dueño y empleado, cada una asociada a un local distinto. Antes del cambio, ambos recibían el mismo tipo de respuesta que para una consulta que el asistente no pudo clasificar. El mensaje omitía el motivo temporal y el próximo paso.

Ahora, ante un fallo del clasificador, la respuesta invita a reintentar e indica dónde continuar según el rol. El dueño recibe Turnos y Catálogo. El empleado recibe Mis Turnos y Disponibilidad. Las consultas reconocidas localmente siguen funcionando con la base del local de la sesión. El registro del servidor conserva el código HTTP del proveedor cuando está disponible. El navegador ofrece **Reintentar consulta** si falla su conexión con la API.

## Reproducir

Con el cliente Prisma generado, ejecutar:

```sh
pnpm --filter @boilerplate/api test --runInBand chatbot.service.spec
```

La prueba simula la respuesta HTTP 503 del SDK. También verifica el aislamiento de las cifras por local y profesional, las respuestas locales con y sin clave configurada y el rechazo de parámetros de rol o local enviados por el cliente. El ejercicio usa respuestas sintéticas del proveedor.
