import {
  deletedUnitOfMeasureDataSchema,
  unitOfMeasureDataSchema,
  type CreateUnitOfMeasureInput,
  type UpdateUnitOfMeasureInput,
} from '@business-manager/contracts';
import { z } from 'zod';

import type { SessionClient } from '@/features/auth/api/session';
import { envelope } from '@/lib/api';

const unitPageSchema = z.object({
  data: z.array(unitOfMeasureDataSchema),
  meta: z.object({
    total: z.int().nonnegative(),
    canCreate: z.boolean(),
  }),
});

export function listUnitsOfMeasure(
  client: SessionClient,
  businessId: string,
  page: number,
  pageSize: number,
  signal: AbortSignal,
) {
  return client.request(`/units-of-measure?page=${page}&pageSize=${pageSize}`, unitPageSchema, {
    signal,
    headers: { 'X-Business-Id': businessId },
  });
}

export function createUnitOfMeasure(
  client: SessionClient,
  businessId: string,
  input: CreateUnitOfMeasureInput,
) {
  return client.request('/units-of-measure', envelope(unitOfMeasureDataSchema), {
    method: 'POST',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function updateUnitOfMeasure(
  client: SessionClient,
  businessId: string,
  id: string,
  input: UpdateUnitOfMeasureInput,
) {
  return client.request(`/units-of-measure/${id}`, envelope(unitOfMeasureDataSchema), {
    method: 'PATCH',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function deleteUnitOfMeasure(client: SessionClient, businessId: string, id: string) {
  return client.request(`/units-of-measure/${id}`, envelope(deletedUnitOfMeasureDataSchema), {
    method: 'DELETE',
    headers: { 'X-Business-Id': businessId },
  });
}
