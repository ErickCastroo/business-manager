# Colección Bruno de Business Manager

Esta colección prueba los flujos de autenticación y onboarding multiempresa.

## Requisitos

- Node.js 24 LTS.
- La API ejecutándose en `http://localhost:4000`.
- SQL Server local configurado y con la migración inicial aplicada.
- Bruno Desktop o el CLI oficial de Bruno 4.3.0.

Inicia solamente la API desde la raíz del repositorio:

```powershell
npm run dev -w @business-manager/api
```

## Primera ejecución

El ambiente `local` contiene una identidad técnica deliberadamente pública que se
usa únicamente en la base de desarrollo:

```text
bruno.local@example.test
LocalBrunoPassword7
```

No reutilices estas credenciales en ningún ambiente compartido o productivo.

Prepara el usuario una sola vez:

```powershell
npm run bruno:setup
```

La petición de preparación acepta `201` cuando crea la cuenta y `409` cuando ya
existe. Esto permite repetir el setup sin crear usuarios adicionales.

## Suite principal

Ejecuta la colección sin volver a registrar el usuario:

```powershell
npm run bruno:test
```

El flujo se ejecuta en este orden:

1. Comprueba `GET /health` y el `X-Request-Id`.
2. Comprueba `GET /openapi.json` y las cinco operaciones de autenticación.
3. Inicia sesión y guarda el access token como variable efímera.
4. Consulta `GET /auth/me`.
5. Rota la cookie de refresh y actualiza el access token.
6. Vuelve a consultar `GET /auth/me` con el token rotado.
7. Cierra la sesión.
8. Comprueba que la cookie anterior ya no permite hacer refresh.

Bruno conserva automáticamente la cookie `business_manager_refresh` durante la
ejecución. La colección nunca la copia a una variable, al ambiente o al repositorio.

## Bruno Desktop

1. Abre Bruno.
2. Selecciona **Open Collection**.
3. Abre la carpeta `bruno/`.
4. Selecciona el ambiente `local`.
5. Ejecuta primero `Setup > Register local test user`.
6. Después ejecuta `System` y `Auth` en orden.

## Onboarding multiempresa

En Bruno Desktop, selecciona `local` y ejecuta `Auth > Login`. Abre
`Tenancy > Create demo business` y envía la petición una vez. Un `201` devuelve
el negocio, su sucursal principal y la membresía del propietario. Cada envío
exitoso crea otro negocio.

Después puedes ejecutar desde la raíz:

```powershell
npm run bruno:tenancy
```

Este comando inicia sesión, selecciona el negocio por `demoBusinessName`, consulta
sus sucursales y cierra sesión. El ID validado se selecciona con el encabezado
`X-Business-Id` para las peticiones a sucursales. En Desktop también puedes
enviar las consultas de `Tenancy` en orden a partir de `List businesses`.

## Usuarios e invitaciones

En Bruno Desktop, inicia sesión con el propietario demo y ejecuta `Tenancy > List
businesses` y `Tenancy > List branches` para cargar la empresa y sucursal.
`Members > List roles` carga los roles y toma `CASHIER` como ejemplo.
`Members > List users` muestra las membresías.

Para probar una invitación, configura `inviteEmail` en un ambiente privado con
un correo de prueba. Ejecuta `Members > Invite member`, cambia el token con un
login de la cuenta invitada y ejecuta `Members > Accept invitation`. La colección
conserva el código en una variable de ejecución y la vacía al aceptarlo.
Para probar **Email invitation**, configura SMTP en la API y usa un capturador
local con un correo de prueba. Abre el enlace que aparece en el mensaje para
confirmar el alta desde la web. Con un correo sin cuenta, el enlace abre el
registro antes de la confirmación. Con una cuenta existente, solicita iniciar
sesión si hace falta.
Para `Members > Update membership` vuelve a iniciar sesión con el propietario.
Para `Members > Remove membership`, usa el propietario y verifica que
`targetMemberId` apunte a una membresía de prueba. La ruta retira a esa persona
del equipo y requiere una nueva invitación para reincorporarla.
Estas peticiones se ejecutan individualmente. Los comandos habituales de Bruno
las excluyen para que cada ejecución tenga un objetivo de prueba definido.

## Categorías de productos

Inicia sesión en el negocio de prueba y ejecuta `Tenancy > List businesses`
para cargar `demoBusinessId`. Usa `Inventory > List product categories`
para consultar el catálogo y `Inventory > Create product category` para
crear una categoría con un nombre de prueba distinto. Para crear una
subcategoría, agrega `parentId` con el ID de una categoría del mismo negocio.
La solicitud de creación guarda `productCategoryId` para
`Inventory > Update product category` y `Inventory > Delete product category`.
Usa el borrado solo con una categoría de prueba sin subcategorías.
Estas solicitudes se prueban individualmente.

## Unidades de medida

Con la misma sesión y `demoBusinessId`, abre **Inventory** y ejecuta
**List units of measure**, **Create unit of measure**, **Update unit of measure**
y **Delete unit of measure** en ese orden. La creación guarda `unitOfMeasureId`
para las dos últimas solicitudes. El ejemplo de edición desactiva la unidad
de prueba. Usa un código de prueba que puedas eliminar al final.

## Productos

Inicia sesión en el negocio de prueba, carga `demoBusinessId` y ejecuta
**Inventory → Create unit of measure** para llenar `unitOfMeasureId`, o configura
esa variable con el ID de una unidad activa del negocio. Ejecuta **List products**
y **Create product**. El alta guarda `productId` para **Get product** y
**Update product**. La última petición desactiva el producto de prueba.
Usa un SKU distinto al repetir el alta. La unidad asignada queda vinculada al
producto.

Con `productId` del producto de prueba, usa **Get product prices** y
**Update product prices**. El ejemplo de actualización configura MXN y USD.
Puedes enviar una sola moneda para modificarla, o enviar `null` para quitar su precio.

## Convenciones para las siguientes fases

- Crear una carpeta por dominio (`Businesses`, `Branches`, `Products`, etc.).
- Usar `seq` para que el flujo completo sea reproducible.
- Guardar IDs y tokens temporales con `bru.setVar`; nunca en archivos versionados.
- No guardar refresh tokens: deben permanecer en cookies HttpOnly.
- Validar siempre status, estructura, código de error y `requestId`.
- Agregar pruebas negativas de tenant isolation cuando exista la Fase 2.
- Etiquetar datos de preparación con `setup` para excluirlos de ejecuciones normales.
- Usar únicamente datos de prueba en ambientes locales.
