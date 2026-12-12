import type {
  CreateProductCategoryInput,
  UpdateProductCategoryInput,
} from '@business-manager/contracts';
import type { RequestHandler } from 'express';

import { createSuccessResponse } from '../../shared/http/api-response.js';
import { getBusinessContext } from '../tenancy/business-context.js';
import { metadata, paginated, parsePage, resourceId } from '../tenancy/tenant.controller.js';
import type { ProductCategoriesService } from './product-categories.service.js';

export function createProductCategoriesController(getService: () => ProductCategoriesService) {
  const list: RequestHandler = async (request, response) => {
    const page = parsePage(request);
    const { canCreate, ...result } = await getService().list(getBusinessContext(request), page);
    const envelope = paginated(response, result, page);
    response.json({ ...envelope, meta: { ...envelope.meta, canCreate } });
  };

  const create: RequestHandler = async (request, response) => {
    const data = await getService().create(
      getBusinessContext(request),
      request.body as CreateProductCategoryInput,
      metadata(request, response),
    );
    response.status(201).json(createSuccessResponse(response, data));
  };

  const update: RequestHandler = async (request, response) => {
    const data = await getService().update(
      getBusinessContext(request),
      resourceId(request),
      request.body as UpdateProductCategoryInput,
      metadata(request, response),
    );
    response.json(createSuccessResponse(response, data));
  };

  const remove: RequestHandler = async (request, response) => {
    const data = await getService().remove(
      getBusinessContext(request),
      resourceId(request),
      metadata(request, response),
    );
    response.json(createSuccessResponse(response, data));
  };

  return { list, create, update, remove };
}
