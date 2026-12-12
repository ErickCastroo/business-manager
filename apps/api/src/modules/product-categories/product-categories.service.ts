import type {
  CreateProductCategoryInput,
  ProductCategoryData,
  UpdateProductCategoryInput,
} from '@business-manager/contracts';

import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { isUniqueConstraintError } from '../auth/auth.repository.js';
import { resolveBusinessContext, type BusinessContext } from '../tenancy/business-context.js';
import type { PageInput } from '../tenancy/tenant.service.js';

const categorySelect = {
  id: true,
  name: true,
  isActive: true,
  parent: { select: { id: true, name: true } },
} satisfies Prisma.ProductCategorySelect;
type CategoryRow = Prisma.ProductCategoryGetPayload<{ select: typeof categorySelect }>;
type RequestMetadata = { requestId: string; ipAddress: string | null };

function serializeCategory(row: CategoryRow): ProductCategoryData {
  return {
    id: String(row.id),
    name: row.name,
    isActive: row.isActive,
    parent: row.parent ? { ...row.parent, id: String(row.parent.id) } : null,
  };
}

async function findCategory(tx: Prisma.TransactionClient, businessId: bigint, id: bigint) {
  const row = await tx.productCategory.findUnique({
    where: { businessId_id: { businessId, id } },
    select: categorySelect,
  });
  if (!row) {
    throw new AppError({
      code: 'PRODUCT_CATEGORY_NOT_FOUND',
      statusCode: 404,
      message: 'La categoría no está disponible en este negocio.',
    });
  }
  return serializeCategory(row);
}

async function auditCategory(
  tx: Prisma.TransactionClient,
  scope: BusinessContext,
  metadata: RequestMetadata,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  id: string,
  before: ProductCategoryData | null,
  after: ProductCategoryData | null,
) {
  await tx.auditLog.create({
    data: {
      businessId: scope.businessId,
      businessUserId: scope.businessUserId,
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId.slice(0, 80),
      entityType: 'ProductCategory',
      entityId: id,
      action,
      beforeJson: before && JSON.stringify(before),
      afterJson: after && JSON.stringify(after),
    },
  });
}

export class ProductCategoriesService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(context: BusinessContext, { page, pageSize }: PageInput) {
    const where = { businessId: context.businessId };
    const [rows, total, manageGrants] = await this.prisma.$transaction([
      this.prisma.productCategory.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: categorySelect,
      }),
      this.prisma.productCategory.count({ where }),
      this.prisma.rolePermission.count({
        where: {
          role: { id: context.roleId, businessId: context.businessId },
          permission: { code: 'products.manage' },
        },
      }),
    ]);
    return { data: rows.map(serializeCategory), total, canCreate: manageGrants > 0 };
  }

  create(context: BusinessContext, input: CreateProductCategoryInput, metadata: RequestMetadata) {
    return this.#write(context, async (tx, scope) => {
      const parentId = input.parentId === undefined ? null : BigInt(input.parentId);
      if (
        parentId !== null &&
        !(await tx.productCategory.findFirst({
          where: { id: parentId, businessId: scope.businessId, isActive: true },
          select: { id: true },
        }))
      ) {
        throw new AppError({
          code: 'PRODUCT_CATEGORY_PARENT_NOT_FOUND',
          statusCode: 404,
          message: 'La categoría principal seleccionada no está disponible.',
        });
      }
      const result = serializeCategory(
        await tx.productCategory.create({
          data: { businessId: scope.businessId, parentId, name: input.name },
          select: categorySelect,
        }),
      );
      await auditCategory(tx, scope, metadata, 'CREATE', result.id, null, result);
      return result;
    });
  }

  update(
    context: BusinessContext,
    id: bigint,
    input: UpdateProductCategoryInput,
    metadata: RequestMetadata,
  ) {
    return this.#write(context, async (tx, scope) => {
      const before = await findCategory(tx, scope.businessId, id);
      if (before.name === input.name) return before;
      const after = serializeCategory(
        await tx.productCategory.update({
          where: { businessId_id: { businessId: scope.businessId, id } },
          data: { name: input.name },
          select: categorySelect,
        }),
      );
      await auditCategory(tx, scope, metadata, 'UPDATE', after.id, before, after);
      return after;
    });
  }

  remove(context: BusinessContext, id: bigint, metadata: RequestMetadata) {
    return this.#write(context, async (tx, scope) => {
      const before = await findCategory(tx, scope.businessId, id);
      const child = await tx.productCategory.findFirst({
        where: { businessId: scope.businessId, parentId: id },
        select: { id: true },
      });
      if (child) {
        throw new AppError({
          code: 'PRODUCT_CATEGORY_HAS_CHILDREN',
          statusCode: 409,
          message: 'Elimina primero las subcategorías de esta categoría.',
        });
      }
      await tx.productCategory.delete({
        where: { businessId_id: { businessId: scope.businessId, id } },
      });
      await auditCategory(tx, scope, metadata, 'DELETE', before.id, before, null);
      return { id: before.id, deleted: true as const };
    });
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

    try {
      return await run().catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
          return run();
        }
        throw error;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new AppError({
          code: 'PRODUCT_CATEGORY_IN_USE',
          statusCode: 409,
          message: 'La categoría tiene registros asociados.',
        });
      }
      if (!isUniqueConstraintError(error)) throw error;
      throw new AppError({
        code: 'PRODUCT_CATEGORY_NAME_ALREADY_EXISTS',
        statusCode: 409,
        message: 'Ya existe una categoría con ese nombre en el negocio.',
      });
    }
  }
}
