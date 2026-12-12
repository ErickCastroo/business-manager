import { z } from 'zod';

import { tenantIdSchema } from './tenancy.js';

const categoryName = z.string().trim().min(1, 'Escribe el nombre de la categoría.').max(100);
const categorySummarySchema = z.strictObject({ id: tenantIdSchema, name: categoryName });

export const createProductCategorySchema = z.strictObject({
  name: categoryName,
  parentId: tenantIdSchema.optional(),
});

export const updateProductCategorySchema = createProductCategorySchema.pick({ name: true });

export const productCategoryDataSchema = categorySummarySchema.extend({
  isActive: z.boolean(),
  parent: categorySummarySchema.nullable(),
});

export const deletedProductCategoryDataSchema = z.strictObject({
  id: tenantIdSchema,
  deleted: z.literal(true),
});

export type CreateProductCategoryInput = z.infer<typeof createProductCategorySchema>;
export type UpdateProductCategoryInput = z.infer<typeof updateProductCategorySchema>;
export type ProductCategoryData = z.infer<typeof productCategoryDataSchema>;
