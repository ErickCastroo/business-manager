import {
  productPriceCurrencies,
  type ProductPricesData,
  type UpdateProductPricesInput,
} from '@business-manager/contracts';

import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { BusinessContext } from '../tenancy/business-context.js';

export async function readProductPrices(
  tx: Prisma.TransactionClient,
  businessId: bigint,
  productId: bigint,
): Promise<ProductPricesData> {
  // Read DECIMAL as text to keep all digits through the SQL Server driver's number conversion.
  const rows = await tx.$queryRaw<{ currency: string; price: string }[]>`
    SELECT [CurrencyCode] AS [currency], CONVERT(nvarchar(20), [SalePrice]) AS [price]
    FROM [dbo].[ProductPrices]
    WHERE [BusinessId] = ${businessId} AND [ProductId] = ${productId}
  `;
  return {
    MXN: rows.find(({ currency }) => currency === 'MXN')?.price ?? null,
    USD: rows.find(({ currency }) => currency === 'USD')?.price ?? null,
  };
}

export async function saveProductPrices(
  tx: Prisma.TransactionClient,
  scope: BusinessContext,
  productId: bigint,
  input: UpdateProductPricesInput,
  metadata: { requestId: string; ipAddress: string | null },
) {
  const { businessId, businessUserId } = scope;
  const before = await readProductPrices(tx, businessId, productId);
  const after = { ...before };

  for (const currencyCode of productPriceCurrencies) {
    const requested = input[currencyCode];
    if (requested === undefined) continue;
    const salePrice = requested === null ? null : new Prisma.Decimal(requested);
    const amount = salePrice?.toFixed(4) ?? null;
    if (amount === before[currencyCode]) continue;
    const key = { businessId, productId, currencyCode };
    const where = { businessId_productId_currencyCode: key };
    if (salePrice === null) {
      await tx.productPrice.delete({ where });
    } else {
      const currency = await tx.currency.findUnique({
        where: { code: currencyCode },
        select: { isActive: true },
      });
      if (currency?.isActive !== true) {
        throw new AppError({
          code: 'PRODUCT_PRICE_CURRENCY_UNAVAILABLE',
          statusCode: 409,
          message: `La moneda ${currencyCode} no está disponible para precios de venta.`,
        });
      }
      if (before[currencyCode] === null) {
        await tx.productPrice.create({ data: { ...key, salePrice }, select: { id: true } });
      } else {
        await tx.productPrice.update({ where, data: { salePrice }, select: { id: true } });
      }
    }
    after[currencyCode] = amount;
  }

  if (after.MXN !== before.MXN || after.USD !== before.USD) {
    await tx.auditLog.create({
      data: {
        businessId,
        businessUserId,
        action: 'UPDATE',
        entityType: 'ProductPrices',
        entityId: String(productId),
        beforeJson: JSON.stringify(before),
        afterJson: JSON.stringify(after),
        requestId: metadata.requestId.slice(0, 80),
        ipAddress: metadata.ipAddress,
      },
    });
  }
  return after;
}
