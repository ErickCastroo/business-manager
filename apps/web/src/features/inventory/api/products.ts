import {
  productDataSchema,
  productPricesDataSchema,
  type CreateProductInput,
  type ProductFilters,
  type UpdateProductInput,
  type UpdateProductPricesInput,
} from '@business-manager/contracts';
import { z } from 'zod';

import type { SessionClient } from '@/features/auth/api/session';
import { envelope } from '@/lib/api';

import { listProductCategories } from './product-categories';
import { listUnitsOfMeasure } from './units-of-measure';

const productPageSchema = z.object({
  data: z.array(productDataSchema),
  meta: z.object({ total: z.int().nonnegative(), canCreate: z.boolean() }),
});

export function listProducts(
  client: SessionClient,
  businessId: string,
  page: number,
  pageSize: number,
  { search, status }: ProductFilters,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) query.set('search', search);
  if (status) query.set('status', status);
  return client.request(`/products?${query}`, productPageSchema, {
    signal,
    headers: { 'X-Business-Id': businessId },
  });
}

export function getProduct(
  client: SessionClient,
  businessId: string,
  id: string,
  signal: AbortSignal,
) {
  return client.request(`/products/${id}`, envelope(productDataSchema), {
    signal,
    headers: { 'X-Business-Id': businessId },
  });
}

export function createProduct(
  client: SessionClient,
  businessId: string,
  input: CreateProductInput,
) {
  return client.request('/products', envelope(productDataSchema), {
    method: 'POST',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function updateProduct(
  client: SessionClient,
  businessId: string,
  id: string,
  input: UpdateProductInput,
) {
  return client.request(`/products/${id}`, envelope(productDataSchema), {
    method: 'PATCH',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

export function getProductPrices(
  client: SessionClient,
  businessId: string,
  id: string,
  signal: AbortSignal,
) {
  return client.request(`/products/${id}/prices`, envelope(productPricesDataSchema), {
    signal,
    headers: { 'X-Business-Id': businessId },
  });
}

export function updateProductPrices(
  client: SessionClient,
  businessId: string,
  id: string,
  input: UpdateProductPricesInput,
) {
  return client.request(`/products/${id}/prices`, envelope(productPricesDataSchema), {
    method: 'PATCH',
    headers: { 'X-Business-Id': businessId },
    body: JSON.stringify(input),
  });
}

async function loadCatalog<T extends { id: string }>(
  list: (page: number, size: number) => Promise<{ data: T[]; meta: { total: number } }>,
) {
  const pageSize = 100;
  const rows = new Map<string, T>();
  let page = 1;
  while (true) {
    const { data, meta } = await list(page, pageSize);
    data.forEach((row) => rows.set(row.id, row));
    if (page * pageSize >= meta.total || data.length < pageSize) return [...rows.values()];
    page++;
  }
}

export async function loadProductCatalogs(
  client: SessionClient,
  businessId: string,
  signal: AbortSignal,
) {
  const [categories, units] = await Promise.all([
    loadCatalog((page, size) => listProductCategories(client, businessId, page, size, signal)),
    loadCatalog((page, size) => listUnitsOfMeasure(client, businessId, page, size, signal)),
  ]);
  return { categories, units };
}
