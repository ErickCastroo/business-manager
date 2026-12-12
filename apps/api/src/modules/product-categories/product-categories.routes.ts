import {
  createProductCategorySchema,
  updateProductCategorySchema,
} from '@business-manager/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { getPrismaClient } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate-body.js';
import { createRequireAuth } from '../auth/auth.middleware.js';
import { disableAuthCaching } from '../auth/auth.routes.js';
import type { AuthSecurity } from '../auth/auth-security.js';
import { rejectUnexpectedQuery } from '../tenancy/tenant.controller.js';
import { requireBusiness } from '../tenancy/tenant.routes.js';
import { createProductCategoriesController } from './product-categories.controller.js';
import { ProductCategoriesService } from './product-categories.service.js';

export function createProductCategoriesRouter(security: AuthSecurity) {
  const router = Router();
  let service: ProductCategoriesService | undefined;
  const controller = createProductCategoriesController(
    () => (service ??= new ProductCategoriesService(getPrismaClient())),
  );
  const manage = requireBusiness('header', 'products.manage');

  router.use(disableAuthCaching, createRequireAuth(security));
  router.get('/', requireBusiness('header', 'products.read'), controller.list);
  router.post(
    '/',
    rejectUnexpectedQuery,
    manage,
    validateBody(createProductCategorySchema),
    controller.create,
  );
  router.patch(
    '/:id',
    rejectUnexpectedQuery,
    manage,
    validateBody(updateProductCategorySchema),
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
