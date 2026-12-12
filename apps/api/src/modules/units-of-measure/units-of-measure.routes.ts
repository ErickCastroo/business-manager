import { createUnitOfMeasureSchema, updateUnitOfMeasureSchema } from '@business-manager/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { getPrismaClient } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate-body.js';
import { createRequireAuth } from '../auth/auth.middleware.js';
import { disableAuthCaching } from '../auth/auth.routes.js';
import type { AuthSecurity } from '../auth/auth-security.js';
import { rejectUnexpectedQuery } from '../tenancy/tenant.controller.js';
import { requireBusiness } from '../tenancy/tenant.routes.js';
import { createUnitsOfMeasureController } from './units-of-measure.controller.js';
import { UnitsOfMeasureService } from './units-of-measure.service.js';

export function createUnitsOfMeasureRouter(security: AuthSecurity) {
  const router = Router();
  let service: UnitsOfMeasureService | undefined;
  const controller = createUnitsOfMeasureController(
    () => (service ??= new UnitsOfMeasureService(getPrismaClient())),
  );
  const manage = requireBusiness('header', 'products.manage');

  router.use(disableAuthCaching, createRequireAuth(security));
  router.get('/', requireBusiness('header', 'products.read'), controller.list);
  router.post(
    '/',
    rejectUnexpectedQuery,
    manage,
    validateBody(createUnitOfMeasureSchema),
    controller.create,
  );
  router.patch(
    '/:id',
    rejectUnexpectedQuery,
    manage,
    validateBody(updateUnitOfMeasureSchema),
    controller.update,
  );
  router.delete(
    '/:id',
    rejectUnexpectedQuery,
    manage,
    validateBody(z.strictObject({}).optional()),
    controller.remove,
  );
  return router;
}
