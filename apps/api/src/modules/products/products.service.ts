import type {
  CreateProductInput,
  ProductData,
  ProductFilters,
  UpdateProductInput,
  UpdateProductPricesInput,
} from '@business-manager/contracts';

import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { isUniqueConstraintError } from '../auth/auth.repository.js';
import { resolveBusinessContext, type BusinessContext } from '../tenancy/business-context.js';
import type { PageInput } from '../tenancy/tenant.service.js';
import { readProductPrices, saveProductPrices } from './product-prices.js';

const productSelect = {
  id: true,
  name: true,
  sku: true,
  barcode: true,
  description: true,
  trackInventory: true,
  isActive: true,
  category: { select: { id: true, name: true } },
  unit: { select: { id: true, name: true, code: true } },
} satisfies Prisma.ProductSelect;
type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;
type RequestMetadata = { requestId: string; ipAddress: string | null };

async function stockMinimums(
  tx: Prisma.TransactionClient,
  businessId: bigint,
  ids: bigint[],
): Promise<Map<bigint, string>> {
  if (ids.length === 0) return new Map();
  // The SQL Server driver decodes DECIMAL as a JS number. Read the threshold as text
  // so all three fractional digits survive even at the upper limit of DECIMAL(18,3).
  const thresholds = await tx.$queryRaw<{ id: bigint; minimum: string }[]>`
    SELECT [ProductId] AS [id], CONVERT(nvarchar(20), [MinimumStockDefault]) AS [minimum]
    FROM [dbo].[Products]
    WHERE [BusinessId] = ${businessId} AND [ProductId] IN (${Prisma.join(ids)})
  `;
  return new Map(thresholds.map(({ id, minimum }) => [id, minimum]));
}

function serializeProduct(row: ProductRow, minimums: ReadonlyMap<bigint, string>): ProductData {
  const minimum = minimums.get(row.id);
  if (minimum === undefined) throw new Error('Product stock threshold is missing.');
  return {
    ...row,
    id: String(row.id),
    category: row.category && { ...row.category, id: String(row.category.id) },
    unit: { ...row.unit, id: String(row.unit.id) },
    minimumStockDefault: minimum,
  };
}

async function findProduct(tx: Prisma.TransactionClient, businessId: bigint, id: bigint) {
  const row = await tx.product.findUnique({
    where: { businessId_id: { businessId, id } },
    select: productSelect,
  });
  if (!row) throw productNotFound();
  return serializeProduct(row, await stockMinimums(tx, businessId, [id]));
}

function productNotFound() {
  return new AppError({
    code: 'PRODUCT_NOT_FOUND',
    statusCode: 404,
    message: 'El producto no está disponible en este negocio.',
  });
}

async function requireProduct(tx: Prisma.TransactionClient, businessId: bigint, id: bigint) {
  const product = await tx.product.findUnique({
    where: { businessId_id: { businessId, id } },
    select: { id: true },
  });
  if (!product) throw productNotFound();
}

function handleSkuConflict(error: unknown): never {
  if (!isUniqueConstraintError(error)) throw error;
  throw new AppError({
    code: 'PRODUCT_SKU_ALREADY_EXISTS',
    statusCode: 409,
    message: 'Ya existe un producto con ese SKU en el negocio.',
  });
}

function isWriteConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
}

async function validateReferences(
  tx: Prisma.TransactionClient,
  businessId: bigint,
  input: UpdateProductInput,
  before?: ProductData,
) {
  if (input.unitId !== undefined && input.unitId !== before?.unit.id) {
    const unit = await tx.unitOfMeasure.findFirst({
      where: { businessId, id: BigInt(input.unitId), isActive: true },
      select: { id: true },
    });
    if (!unit) {
      throw new AppError({
        code: 'PRODUCT_UNIT_NOT_AVAILABLE',
        statusCode: 404,
        message: 'Elige una unidad de medida activa de este negocio.',
      });
    }
  }
  if (input.categoryId && input.categoryId !== before?.category?.id) {
    const category = await tx.productCategory.findFirst({
      where: { businessId, id: BigInt(input.categoryId), isActive: true },
      select: { id: true },
    });
    if (!category) {
      throw new AppError({
        code: 'PRODUCT_CATEGORY_NOT_AVAILABLE',
        statusCode: 404,
        message: 'Elige una categoría activa de este negocio.',
      });
    }
  }
}

function productValues(input: CreateProductInput) {
  return {
    name: input.name,
    sku: input.sku.toUpperCase(),
    barcode: input.barcode || null,
    description: input.description || null,
    categoryId: input.categoryId === null ? null : BigInt(input.categoryId),
    unitId: BigInt(input.unitId),
    trackInventory: input.trackInventory,
    minimumStockDefault: new Prisma.Decimal(input.minimumStockDefault),
    isActive: input.isActive,
  };
}

async function auditProduct(
  tx: Prisma.TransactionClient,
  scope: BusinessContext,
  metadata: RequestMetadata,
  before: ProductData | null,
  after: ProductData,
) {
  await tx.auditLog.create({
    data: {
      businessId: scope.businessId,
      businessUserId: scope.businessUserId,
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId.slice(0, 80),
      entityType: 'Product',
      entityId: after.id,
      action: before ? 'UPDATE' : 'CREATE',
      beforeJson: before && JSON.stringify(before),
      afterJson: JSON.stringify(after),
    },
  });
}

export class ProductsService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(
    context: BusinessContext,
    { page, pageSize, search, status }: PageInput & ProductFilters,
  ) {
    // Escape SQL Server LIKE metacharacters so SKUs with underscores and other symbols match literally.
    const match = search?.replace(/%|_|\[/g, (character) => `[${character}]`);
    const where: Prisma.ProductWhereInput = {
      businessId: context.businessId,
      ...(status && { isActive: status === 'active' }),
      ...(match && {
        OR: [
          { name: { contains: match } },
          { sku: { contains: match } },
          { barcode: { contains: match } },
        ],
      }),
    };
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.product.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: productSelect,
        });
        const total = await tx.product.count({ where });
        const manageGrants = await tx.rolePermission.count({
          where: {
            role: { id: context.roleId, businessId: context.businessId },
            permission: { code: 'products.manage' },
          },
        });
        const minimums = await stockMinimums(
          tx,
          context.businessId,
          rows.map(({ id }) => id),
        );
        const data = rows.map((row) => serializeProduct(row, minimums));
        return { data, total, canCreate: manageGrants > 0 };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  get(context: BusinessContext, id: bigint) {
    return this.prisma.$transaction((tx) => findProduct(tx, context.businessId, id), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  getPrices({ businessId }: BusinessContext, id: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        await requireProduct(tx, businessId, id);
        return readProductPrices(tx, businessId, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  updatePrices(
    context: BusinessContext,
    id: bigint,
    input: UpdateProductPricesInput,
    metadata: RequestMetadata,
  ) {
    return this.#write(context, async (tx, scope) => {
      // Take the write lock before reading prices so two editors of the same product are serialized.
      const [product] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT [ProductId] AS [id]
        FROM [dbo].[Products] WITH (UPDLOCK)
        WHERE [BusinessId] = ${scope.businessId} AND [ProductId] = ${id}
      `;
      if (!product) throw productNotFound();
      return saveProductPrices(tx, scope, id, input, metadata);
    }).catch((error: unknown) => {
      if (!isWriteConflict(error) && !isUniqueConstraintError(error)) throw error;
      throw new AppError({
        code: 'PRODUCT_PRICES_CONFLICT',
        statusCode: 409,
        message: 'Hubo otro cambio de precios al mismo tiempo. Intenta guardar de nuevo.',
      });
    });
  }

  create(context: BusinessContext, input: CreateProductInput, metadata: RequestMetadata) {
    return this.#write(context, async (tx, scope) => {
      await validateReferences(tx, scope.businessId, input);
      const { id } = await tx.product.create({
        data: { ...productValues(input), businessId: scope.businessId },
        select: { id: true },
      });
      const result = await findProduct(tx, scope.businessId, id);
      await auditProduct(tx, scope, metadata, null, result);
      return result;
    }).catch(handleSkuConflict);
  }

  update(
    context: BusinessContext,
    id: bigint,
    input: UpdateProductInput,
    metadata: RequestMetadata,
  ) {
    return this.#write(context, async (tx, scope) => {
      const before = await findProduct(tx, scope.businessId, id);
      await validateReferences(tx, scope.businessId, input, before);
      const data = productValues({
        name: input.name ?? before.name,
        sku: input.sku ?? before.sku,
        barcode: input.barcode === undefined ? before.barcode : input.barcode,
        description: input.description === undefined ? before.description : input.description,
        categoryId:
          input.categoryId === undefined ? (before.category?.id ?? null) : input.categoryId,
        unitId: input.unitId ?? before.unit.id,
        trackInventory: input.trackInventory ?? before.trackInventory,
        minimumStockDefault: input.minimumStockDefault ?? before.minimumStockDefault,
        isActive: input.isActive ?? before.isActive,
      });
      await tx.product.update({
        where: { businessId_id: { businessId: scope.businessId, id } },
        data,
        select: { id: true },
      });
      const after = await findProduct(tx, scope.businessId, id);
      await auditProduct(tx, scope, metadata, before, after);
      return after;
    }).catch(handleSkuConflict);
  }

  async #write<T>(
    context: BusinessContext,
    operation: (tx: Prisma.TransactionClient, scope: BusinessContext) => Promise<T>,
  ): Promise<T> {
    const run = () =>
      this.prisma.$transaction(
        async (tx) => {
          const scope = await resolveBusinessContext(
            tx,
            context.userId,
            context.businessId,
            'products.manage',
          );
          return operation(tx, scope);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

    return run().catch((error: unknown) => {
      if (isWriteConflict(error)) return run();
      throw error;
    });
  }
}
