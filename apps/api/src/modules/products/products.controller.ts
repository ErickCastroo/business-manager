import {
  productFiltersSchema,
  type CreateProductInput,
  type UpdateProductInput,
  type UpdateProductPricesInput,
} from '@business-manager/contracts';
import type { RequestHandler } from 'express';

import { createSuccessResponse } from '../../shared/http/api-response.js';
import { getBusinessContext } from '../tenancy/business-context.js';
import {
  metadata,
  paginated,
  pageSchema,
  parseQuery,
  resourceId,
} from '../tenancy/tenant.controller.js';
import type { ProductsService } from './products.service.js';

const listQuery = pageSchema.extend(productFiltersSchema.shape);

export function createProductsController(getService: () => ProductsService) {
  const list: RequestHandler = async (request, response) => {
    const { page, pageSize, ...filters } = parseQuery(request, listQuery);
    const { canCreate, ...result } = await getService().list(getBusinessContext(request), {
      page,
      pageSize,
      ...filters,
    });
    const envelope = paginated(response, result, { page, pageSize });
    response.json({ ...envelope, meta: { ...envelope.meta, canCreate } });
  };

  const get: RequestHandler = async (request, response) => {
    const data = await getService().get(getBusinessContext(request), resourceId(request));
    response.json(createSuccessResponse(response, data));
  };

  const create: RequestHandler = async (request, response) => {
    const data = await getService().create(
      getBusinessContext(request),
      request.body as CreateProductInput,
      metadata(request, response),
    );
    response.status(201).json(createSuccessResponse(response, data));
  };

  const update: RequestHandler = async (request, response) => {
    const data = await getService().update(
      getBusinessContext(request),
      resourceId(request),
      request.body as UpdateProductInput,
      metadata(request, response),
    );
    response.json(createSuccessResponse(response, data));
  };

  const getPrices: RequestHandler = async (request, response) => {
    const data = await getService().getPrices(getBusinessContext(request), resourceId(request));
    response.json(createSuccessResponse(response, data));
  };

  const updatePrices: RequestHandler = async (request, response) => {
    const data = await getService().updatePrices(
      getBusinessContext(request),
      resourceId(request),
      request.body as UpdateProductPricesInput,
      metadata(request, response),
    );
    response.json(createSuccessResponse(response, data));
  };

  return { list, get, create, update, getPrices, updatePrices };
}
