import { z } from 'zod';

export const productPriceCurrencies = ['MXN', 'USD'] as const;

export const salePriceSchema = z
  .string()
  .regex(
    /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,4})?$/,
    'Escribe un precio no negativo con hasta cuatro decimales.',
  );

export const productPricesDataSchema = z.strictObject({
  MXN: salePriceSchema.nullable(),
  USD: salePriceSchema.nullable(),
});

export const updateProductPricesSchema = productPricesDataSchema
  .partial()
  .refine((prices) => Object.keys(prices).length > 0, 'Indica al menos un precio para editar.');

export type ProductPricesData = z.infer<typeof productPricesDataSchema>;
export type UpdateProductPricesInput = z.infer<typeof updateProductPricesSchema>;
