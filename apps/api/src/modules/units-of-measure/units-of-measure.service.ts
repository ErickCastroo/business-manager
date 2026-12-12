import type {
  CreateUnitOfMeasureInput,
  UnitOfMeasureData,
  UpdateUnitOfMeasureInput,
} from '@business-manager/contracts';

import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import { isUniqueConstraintError } from '../auth/auth.repository.js';
import { resolveBusinessContext, type BusinessContext } from '../tenancy/business-context.js';
import type { PageInput } from '../tenancy/tenant.service.js';

const unitSelect = {
  id: true,
  name: true,
  code: true,
  decimalPlaces: true,
  isActive: true,
} satisfies Prisma.UnitOfMeasureSelect;
type UnitRow = Prisma.UnitOfMeasureGetPayload<{ select: typeof unitSelect }>;
type RequestMetadata = { requestId: string; ipAddress: string | null };

function serializeUnit(row: UnitRow): UnitOfMeasureData {
  return { ...row, id: String(row.id) };
}

async function findUnit(tx: Prisma.TransactionClient, businessId: bigint, id: bigint) {
  const row = await tx.unitOfMeasure.findUnique({
    where: { businessId_id: { businessId, id } },
    select: unitSelect,
  });
  if (!row) {
    throw new AppError({
      code: 'UNIT_OF_MEASURE_NOT_FOUND',
      statusCode: 404,
      message: 'La unidad no está disponible en este negocio.',
    });
  }
  return serializeUnit(row);
}

async function auditUnit(
  tx: Prisma.TransactionClient,
  scope: BusinessContext,
  metadata: RequestMetadata,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  id: string,
  before: UnitOfMeasureData | null,
  after: UnitOfMeasureData | null,
) {
  await tx.auditLog.create({
    data: {
      businessId: scope.businessId,
      businessUserId: scope.businessUserId,
      ipAddress: metadata.ipAddress,
      requestId: metadata.requestId.slice(0, 80),
      entityType: 'UnitOfMeasure',
      entityId: id,
      action,
      beforeJson: before && JSON.stringify(before),
      afterJson: after && JSON.stringify(after),
    },
  });
}

export class UnitsOfMeasureService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(context: BusinessContext, { page, pageSize }: PageInput) {
    const where = { businessId: context.businessId };
    const [rows, total, manageGrants] = await this.prisma.$transaction([
      this.prisma.unitOfMeasure.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: unitSelect,
      }),
      this.prisma.unitOfMeasure.count({ where }),
      this.prisma.rolePermission.count({
        where: {
          role: { id: context.roleId, businessId: context.businessId },
          permission: { code: 'products.manage' },
        },
      }),
    ]);
    return { data: rows.map(serializeUnit), total, canCreate: manageGrants > 0 };
  }

  create(context: BusinessContext, input: CreateUnitOfMeasureInput, metadata: RequestMetadata) {
    return this.#write(context, async (tx, scope) => {
      const result = serializeUnit(
        await tx.unitOfMeasure.create({
          data: { ...input, code: input.code.toUpperCase(), businessId: scope.businessId },
          select: unitSelect,
        }),
      );
      await auditUnit(tx, scope, metadata, 'CREATE', result.id, null, result);
      return result;
    });
  }

  update(
    context: BusinessContext,
    id: bigint,
    input: UpdateUnitOfMeasureInput,
    metadata: RequestMetadata,
  ) {
    return this.#write(context, async (tx, scope) => {
      const before = await findUnit(tx, scope.businessId, id);
      const name = input.name ?? before.name;
      const code = input.code?.toUpperCase() ?? before.code;
      const decimalPlaces = input.decimalPlaces ?? before.decimalPlaces;
      const isActive = input.isActive ?? before.isActive;
      if (
        name === before.name &&
        code === before.code &&
        decimalPlaces === before.decimalPlaces &&
        isActive === before.isActive
      ) {
        return before;
      }
      const after = serializeUnit(
        await tx.unitOfMeasure.update({
          where: { businessId_id: { businessId: scope.businessId, id } },
          data: { name, code, decimalPlaces, isActive },
          select: unitSelect,
        }),
      );
      await auditUnit(tx, scope, metadata, 'UPDATE', after.id, before, after);
      return after;
    });
  }

  remove(context: BusinessContext, id: bigint, metadata: RequestMetadata) {
    return this.#write(context, async (tx, scope) => {
      const before = await findUnit(tx, scope.businessId, id);
      await tx.unitOfMeasure.delete({
        where: { businessId_id: { businessId: scope.businessId, id } },
      });
      await auditUnit(tx, scope, metadata, 'DELETE', before.id, before, null);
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
          code: 'UNIT_OF_MEASURE_IN_USE',
          statusCode: 409,
          message: 'La unidad tiene registros asociados. Puedes desactivarla desde Editar.',
        });
      }
      if (!isUniqueConstraintError(error)) throw error;
      throw new AppError({
        code: 'UNIT_OF_MEASURE_CODE_ALREADY_EXISTS',
        statusCode: 409,
        message: 'Ya existe una unidad con ese código en el negocio.',
      });
    }
  }
}
