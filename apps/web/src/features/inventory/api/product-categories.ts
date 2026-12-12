import {
  deletedProductCategoryDataSchema,
  productCategoryDataSchema,
  type CreateProductCategoryInput,
  type UpdateProductCategoryInput,
} from '@business-manager/contracts';
import { z } from 'zod';

import type { SessionClient } from '@/features/auth/api/session';
import { envelope } from '@/lib/api';

const categoryPageSchema = z.object({
  data: z.array(productCategoryDataSchema),
  meta: z.object({
    total: z.int().nonnegative(),
    canCreate: z.boolean(),
  }),
});

export function listProductCategories(
  client: SessionClient,
  businessId: string,
  page: number,
  pageSize: number,
  signal: AbortSignal,
) {
  return client.request(
    `/product-categories?page=${page}&pageSize=${pageSize}`,
    categoryPageSchema,
    { signal, headers: { 'X-Business-Id': businessId } },
  );
}

export function createProductCategory(
  client: SessionClient,
  businessId: string,
  input: CreateProductCategoryInput,
) {
  return client.request('/product-categories', envelope(productCategoryDataSchema), {
    method: 'POST',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function updateProductCategory(
  client: SessionClient,
  businessId: string,
  id: string,
  input: UpdateProductCategoryInput,
) {
  return client.request(`/product-categories/${id}`, envelope(productCategoryDataSchema), {
    method: 'PATCH',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function deleteProductCategory(client: SessionClient, businessId: string, id: string) {
  return client.request(`/product-categories/${id}`, envelope(deletedProductCategoryDataSchema), {
    method: 'DELETE',
    headers: { 'X-Business-Id': businessId },
  });
}
