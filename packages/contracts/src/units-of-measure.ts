import { z } from 'zod';

import { tenantIdSchema } from './tenancy.js';

export const createUnitOfMeasureSchema = z.strictObject({
  name: z.string().trim().min(1, 'Escribe el nombre de la unidad.').max(50),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,20}$/, 'Usa de 1 a 20 letras, números, guiones o guiones bajos.'),
  decimalPlaces: z.int().min(0).max(3),
  isActive: z.boolean(),
});

export const updateUnitOfMeasureSchema = createUnitOfMeasureSchema
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Indica al menos un campo para editar.');

export const unitOfMeasureDataSchema = createUnitOfMeasureSchema.extend({ id: tenantIdSchema });
export const deletedUnitOfMeasureDataSchema = z.strictObject({
  id: tenantIdSchema,
  deleted: z.literal(true),
});

export type CreateUnitOfMeasureInput = z.infer<typeof createUnitOfMeasureSchema>;
export type UpdateUnitOfMeasureInput = z.infer<typeof updateUnitOfMeasureSchema>;
export type UnitOfMeasureData = z.infer<typeof unitOfMeasureDataSchema>;
