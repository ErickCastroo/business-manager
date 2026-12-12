# Base de datos de Business Manager

## Alcance actual

La Fase 0, Tarea 004 configura Prisma ORM 7.10.1 exclusivamente con Microsoft SQL
Server. En esta tarea existen únicamente las tablas de monedas, usuarios, empresas,
sucursales, roles, permisos, membresías, acceso por sucursal, refresh tokens y
auditoría.

Productos, inventario, compras, ventas y movimientos financieros todavía no forman
parte del esquema.

## Tecnología y conexión

- Proveedor Prisma: `sqlserver`.
- Base soportada: Microsoft SQL Server 2017 o posterior.
- Driver de ejecución: `node-mssql` mediante `@prisma/adapter-mssql`.
- Esquema SQL: `dbo`.
- Prisma Client: generado como TypeScript ESM en `apps/api/src/generated/prisma`.

La CLI usa `DATABASE_URL` desde el archivo `.env` de la raíz. El adaptador de
ejecución recibe la misma URL, por lo que migraciones y aplicación no mantienen dos
configuraciones de conexión diferentes.

Ejemplo local (la contraseña real sólo vive en `.env`, que está ignorado por Git):

```env
DATABASE_URL="sqlserver://localhost:1433;database=BusinessManager;schema=dbo;user=business_manager_app;password={UNA_CLAVE_LOCAL};encrypt=true;trustServerCertificate=true"
```

Los caracteres especiales de usuario o contraseña deben escaparse con llaves según
la sintaxis de conexión de SQL Server. Nunca se debe guardar una contraseña real en
el repositorio.

## Preparación local de SQL Server Express

El entorno local verificado usa `LAMALEDUCADA\SQLEXPRESS` y la aplicación se conecta
mediante `tcp:localhost,1433`. Prisma usa el driver `node-mssql`, por lo que la
conexión de ejecución necesita TCP y un inicio de sesión SQL; la autenticación
integrada de Windows no se transmite mediante este adaptador.

Antes de ejecutar el script de preparación, la instancia debe cumplir estos
prerrequisitos administrativos:

1. Habilitar el protocolo TCP/IP y asignar el puerto fijo `1433`.
2. Habilitar el modo mixto de autenticación de SQL Server.
3. Reiniciar el servicio `MSSQL$SQLEXPRESS`.

Después, desde PowerShell y con un usuario de Windows que sea administrador de la
instancia:

```powershell
& .\scripts\configure-local-sqlserver.ps1
npm run prisma:validate -w @business-manager/api
npm run prisma:deploy -w @business-manager/api
npm run prisma:seed -w @business-manager/api
```

El script es idempotente: crea la base `BusinessManager` si no existe, crea o
actualiza el login `business_manager_app`, lo limita a `db_owner` dentro de esa base
y escribe una contraseña aleatoria en el `.env` ignorado. No muestra la contraseña
en la consola, no usa `sa` y no concede roles de servidor. `db_owner` se utiliza
sólo para desarrollo local porque Prisma necesita aplicar migraciones; en producción
deben separarse las credenciales de migración y las de ejecución.

El script no crea reglas de firewall ni restringe las interfaces de escucha. Si el
equipo se conecta a redes no confiables, SQL Server debe limitarse a la interfaz
local o proteger el puerto `1433` con el firewall antes de considerarlo endurecido.

## Tablas de la migración inicial

| Tabla              | Responsabilidad                                          |
| ------------------ | -------------------------------------------------------- |
| `Currencies`       | Catálogo global de monedas; seed inicial MXN y USD.      |
| `Users`            | Identidad global y hash de contraseña.                   |
| `Businesses`       | Tenant y configuración base de moneda, timezone y stock. |
| `Branches`         | Sucursales pertenecientes a un negocio.                  |
| `Roles`            | Roles aislados por negocio.                              |
| `Permissions`      | Catálogo global de permisos.                             |
| `RolePermissions`  | Asignación explícita de permisos a roles.                |
| `BusinessUsers`    | Membresía de un usuario en un negocio y su rol.          |
| `UserBranchAccess` | Sucursales que puede usar una membresía.                 |
| `RefreshTokens`    | Hash, vencimiento, revocación y cadena de rotación.      |
| `AuditLogs`        | Trazabilidad inmutable por negocio, usuario y sucursal.  |

## Aislamiento multiempresa

La base protege relaciones críticas además de las validaciones que se incorporarán
en los servicios:

- `Roles` y `Branches` usan claves alternativas `(BusinessId, Id)`.
- `BusinessUsers` relaciona el rol mediante `(BusinessId, RoleId)`, impidiendo usar
  un rol de otro negocio.
- `UserBranchAccess` incluye `BusinessId` y relaciona tanto la membresía como la
  sucursal mediante claves compuestas. Una membresía no puede recibir acceso a una
  sucursal de otro tenant.
- `AuditLogs` usa relaciones compuestas opcionales para impedir asociar actores o
  sucursales de un negocio diferente.
- Las claves foráneas usan `NO ACTION`; no hay borrados en cascada que puedan borrar
  membresías, tokens o auditoría accidentalmente.

Estas restricciones no sustituyen la regla de aplicación: toda consulta tenant
debe filtrar por el `businessId` obtenido del contexto autenticado.

La Tarea 006 usa las tablas de la migración inicial para guardar el negocio, su
sucursal principal, los cinco roles con sus permisos, la membresía propietaria,
el acceso inicial y los registros de auditoría en una transacción de SQL Server.
Las altas y cambios de sucursal también guardan su auditoría dentro de la misma
transacción. El campo de auditoría guarda los primeros 80 caracteres de
`requestId` para respetar la longitud de la columna. La respuesta HTTP conserva
el identificador completo.

La Tarea 008 agrega `MembershipInvitations`. La tabla guarda el hash SHA-256 del
código, el correo, el rol del mismo negocio, las sucursales elegidas y el
vencimiento. La API vuelve a validar las sucursales antes de transformar la
invitación en asignaciones con claves foráneas. Consumir el código, crear la
membresía y registrar el evento de auditoría comparten una transacción. Las
ediciones de rol, estado y sucursales también se auditan en la transacción.

La migración de baja de miembros agrega `BusinessUsers.RemovedAt`. Una baja
marca la membresía como inactiva, elimina sus asignaciones de sucursal y añade
un evento `REMOVE` de auditoría en la misma transacción. La fila de membresía
conserva sus referencias históricas. Si esa persona acepta otra invitación al
mismo negocio, se usa la misma fila con el nuevo rol y las nuevas asignaciones.

La primera migración de inventario agrega `ProductCategories`. El nombre es
único por negocio. La clave foránea compuesta de `BusinessId` y
`ParentCategoryId` impide enlazar una subcategoría con una categoría de otro
negocio. Crear, renombrar y eliminar una categoría guarda el evento de auditoría
en la misma transacción. La eliminación exige que la categoría no tenga
subcategorías y conserva su última versión en `AuditLogs.BeforeJson`.

La migración `20261209120000_units_of_measure` agrega `UnitsOfMeasure`.
Cada código es único dentro de su negocio y una restricción `CHECK` limita los
decimales a 0–3, de acuerdo con la precisión prevista para cantidades de inventario.
La clave alternativa `(BusinessId, UnitId)` permite que futuras relaciones validen
el negocio en la base de datos. Las altas, ediciones y bajas físicas de unidades
se registran en `AuditLogs` dentro de la misma transacción.

La migración `20261209130000_products` agrega `Products`, con SKU único por
negocio e índices de nombre y código de barras. Las claves foráneas compuestas
vinculan cada producto a una unidad y, opcionalmente, a una categoría del mismo
negocio e impiden eliminar catálogos asociados. El stock mínimo es una
configuración no negativa en `DECIMAL(18,3)`. El servicio lo lee como texto
decimal para conservar la precisión al serializarlo. El alta y las ediciones
escriben su auditoría dentro de la misma transacción.

La migración `20261211120000_product_prices` agrega `ProductPrices`. La clave
`(BusinessId, ProductId, CurrencyCode)` garantiza un precio vigente por moneda
para cada producto. Una clave foránea compuesta obliga a que el producto
pertenezca al negocio y otra valida la moneda contra `Currencies`.
Los importes se almacenan en `DECIMAL(19,4)`, se leen como texto decimal y
admiten cero. La ausencia de una fila representa un precio sin configurar.
La edición de una o ambas monedas guarda un evento `ProductPrices` con los
valores anteriores y nuevos en la misma transacción.

## Migración

La migración inicial está en:

```text
apps/api/prisma/migrations/20261104223000_initial_security/migration.sql
```

El script SQL usa una transacción con `TRY/CATCH`, `COMMIT` y `ROLLBACK`. En el
entorno local, la base y el login se preparan con el script anterior. Después se
valida y aplica la migración:

```powershell
npm run prisma:validate -w @business-manager/api
npm run prisma:deploy -w @business-manager/api
```

Durante desarrollo, las migraciones futuras se crean con:

```powershell
npm run prisma:migrate -w @business-manager/api -- --name nombre_descriptivo
```

No usar `prisma db push` en producción y no modificar una migración que ya haya sido
aplicada en un ambiente compartido.

## Seed

El seed contiene sólo datos globales de esta tarea:

- MXN.
- USD.
- Los 36 permisos definidos en la especificación del producto.

Todos los registros se crean con `upsert` dentro de una transacción, por lo que el
comando es idempotente:

```powershell
npm run prisma:seed -w @business-manager/api
```

El seed no crea usuarios, contraseñas, negocios demo ni datos operativos.

## Comandos de mantenimiento

```powershell
npm run prisma:format -w @business-manager/api
npm run prisma:validate -w @business-manager/api
npm run prisma:generate -w @business-manager/api
npm run prisma:deploy -w @business-manager/api
npm run prisma:seed -w @business-manager/api
```

La generación de Prisma Client también se ejecuta antes de `dev`, `build`,
`typecheck` y `test`, y desde el `postinstall` de la raíz después de `npm install`.
El directorio generado se excluye de Git, ESLint y Prettier.
