# API de Business Manager

## Estado actual

La API implementa autenticación global, alta de negocios y gestión básica de
sucursales. El prefijo es `/api/v1` y las rutas de aplicación usan respuestas
con `data`, `meta.requestId` y códigos de error estables.

Una cuenta recién registrada devuelve `memberships: []` en `GET /auth/me` hasta
que el onboarding asocie al usuario con un negocio.

En desarrollo, la documentación interactiva se publica en:

- `http://localhost:4000/docs`
- `http://localhost:4000/openapi.json`

Swagger no se publica automáticamente cuando `NODE_ENV=production`.

## Preparación local

La API rechaza secretos JWT cortos o de ejemplo. Para crear o conservar de forma
idempotente un secreto local fuerte:

```powershell
& .\scripts\configure-local-auth.ps1
```

El script escribe el secreto únicamente en `.env`, no lo imprime y no lo agrega a
Git. Las variables relacionadas son:

```env
JWT_ACCESS_SECRET=CHANGE_ME_WITH_AT_LEAST_32_RANDOM_CHARACTERS
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_DAYS=30
CORS_ORIGINS=http://localhost:5173
```

`ACCESS_TOKEN_TTL` admite segundos, minutos u horas (`900s`, `15m`, `1h`) y no
puede superar 24 horas. `REFRESH_TOKEN_DAYS` debe estar entre 1 y 90.

## Modelo de sesión

### Access token

- JWT `HS256` firmado con `jose`.
- Duración predeterminada: 15 minutos.
- Incluye `sub` con el `userId`, `iss`, `aud`, `iat`, `exp`, `jti` y
  `tokenUse: "access"`.
- No contiene contraseñas, permisos ni contexto de negocio.
- Se devuelve en el body y el cliente web debe conservarlo en memoria.
- Se envía como `Authorization: Bearer <access-token>`.

### Refresh token

- Valor aleatorio de 48 bytes codificado como Base64URL.
- Sólo se entrega mediante la cookie `business_manager_refresh`.
- La cookie es `HttpOnly`, `SameSite=Lax`, host-only y usa el path
  `/api/v1/auth`.
- En producción también es `Secure`.
- La base guarda únicamente el SHA-256 del token.
- Cada refresh revoca el token anterior y emite uno nuevo.
- Reutilizar un token ya rotado revoca todas las sesiones activas de ese usuario.
- Logout es idempotente y revoca la sesión reconocida.

El refresh token nunca debe copiarse a `localStorage`, `sessionStorage` ni al body
de una respuesta.

## Endpoints

### `POST /api/v1/auth/register`

Crea únicamente la identidad global y abre una sesión.

```json
{
  "email": "duena@example.com",
  "password": "UnaClaveSegura7",
  "firstName": "Alicia",
  "lastName": "Pérez",
  "phone": "+52 614 123 4567"
}
```

Reglas de contraseña:

- Entre 12 y 128 caracteres.
- Al menos una mayúscula.
- Al menos una minúscula.
- Al menos un número.

Responde `201`, entrega un access token y establece la cookie HttpOnly. Un correo
duplicado responde `409 EMAIL_ALREADY_REGISTERED`.

### `POST /api/v1/auth/login`

```json
{
  "email": "duena@example.com",
  "password": "UnaClaveSegura7"
}
```

Responde `200`, entrega un access token y establece una nueva cookie de refresh.
Correo inexistente y contraseña incorrecta comparten el error genérico
`401 AUTH_INVALID_CREDENTIALS` para reducir enumeración de cuentas.

### `POST /api/v1/auth/refresh`

No recibe token en el body. Lee la cookie HttpOnly, la rota y responde con un nuevo
access token. Errores posibles:

- `AUTH_REFRESH_MISSING`.
- `AUTH_REFRESH_INVALID`.
- `AUTH_REFRESH_EXPIRED`.
- `AUTH_REFRESH_REUSED`.
- `ACCOUNT_DISABLED`.

Los errores eliminan la cookie del navegador.

### `POST /api/v1/auth/logout`

Revoca el refresh token de la cookie, elimina la cookie y responde:

```json
{
  "data": {
    "loggedOut": true
  },
  "meta": {
    "requestId": "..."
  }
}
```

Si la cookie no existe o no tiene un formato válido, el resultado sigue siendo
exitoso para no revelar el estado interno de la sesión.

### `GET /api/v1/auth/me`

Requiere:

```http
Authorization: Bearer <access-token>
```

Devuelve la identidad global y sólo las membresías activas del usuario. Los IDs
`BIGINT` se serializan como strings para evitar pérdida de precisión en JavaScript.

## Formato de éxito

```json
{
  "data": {
    "token": {
      "accessToken": "...",
      "expiresIn": 900,
      "tokenType": "Bearer"
    }
  },
  "meta": {
    "requestId": "..."
  }
}
```

## Formato de error

```json
{
  "error": {
    "code": "AUTH_INVALID_CREDENTIALS",
    "message": "El correo o la contraseña no son correctos.",
    "requestId": "..."
  }
}
```

La validación Zod puede agregar `details.issues`, pero nunca incluye el valor de la
contraseña enviada.

## Límites y protección HTTP

- Register: 5 intentos por IP cada 15 minutos.
- Login: 10 intentos por IP cada 15 minutos.
- Refresh: 20 intentos por IP cada 15 minutos.
- Headers estándar `RateLimit` habilitados.
- CORS usa la allowlist de `CORS_ORIGINS` y permite credenciales sólo a esos
  orígenes.
- No se admite `*` en `CORS_ORIGINS`.
- Helmet protege las respuestas.
- Bodies JSON limitados a 100 KB.
- Respuestas de autenticación usan `Cache-Control: no-store`.

El almacenamiento en memoria de `express-rate-limit` es apropiado para una sola
instancia del MVP. Antes de escalar horizontalmente deberá sustituirse por un store
compartido.

## Prueba manual en PowerShell

Con la API ejecutándose en `http://localhost:4000`:

```powershell
$webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$registerBody = @{
  email = 'duena@example.com'
  password = 'UnaClaveSegura7'
  firstName = 'Alicia'
} | ConvertTo-Json

$registration = Invoke-RestMethod `
  -Uri 'http://localhost:4000/api/v1/auth/register' `
  -Method Post `
  -ContentType 'application/json' `
  -Body $registerBody `
  -WebSession $webSession

$accessToken = $registration.data.token.accessToken

Invoke-RestMethod `
  -Uri 'http://localhost:4000/api/v1/auth/me' `
  -Headers @{ Authorization = "Bearer $accessToken" } `
  -WebSession $webSession

Invoke-RestMethod `
  -Uri 'http://localhost:4000/api/v1/auth/refresh' `
  -Method Post `
  -WebSession $webSession

Invoke-RestMethod `
  -Uri 'http://localhost:4000/api/v1/auth/logout' `
  -Method Post `
  -WebSession $webSession
```

Usar un correo de prueba único. Después del registro, el token permite llamar
a `POST /api/v1/businesses` para crear el negocio y su sucursal.

## Negocios y sucursales

Estas rutas requieren `Authorization: Bearer <access-token>`. El ID en la ruta
del negocio y el encabezado `X-Business-Id` en las rutas de sucursales seleccionan
un negocio. El servidor comprueba cuenta, negocio, membresía y rol activos antes
de construir el contexto de autorización. Los cuerpos y consultas se validan
con esquemas estrictos.

| Método y ruta                                       | Acceso                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/v1/businesses`                            | Negocios de la cuenta con permiso `business.read`.                                             |
| `POST /api/v1/businesses`                           | Cualquier cuenta activa.                                                                       |
| `GET /api/v1/businesses/:id`                        | `business.read` en el negocio seleccionado.                                                    |
| `PATCH /api/v1/businesses/:id`                      | `business.settings.manage`. Admite `name` y `timezone`.                                        |
| `GET /api/v1/branches` y `GET /api/v1/branches/:id` | `X-Business-Id`, `branches.read` y acceso a la sucursal.                                       |
| `POST /api/v1/branches`                             | `X-Business-Id` y `branches.manage`. Requiere `name` y `code`. `timezone` es opcional.         |
| `PATCH /api/v1/branches/:id`                        | `X-Business-Id`, `branches.manage` y acceso a la sucursal. Admite `name`, `code` y `timezone`. |

Ejemplo de alta:

```json
{
  "name": "Ferretería Centro",
  "baseCurrencyCode": "MXN",
  "timezone": "America/Mazatlan",
  "mainBranch": { "code": "CENTRO", "name": "Sucursal Centro" }
}
```

El alta acepta MXN o USD y usa la zona horaria del negocio para la sucursal cuando
se omite la suya. Devuelve `201` con `data.business`, `data.mainBranch` y
`data.businessUserId`. Cada alta exitosa crea un nuevo negocio. La misma cuenta
puede pertenecer a varios. El seed de monedas y permisos debe estar aplicado.

Los propietarios ven todas las sucursales activas. Las otras membresías ven las
sucursales activas asignadas. Una sucursal nueva se asigna al usuario que la
creó. `ADMIN` tiene los permisos base salvo `business.settings.manage`.
`CASHIER`, `INVENTORY` y `FINANCE` reciben permisos de su función.

Las listas admiten `page` (1 por defecto) y `pageSize` (25 por defecto, máximo
100). Devuelven `data` y `meta` con paginación y `requestId`. Los IDs se
serializan como cadenas. Un negocio o sucursal fuera del alcance devuelve
`404 BUSINESS_NOT_FOUND` o `404 BRANCH_NOT_FOUND`. Un miembro sin el permiso
requerido recibe `403 PERMISSION_DENIED`. Un código de sucursal duplicado en
un mismo negocio devuelve `409 BRANCH_CODE_ALREADY_EXISTS`.

Para prueba manual, consulta [la colección Bruno](../bruno/README.md).

## Usuarios, roles e invitaciones

| Método y ruta                           | Acceso                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET /api/v1/users`                     | Requiere `X-Business-Id` y `users.read`. Admite `page` y `pageSize`.                          |
| `GET /api/v1/roles`                     | Requiere `X-Business-Id` y `users.read`. Devuelve roles activos y sus permisos.               |
| `POST /api/v1/users/invitations`        | Requiere `X-Business-Id`, `users.manage` y ser propietario.                                   |
| `POST /api/v1/users/invitations/accept` | Requiere iniciar sesión con el correo invitado. El código identifica el negocio.              |
| `PATCH /api/v1/users/:id`               | Requiere `X-Business-Id`, `users.manage` y ser propietario. El ID corresponde a la membresía. |
| `DELETE /api/v1/users/:id`              | Requiere `X-Business-Id`, `users.manage` y ser propietario. El ID corresponde a la membresía. |

Para emitir la invitación, envía `email`, `roleId` y `branchIds`. Obtén los IDs con
`GET /roles` y `GET /branches`. El correo invitado puede registrarse antes o después
de la emisión. El código vence a las 48 horas y se devuelve una vez junto con
`expiresAt`. Compártelo en privado con el destinatario. Emitir otro código para
el mismo correo y negocio reemplaza al anterior.

El destinatario inicia sesión con el correo invitado y envía `{ "invitationCode": "…" }`
en el cuerpo de la petición de aceptación. Esta devuelve `201` con la nueva
membresía. Un código vencido, consumido, reemplazado o presentado por otra cuenta
devuelve `404 INVITATION_UNAVAILABLE`. Una cuenta que ya tiene membresía recibe
`409 MEMBER_ALREADY_EXISTS`. La emisión manual funciona desde Swagger o Bruno.

`POST /api/v1/users/invitations/email` usa los mismos permisos y datos de la
emisión manual. Responde `201` con `sent: true` y `expiresAt` cuando SMTP acepta
el mensaje. Si falta configuración devuelve `503 INVITATION_EMAIL_UNAVAILABLE`
antes de emitir el código. Si SMTP no confirma la operación devuelve
`502 INVITATION_EMAIL_FAILED`. El envío ocurre después de registrar la invitación.
Reintentar o generar un enlace manual reemplaza el código anterior.
La dirección pública del enlace se configura con `INVITATION_WEB_URL`.
Si el correo aún no tiene una cuenta, el enlace abre `/registro?continuar=invitacion`
y el flujo vuelve a `/invitacion` al completar el registro. Si el correo ya tiene
una cuenta, el enlace apunta a `/invitacion` directamente. El código viaja en
el fragmento del enlace y la API lo recibe al confirmar la invitación.

La edición admite `roleId`, `branchIds` e `isActive`. Enviar `branchIds` reemplaza
las asignaciones. Un arreglo vacío deja al usuario sin sucursales asignadas.
La desactivación afecta únicamente a la membresía del negocio. El rol `OWNER`
y la membresía propietaria están protegidos. El listado de membresías muestra
las asignaciones explícitas a sucursales visibles para el solicitante. Para un
propietario, `isOwner` indica acceso a todas las sucursales activas.

El menú **Acceso** ofrece **Editar**, **Desactivar** (o **Activar** si la
membresía está inactiva) y **Eliminar del equipo**. Desactivar conserva la
membresía y sus asignaciones. Eliminar requiere confirmación en la web. La API
responde `200` con `id` y `removed: true` después de revocar el acceso al negocio,
quitar las asignaciones de sucursal y registrar la baja en auditoría.
La cuenta de la persona se conserva. La membresía deja de aparecer en el listado
y solo vuelve mediante una nueva invitación aceptada.

## Categorías de productos

Las rutas requieren un token de acceso y el encabezado `X-Business-Id`. El
servidor resuelve la membresía y los permisos para el negocio seleccionado.

| Método y ruta                           | Permiso           | Resultado                                                                        |
| --------------------------------------- | ----------------- | -------------------------------------------------------------------------------- |
| `GET /api/v1/product-categories`        | `products.read`   | Lista paginada por `page` y `pageSize`, con `meta.canCreate` para el rol activo. |
| `POST /api/v1/product-categories`       | `products.manage` | Crea una categoría y devuelve `201`.                                             |
| `PATCH /api/v1/product-categories/:id`  | `products.manage` | Actualiza el nombre y devuelve la categoría con `200`.                           |
| `DELETE /api/v1/product-categories/:id` | `products.manage` | Elimina la categoría y devuelve `{ "id": "...", "deleted": true }` con `200`.    |

Envía `name` de hasta 100 caracteres y, para una subcategoría, `parentId`
con el ID de una categoría activa del mismo negocio. La respuesta devuelve
`id`, `name`, `isActive` y `parent`. Para una categoría principal, `parent`
es `null`. Para una subcategoría, contiene `id` y `name`.
Un nombre repetido en el mismo negocio devuelve `409 PRODUCT_CATEGORY_NAME_ALREADY_EXISTS`.
Una categoría principal ajena, inexistente o inactiva devuelve
`404 PRODUCT_CATEGORY_PARENT_NOT_FOUND`.

Para editar, envía `name`. Para eliminar, confirma la acción en la interfaz.
Una categoría con subcategorías devuelve `409 PRODUCT_CATEGORY_HAS_CHILDREN`.
Una restricción de clave foránea devuelve `409 PRODUCT_CATEGORY_IN_USE`.
Un ID ajeno o inexistente devuelve `404 PRODUCT_CATEGORY_NOT_FOUND`.
Las tres operaciones de escritura usan el mismo permiso `products.manage`.
El listado conserva el campo `meta.canCreate` para mostrar sus acciones.

## Unidades de medida

Las operaciones requieren un access token y el encabezado `X-Business-Id`.
El servidor verifica la membresía y el permiso sobre el negocio seleccionado.

| Método y ruta                         | Permiso           | Resultado                                                                                  |
| ------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| `GET /api/v1/units-of-measure`        | `products.read`   | Lista unidades activas e inactivas. Admite `page` y `pageSize` e incluye `meta.canCreate`. |
| `POST /api/v1/units-of-measure`       | `products.manage` | Crea y devuelve la unidad con `201`.                                                       |
| `PATCH /api/v1/units-of-measure/:id`  | `products.manage` | Edita uno o más campos y devuelve la unidad con `200`.                                     |
| `DELETE /api/v1/units-of-measure/:id` | `products.manage` | Elimina la unidad y devuelve `{ "id": "...", "deleted": true }` con `200`.                 |

El alta requiere `name` (hasta 50 caracteres), `code` (hasta 20 letras, números,
guiones o guiones bajos), `decimalPlaces` (entero de 0 a 3) e `isActive` (booleano).
El servidor guarda el código en mayúsculas y lo mantiene único por negocio.
Para desactivar una unidad envía `{ "isActive": false }` con `PATCH`.

Un código duplicado devuelve `409 UNIT_OF_MEASURE_CODE_ALREADY_EXISTS`. Editar o
eliminar una unidad ajena o inexistente devuelve `404 UNIT_OF_MEASURE_NOT_FOUND`.
Si una clave foránea impide el borrado, devuelve `409 UNIT_OF_MEASURE_IN_USE`.

## Productos

Las rutas requieren un token de acceso y `X-Business-Id`. El servicio verifica
la membresía y aísla los datos del negocio activo.

| Método y ruta                | Permiso           | Resultado                                                                                |
| ---------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| `GET /api/v1/products`       | `products.read`   | Lista paginada con `page`, `pageSize` y `meta.canCreate`.                                |
| `GET /api/v1/products/:id`   | `products.read`   | Consulta la ficha del producto.                                                          |
| `POST /api/v1/products`      | `products.manage` | Crea el producto y devuelve `201`.                                                       |
| `PATCH /api/v1/products/:id` | `products.manage` | Edita los campos enviados y devuelve `200`. Usa `{ "isActive": false }` para desactivar. |

El listado admite `search` (hasta 150 caracteres) sobre nombre, SKU o código de
barras y `status=active` o `status=inactive`. Por defecto lista todos los estados.

El alta requiere `name`, `sku` y `unitId`. Admite `categoryId`, `barcode`,
`description`, `isActive`, `trackInventory` y `minimumStockDefault`. La unidad
y la categoría que se asignan deben estar activas y pertenecer al negocio. El
alta empieza activa, con control de existencias y stock mínimo de cero por defecto.
Envía `minimumStockDefault` como cadena decimal no negativa de hasta tres
decimales, por ejemplo `"2.125"`. Las respuestas incluyen `category` y `unit`
con sus nombres. Para quitar la categoría, envía `{ "categoryId": null }`.

El SKU se guarda en mayúsculas y un duplicado devuelve
`409 PRODUCT_SKU_ALREADY_EXISTS`. Se admiten códigos de barras compartidos.
Un producto ajeno o inexistente devuelve `404 PRODUCT_NOT_FOUND`. Las referencias
que no pueden asignarse devuelven `404 PRODUCT_CATEGORY_NOT_AVAILABLE` o
`404 PRODUCT_UNIT_NOT_AVAILABLE`.

### Precios de venta

| Método y ruta                       | Permiso           | Resultado                                                |
| ----------------------------------- | ----------------- | -------------------------------------------------------- |
| `GET /api/v1/products/:id/prices`   | `products.read`   | Devuelve los precios configurados en MXN y USD.          |
| `PATCH /api/v1/products/:id/prices` | `products.manage` | Actualiza las monedas enviadas y devuelve ambos precios. |

Usa el mismo encabezado `X-Business-Id` que para consultar el producto.
Envía uno o ambos precios como cadenas decimales no negativas de hasta cuatro
decimales. Por ejemplo, `{ "MXN": "125.4321", "USD": "7.25" }`. Si omites
una moneda, conserva su precio. Envía `null` para quitar el precio de una
moneda. El valor `"0"` representa un precio de cero.

La respuesta incluye ambas claves, con cuatro decimales en los precios
configurados y `null` donde falta un precio. Un producto ajeno o inexistente
devuelve `404 PRODUCT_NOT_FOUND`. Una moneda deshabilitada devuelve
`409 PRODUCT_PRICE_CURRENCY_UNAVAILABLE` cuando se intenta asignarle un precio.
Si persiste un conflicto de escritura, devuelve `409 PRODUCT_PRICES_CONFLICT`.

## Prueba de integración con SQL Server

La prueba crea dos usuarios con correos aleatorios, valida los cinco flujos contra
SQL Server y elimina usuarios y tokens al terminar:

```powershell
$env:RUN_DATABASE_INTEGRATION = 'true'
npm test -w @business-manager/api -- --run tests/auth-database.integration.test.ts
Remove-Item Env:RUN_DATABASE_INTEGRATION
```
