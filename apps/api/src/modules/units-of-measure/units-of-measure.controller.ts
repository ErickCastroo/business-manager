import type {
  CreateUnitOfMeasureInput,
  UpdateUnitOfMeasureInput,
} from '@business-manager/contracts';
import type { RequestHandler } from 'express';

import { createSuccessResponse } from '../../shared/http/api-response.js';
import { getBusinessContext } from '../tenancy/business-context.js';
import { metadata, paginated, parsePage, resourceId } from '../tenancy/tenant.controller.js';
import type { UnitsOfMeasureService } from './units-of-measure.service.js';

export function createUnitsOfMeasureController(getService: () => UnitsOfMeasureService) {
  const list: RequestHandler = async (request, response) => {
    const page = parsePage(request);
    const { canCreate, ...result } = await getService().list(getBusinessContext(request), page);
    const envelope = paginated(response, result, page);
    response.json({ ...envelope, meta: { ...envelope.meta, canCreate } });
  };

  const create: RequestHandler = async (request, response) => {
    const data = await getService().create(
      getBusinessContext(request),
      request.body as CreateUnitOfMeasureInput,
      metadata(request, response),
    );
    response.status(201).json(createSuccessResponse(response, data));
  };

  const update: RequestHandler = async (request, response) => {
    const data = await getService().update(
      getBusinessContext(request),
      resourceId(request),
      request.body as UpdateUnitOfMeasureInput,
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
