import {
  createProductSchema,
  updateProductPricesSchema,
  updateProductSchema,
} from '@business-manager/contracts';
import { Router } from 'express';

import { getPrismaClient } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate-body.js';
import { createRequireAuth } from '../auth/auth.middleware.js';
import { disableAuthCaching } from '../auth/auth.routes.js';
import type { AuthSecurity } from '../auth/auth-security.js';
import { rejectUnexpectedQuery } from '../tenancy/tenant.controller.js';
import { requireBusiness } from '../tenancy/tenant.routes.js';
import { createProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

export function createProductsRouter(security: AuthSecurity) {
  const router = Router();
  let service: ProductsService | undefined;
  const controller = createProductsController(
    () => (service ??= new ProductsService(getPrismaClient())),
  );
  const read = requireBusiness('header', 'products.read');
  const manage = requireBusiness('header', 'products.manage');

  router.use(disableAuthCaching, createRequireAuth(security));
  router.get('/', read, controller.list);
  router.get('/:id', rejectUnexpectedQuery, read, controller.get);
  router.get('/:id/prices', rejectUnexpectedQuery, read, controller.getPrices);
  router.patch(
    '/:id/prices',
    rejectUnexpectedQuery,
    manage,
    validateBody(updateProductPricesSchema),
    controller.updatePrices,
  );
  router.post(
    '/',
    rejectUnexpectedQuery,
    manage,
    validateBody(createProductSchema),
    controller.create,
  );
  router.patch(
    '/:id',
    rejectUnexpectedQuery,
    manage,
    validateBody(updateProductSchema),
    controller.update,
  );
  return router;
}
