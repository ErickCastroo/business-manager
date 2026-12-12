import { z } from 'zod';

import { tenantIdSchema } from './tenancy.js';

const stockMinimum = z
  .string()
  .regex(
    /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,3})?$/,
    'Usa una cantidad no negativa con hasta 3 decimales.',
  );

const productFields = z.strictObject({
  name: z.string().trim().min(1, 'Escribe el nombre del producto.').max(150),
  sku: z
    .string()
    .trim()
    .min(1, 'Escribe un SKU.')
    .max(50)
    .refine(
      (value) => value.toUpperCase().length <= 50,
      'El SKU debe tener hasta 50 caracteres en mayúsculas.',
    ),
  barcode: z.string().trim().max(80).nullable(),
  description: z.string().trim().max(500).nullable(),
  categoryId: tenantIdSchema.nullable(),
  unitId: tenantIdSchema,
  trackInventory: z.boolean(),
  minimumStockDefault: stockMinimum,
  isActive: z.boolean(),
});

export const createProductSchema = productFields.extend({
  barcode: productFields.shape.barcode.default(null),
  description: productFields.shape.description.default(null),
  categoryId: productFields.shape.categoryId.default(null),
  trackInventory: z.boolean().default(true),
  minimumStockDefault: stockMinimum.default('0'),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = productFields
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Indica al menos un campo para editar.');

export const productFiltersSchema = z.object({
  search: z.string().trim().min(1).max(150).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

const reference = z.strictObject({ id: tenantIdSchema, name: z.string() });
export const productDataSchema = productFields.omit({ categoryId: true, unitId: true }).extend({
  id: tenantIdSchema,
  category: reference.nullable(),
  unit: reference.extend({ code: z.string() }),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ProductFilters = z.infer<typeof productFiltersSchema>;
export type ProductData = z.infer<typeof productDataSchema>;
