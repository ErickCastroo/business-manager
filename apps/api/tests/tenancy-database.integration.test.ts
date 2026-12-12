import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { getAuthConfig } from '../src/config/auth.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/lib/prisma.js';

const runId = randomUUID();
const unitsPath = '/api/v1/units-of-measure';
const productsPath = '/api/v1/products';
const emails = {
  first: `task006-${runId}-first@example.invalid`,
  second: `task006-${runId}-second@example.invalid`,
};
const app = createApp({
  auth: {
    config: getAuthConfig({
      JWT_ACCESS_SECRET: 'test-secret-with-at-least-thirty-two-characters',
      NODE_ENV: 'test',
    }),
  },
  exposeApiDocs: true,
});

const businessInput = {
  name: `Tarea 006 ${runId}`,
  baseCurrencyCode: 'MXN',
  timezone: 'America/Mazatlan',
  mainBranch: { name: 'Sucursal Centro', code: 'centro' },
};

it('documents tenant selection and denies unauthenticated requests', async () => {
  const anonymous = await request(app).get('/api/v1/businesses');
  expect(anonymous.status).toBe(401);
  expect(anonymous.body.error.code).toBe('AUTH_TOKEN_MISSING');
  const spec = await request(app).get('/openapi.json');
  expect(spec.body.paths['/api/v1/businesses'].post.responses).toHaveProperty('201');
  expect(spec.body.paths['/api/v1/branches/{id}'].get.parameters).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: 'X-Business-Id', required: true })]),
  );
  const categoriesPath = '/api/v1/product-categories';
  expect(spec.body.paths[categoriesPath].post.responses).toHaveProperty('201');
  expect(spec.body.paths[`${categoriesPath}/{id}`].patch.responses).toHaveProperty('200');
  expect(spec.body.paths[`${categoriesPath}/{id}`].delete.responses).toHaveProperty('409');
  expect((await request(app).get(categoriesPath)).status).toBe(401);
  expect(spec.body.paths[unitsPath].post.responses).toHaveProperty('201');
  expect(spec.body.paths[`${unitsPath}/{id}`].patch.responses).toHaveProperty('200');
  expect(spec.body.paths[`${unitsPath}/{id}`].delete.responses).toHaveProperty('409');
  expect((await request(app).get(unitsPath)).status).toBe(401);
  expect(spec.body.paths[productsPath].get.parameters).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: 'search', in: 'query' })]),
  );
  expect(spec.body.paths[productsPath].post.responses).toHaveProperty('201');
  expect(
    spec.body.paths[productsPath].post.requestBody.content['application/json'].schema.required,
  ).toEqual(['name', 'sku', 'unitId']);
  expect(spec.body.paths[`${productsPath}/{id}`].patch.responses).toHaveProperty('409');
  expect((await request(app).get(productsPath)).status).toBe(401);
  expect(spec.body.paths[`${productsPath}/{id}/prices`].get.responses).toHaveProperty('200');
  expect(spec.body.paths[`${productsPath}/{id}/prices`].patch.responses).toHaveProperty('409');
  expect((await request(app).get(`${productsPath}/1/prices`)).status).toBe(401);
});

describe.runIf(process.env.RUN_DATABASE_INTEGRATION === 'true')(
  'multiempresa en SQL Server',
  () => {
    async function register(email: string) {
      const response = await request(app).post('/api/v1/auth/register').send({
        email,
        firstName: 'Tarea 006',
        password: 'DatabasePassword7',
      });
      expect(response.status).toBe(201);
      return {
        id: BigInt(response.body.data.user.id),
        auth: `Bearer ${response.body.data.token.accessToken}`,
      };
    }

    afterAll(async () => {
      const prisma = getPrismaClient();
      try {
        await prisma.$transaction(async (tx) => {
          const users = await tx.user.findMany({
            where: { email: { in: Object.values(emails) } },
            select: { id: true },
          });
          const userIds = users.map(({ id }) => id);
          const businesses = await tx.business.findMany({
            where: { businessUsers: { some: { userId: { in: userIds }, isOwner: true } } },
            select: { id: true },
          });
          const businessIds = businesses.map(({ id }) => id);
          const businessScope = { businessId: { in: businessIds } };
          await tx.auditLog.deleteMany({ where: businessScope });
          await tx.productPrice.deleteMany({ where: businessScope });
          await tx.product.deleteMany({ where: businessScope });
          await tx.productCategory.deleteMany({ where: businessScope });
          await tx.unitOfMeasure.deleteMany({ where: businessScope });
          await tx.userBranchAccess.deleteMany({ where: businessScope });
          await tx.businessUser.deleteMany({ where: businessScope });
          await tx.rolePermission.deleteMany({ where: { role: businessScope } });
          await tx.role.deleteMany({ where: businessScope });
          await tx.branch.deleteMany({ where: businessScope });
          await tx.business.deleteMany({ where: { id: { in: businessIds } } });
          await tx.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
          await tx.user.deleteMany({ where: { id: { in: userIds } } });
        });
      } finally {
        await disconnectPrismaClient();
      }
    });

    it('provisions a business and enforces membership, role and branch access', async () => {
      const first = await register(emails.first);
      const second = await register(emails.second);
      const requestId = 'a'.repeat(100);
      const firstOnboarding = await request(app)
        .post('/api/v1/businesses')
        .set('Authorization', first.auth)
        .set('X-Request-Id', requestId)
        .send(businessInput);
      const secondOnboarding = await request(app)
        .post('/api/v1/businesses')
        .set('Authorization', second.auth)
        .send({ ...businessInput, baseCurrencyCode: 'USD' });
      expect(firstOnboarding.status).toBe(201);
      expect(secondOnboarding.status).toBe(201);
      const { business, mainBranch, businessUserId } = firstOnboarding.body.data;
      const other = secondOnboarding.body.data;
      const prisma = getPrismaClient();
      const stored = await prisma.business.findUniqueOrThrow({
        where: { id: BigInt(business.id) },
        include: {
          roles: { include: { rolePermissions: true } },
          auditLogs: true,
          businessUsers: true,
        },
      });
      expect(stored.roles.map(({ code }) => code)).toEqual(
        expect.arrayContaining(['OWNER', 'ADMIN', 'CASHIER', 'INVENTORY', 'FINANCE']),
      );
      expect(stored.roles.find(({ code }) => code === 'OWNER')?.rolePermissions).toHaveLength(36);
      expect(stored.businessUsers).toMatchObject([
        { id: BigInt(businessUserId), userId: first.id, isOwner: true },
      ]);
      expect(stored.auditLogs).toHaveLength(2);
      expect(firstOnboarding.body.meta.requestId).toBe(requestId);
      expect(stored.auditLogs.map((log) => log.requestId)).toEqual(
        Array(2).fill(requestId.slice(0, 80)),
      );
      expect(mainBranch).toMatchObject({
        businessId: business.id,
        code: 'CENTRO',
        isMain: true,
        timezone: businessInput.timezone,
      });

      const businesses = await request(app)
        .get('/api/v1/businesses?pageSize=1')
        .set('Authorization', first.auth);
      expect(businesses.body.data).toEqual([business]);
      expect(businesses.body.meta).toMatchObject({ page: 1, pageSize: 1, total: 1, totalPages: 1 });
      const foreignBusiness = await request(app)
        .get(`/api/v1/businesses/${other.business.id}`)
        .set('Authorization', first.auth);
      expect(foreignBusiness.status).toBe(404);
      const foreignSelection = await request(app)
        .get('/api/v1/branches')
        .set('Authorization', first.auth)
        .set('X-Business-Id', other.business.id);
      expect(foreignSelection.status).toBe(404);

      const owner = { Authorization: first.auth, 'X-Business-Id': String(business.id) };
      const invalid = await request(app)
        .post('/api/v1/branches')
        .set(owner)
        .send({ code: 'norte', name: 'Norte', businessId: other.business.id });
      expect(invalid.status).toBe(400);
      expect((await request(app).get('/api/v1/branches?pageSize=101').set(owner)).status).toBe(400);
      const created = await request(app)
        .post('/api/v1/branches')
        .set(owner)
        .send({ code: 'norte', name: 'Norte' });
      expect(created.status).toBe(201);
      const north = created.body.data;
      const duplicate = await request(app)
        .post('/api/v1/branches')
        .set(owner)
        .send({ code: 'NORTE', name: 'Duplicada' });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('BRANCH_CODE_ALREADY_EXISTS');
      const updated = await request(app)
        .patch(`/api/v1/branches/${north.id}`)
        .set(owner)
        .send({ name: 'Sucursal Norte' });
      expect(updated.status).toBe(200);
      expect(updated.body.data.name).toBe('Sucursal Norte');
      const updatedBusiness = await request(app)
        .patch(`/api/v1/businesses/${business.id}`)
        .set(owner)
        .send({ name: 'Nuevo nombre' });
      expect(updatedBusiness.status).toBe(200);
      expect(updatedBusiness.body.data.name).toBe('Nuevo nombre');
      const foreignBranch = await request(app)
        .get(`/api/v1/branches/${other.mainBranch.id}`)
        .set(owner);
      expect(foreignBranch.status).toBe(404);
      const foreignUpdate = await request(app)
        .patch(`/api/v1/branches/${other.mainBranch.id}`)
        .set(owner)
        .send({ name: 'Otro' });
      expect(foreignUpdate.status).toBe(404);

      const cashierRole = stored.roles.find(({ code }) => code === 'CASHIER');
      if (cashierRole === undefined) throw new Error('Missing cashier role.');
      const cashier = await prisma.businessUser.create({
        data: {
          businessId: stored.id,
          userId: second.id,
          roleId: cashierRole.id,
          isOwner: false,
          isActive: true,
        },
      });
      await prisma.userBranchAccess.create({
        data: {
          businessId: stored.id,
          businessUserId: cashier.id,
          branchId: BigInt(mainBranch.id),
        },
      });
      const limited = { Authorization: second.auth, 'X-Business-Id': String(business.id) };
      const visible = await request(app).get('/api/v1/branches').set(limited);
      expect(visible.body.data).toEqual([mainBranch]);
      expect((await request(app).get(`/api/v1/branches/${north.id}`).set(limited)).status).toBe(
        404,
      );
      expect(
        (
          await request(app)
            .patch(`/api/v1/branches/${mainBranch.id}`)
            .set(limited)
            .send({ name: 'Otro' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/businesses/${business.id}`)
            .set(limited)
            .send({ name: 'Otro' })
        ).status,
      ).toBe(403);

      const me = await request(app).get('/api/v1/auth/me').set('Authorization', first.auth);
      expect(me.body.data.memberships).toMatchObject([
        { branchIds: [mainBranch.id, north.id], isOwner: true },
      ]);
      const ownBranch = await request(app).get(`/api/v1/branches/${north.id}`).set(owner);
      expect(ownBranch.body.data.name).toBe('Sucursal Norte');
      expect(await prisma.auditLog.count({ where: { businessId: stored.id } })).toBe(5);

      const categoriesPath = '/api/v1/product-categories';
      const otherOwner = { Authorization: second.auth, 'X-Business-Id': String(other.business.id) };
      const createCategory = (scope: Record<string, string>, data: object) =>
        request(app).post(categoriesPath).set(scope).send(data);
      const primary = await createCategory(owner, { name: ' Bebidas ' });
      const foreign = await createCategory(otherOwner, { name: 'Bebidas' });
      expect(primary.status).toBe(201);
      expect(foreign.status).toBe(201);
      expect(primary.body.data).toMatchObject({ name: 'Bebidas', parent: null, isActive: true });
      expect((await createCategory(owner, { name: 'Bebidas' })).body.error.code).toBe(
        'PRODUCT_CATEGORY_NAME_ALREADY_EXISTS',
      );
      expect(
        (await createCategory(owner, { name: 'Ajena', parentId: foreign.body.data.id })).status,
      ).toBe(404);
      expect(
        (await createCategory(owner, { name: 'Ajena', businessId: other.business.id })).status,
      ).toBe(400);
      expect((await createCategory(limited, { name: 'Sin permiso' })).status).toBe(403);
      expect((await request(app).get(`${categoriesPath}?businessId=2`).set(owner)).status).toBe(
        400,
      );
      const child = await createCategory(owner, { name: 'Aguas', parentId: primary.body.data.id });
      expect(child.status).toBe(201);
      expect(child.body.data.parent).toEqual({ id: primary.body.data.id, name: 'Bebidas' });
      const catalog = await request(app).get(`${categoriesPath}?pageSize=1`).set(limited);
      expect(catalog.body.data).toEqual([child.body.data]);
      expect(catalog.body.meta).toMatchObject({ total: 2, totalPages: 2, canCreate: false });
      const otherCatalog = await request(app).get(categoriesPath).set(otherOwner);
      expect(otherCatalog.body.data).toEqual([foreign.body.data]);
      expect(otherCatalog.body.meta.canCreate).toBe(true);
      expect(
        await prisma.auditLog.count({
          where: { businessId: stored.id, entityType: 'ProductCategory', action: 'CREATE' },
        }),
      ).toBe(2);

      const primaryPath = `${categoriesPath}/${primary.body.data.id}`;
      const childPath = `${categoriesPath}/${child.body.data.id}`;
      expect(
        (await request(app).patch(primaryPath).set(limited).send({ name: 'Otro' })).status,
      ).toBe(403);
      expect((await request(app).delete(primaryPath).set(limited)).status).toBe(403);
      expect(
        (await request(app).patch(primaryPath).set(otherOwner).send({ name: 'Otro' })).status,
      ).toBe(404);
      expect((await request(app).delete(primaryPath).set(otherOwner)).status).toBe(404);
      expect((await request(app).patch(primaryPath).set(owner).send({ name: '   ' })).status).toBe(
        400,
      );
      expect(
        (await request(app).patch(childPath).set(owner).send({ name: 'Bebidas' })).status,
      ).toBe(409);
      const renamed = await request(app)
        .patch(primaryPath)
        .set(owner)
        .send({ name: 'Bebidas frías' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.data.name).toBe('Bebidas frías');
      const renamedCatalog = await request(app).get(categoriesPath).set(owner);
      expect(renamedCatalog.body.data[0].parent.name).toBe('Bebidas frías');
      const blocked = await request(app).delete(primaryPath).set(owner);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('PRODUCT_CATEGORY_HAS_CHILDREN');
      expect((await request(app).delete(childPath).set(owner)).body.data).toEqual({
        id: child.body.data.id,
        deleted: true,
      });
      const removed = await request(app).delete(primaryPath).set(owner);
      expect(removed.status).toBe(200);
      expect(removed.body.meta.requestId).toEqual(expect.any(String));
      expect((await request(app).delete(primaryPath).set(owner)).status).toBe(404);
      expect((await request(app).get(categoriesPath).set(owner)).body.data).toEqual([]);
      expect((await request(app).get(categoriesPath).set(otherOwner)).body.data).toEqual([
        foreign.body.data,
      ]);
      const catalogHistory = await prisma.auditLog.findMany({
        where: {
          businessId: stored.id,
          entityType: 'ProductCategory',
          entityId: primary.body.data.id,
        },
        orderBy: { id: 'asc' },
      });
      expect(catalogHistory.map(({ action }) => action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
      expect(JSON.parse(catalogHistory[2]?.beforeJson ?? '{}')).toMatchObject({
        name: 'Bebidas frías',
      });

      const kilogram = { name: 'Kilogramo', code: 'kg', decimalPlaces: 3, isActive: true };
      const createUnit = (scope: Record<string, string>, data: object) =>
        request(app).post(unitsPath).set(scope).send(data);
      const ownUnit = await createUnit(owner, kilogram);
      const foreignUnit = await createUnit(otherOwner, kilogram);
      expect(ownUnit.status).toBe(201);
      expect(foreignUnit.status).toBe(201);
      expect(ownUnit.body.data).toMatchObject({ ...kilogram, code: 'KG' });
      const duplicateUnit = await createUnit(owner, { ...kilogram, code: 'KG' });
      expect(duplicateUnit.status).toBe(409);
      expect(duplicateUnit.body.error.code).toBe('UNIT_OF_MEASURE_CODE_ALREADY_EXISTS');
      expect((await createUnit(owner, { ...kilogram, decimalPlaces: 4 })).status).toBe(400);
      expect((await createUnit(owner, { ...kilogram, businessId: other.business.id })).status).toBe(
        400,
      );
      expect((await createUnit(limited, kilogram)).status).toBe(403);

      const ownUnitPath = `${unitsPath}/${ownUnit.body.data.id}`;
      expect(
        (await request(app).patch(ownUnitPath).set(limited).send({ isActive: false })).status,
      ).toBe(403);
      expect((await request(app).delete(ownUnitPath).set(limited)).status).toBe(403);
      expect(
        (await request(app).patch(ownUnitPath).set(otherOwner).send({ isActive: false })).status,
      ).toBe(404);
      expect((await request(app).delete(ownUnitPath).set(otherOwner)).status).toBe(404);
      expect((await request(app).patch(ownUnitPath).set(owner).send({})).status).toBe(400);
      const units = await request(app).get(unitsPath).set(limited);
      expect(units.status).toBe(200);
      expect(units.body.data).toEqual([ownUnit.body.data]);
      expect(units.body.meta).toMatchObject({ total: 1, canCreate: false });
      const editedUnit = await request(app)
        .patch(ownUnitPath)
        .set(owner)
        .send({ name: 'Kilo', decimalPlaces: 2, isActive: false });
      expect(editedUnit.status).toBe(200);
      expect(editedUnit.body.data).toMatchObject({
        name: 'Kilo',
        code: 'KG',
        decimalPlaces: 2,
        isActive: false,
      });
      const removedUnit = await request(app).delete(ownUnitPath).set(owner);
      expect(removedUnit.status).toBe(200);
      expect(removedUnit.body.data).toEqual({ id: ownUnit.body.data.id, deleted: true });
      expect((await request(app).get(unitsPath).set(owner)).body.data).toEqual([]);
      expect((await request(app).get(unitsPath).set(otherOwner)).body.data).toEqual([
        foreignUnit.body.data,
      ]);
      const unitHistory = await prisma.auditLog.findMany({
        where: {
          businessId: stored.id,
          entityType: 'UnitOfMeasure',
          entityId: ownUnit.body.data.id,
        },
        orderBy: { id: 'asc' },
      });
      expect(unitHistory.map(({ action }) => action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
      expect(JSON.parse(unitHistory[2]?.beforeJson ?? '{}')).toEqual(editedUnit.body.data);

      const productCategory = await createCategory(owner, { name: 'Ferretería' });
      const productUnit = await createUnit(owner, {
        ...kilogram,
        name: 'Pieza',
        code: 'PZA',
        decimalPlaces: 0,
      });
      const productInput = {
        name: 'Tornillo',
        sku: 'tor_123',
        barcode: '00012345',
        categoryId: productCategory.body.data.id,
        unitId: productUnit.body.data.id,
        minimumStockDefault: '12.125',
      };
      const createProduct = (scope: Record<string, string>, data: object) =>
        request(app).post(productsPath).set(scope).send(data);
      const product = await createProduct(owner, productInput);
      expect(product.status).toBe(201);
      expect(product.body.data).toMatchObject({
        name: 'Tornillo',
        sku: 'TOR_123',
        barcode: '00012345',
        category: { id: productInput.categoryId, name: 'Ferretería' },
        unit: { id: productInput.unitId, name: 'Pieza', code: 'PZA' },
        minimumStockDefault: '12.125',
        trackInventory: true,
        isActive: true,
      });
      const otherProduct = await createProduct(otherOwner, {
        ...productInput,
        unitId: foreignUnit.body.data.id,
        categoryId: foreign.body.data.id,
      });
      expect(otherProduct.status).toBe(201);
      const duplicateProduct = await createProduct(owner, { ...productInput, sku: 'TOR_123' });
      expect(duplicateProduct.status).toBe(409);
      expect(duplicateProduct.body.error.code).toBe('PRODUCT_SKU_ALREADY_EXISTS');
      expect(
        (await createProduct(owner, { ...productInput, unitId: foreignUnit.body.data.id })).body
          .error.code,
      ).toBe('PRODUCT_UNIT_NOT_AVAILABLE');
      expect(
        (await createProduct(owner, { ...productInput, categoryId: foreign.body.data.id })).body
          .error.code,
      ).toBe('PRODUCT_CATEGORY_NOT_AVAILABLE');
      expect(
        (await createProduct(owner, { ...productInput, minimumStockDefault: '1.2345' })).status,
      ).toBe(400);
      expect(
        (await createProduct(owner, { ...productInput, minimumStockDefault: '-1' })).status,
      ).toBe(400);
      expect(
        (await createProduct(owner, { ...productInput, businessId: other.business.id })).status,
      ).toBe(400);
      expect((await createProduct(limited, productInput)).status).toBe(403);
      const relatedProduct = await createProduct(owner, { ...productInput, sku: 'TORX123' });
      expect(relatedProduct.status).toBe(201);
      const search = await request(app).get(productsPath).query({ search: 'TOR_123' }).set(limited);
      expect(search.status).toBe(200);
      expect(search.body.meta).toMatchObject({ canCreate: false, total: 1 });
      expect(search.body.data).toEqual([product.body.data]);
      const byBarcode = await request(app)
        .get(productsPath)
        .query({ search: '00012345' })
        .set(owner);
      expect(byBarcode.body.meta.total).toBe(2);

      const productPath = `${productsPath}/${product.body.data.id}`;
      expect((await request(app).get(productPath).set(limited)).body.data).toEqual(
        product.body.data,
      );
      expect((await request(app).get(productPath).set(otherOwner)).status).toBe(404);
      expect(
        (await request(app).patch(productPath).set(otherOwner).send({ isActive: false })).status,
      ).toBe(404);
      expect(
        (await request(app).patch(productPath).set(limited).send({ isActive: false })).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(productPath)
            .set(owner)
            .send({ unitId: foreignUnit.body.data.id })
        ).status,
      ).toBe(404);
      const disabledProduct = await request(app)
        .patch(productPath)
        .set(owner)
        .send({ isActive: false, categoryId: null, minimumStockDefault: '999999999999999.999' });
      expect(disabledProduct.status).toBe(200);
      expect(disabledProduct.body.data).toEqual({
        ...product.body.data,
        isActive: false,
        category: null,
        minimumStockDefault: '999999999999999.999',
      });
      const inactiveProducts = await request(app)
        .get(productsPath)
        .query({ status: 'inactive' })
        .set(owner);
      expect(inactiveProducts.body.data).toEqual([disabledProduct.body.data]);
      expect(
        (await request(app).delete(`${unitsPath}/${productInput.unitId}`).set(owner)).body.error
          .code,
      ).toBe('UNIT_OF_MEASURE_IN_USE');
      expect(
        (await request(app).delete(`${categoriesPath}/${productInput.categoryId}`).set(owner)).body
          .error.code,
      ).toBe('PRODUCT_CATEGORY_IN_USE');
      const productHistory = await prisma.auditLog.findMany({
        where: { businessId: stored.id, entityType: 'Product', entityId: product.body.data.id },
        orderBy: { id: 'asc' },
      });
      expect(productHistory.map(({ action }) => action)).toEqual(['CREATE', 'UPDATE']);
      expect(JSON.parse(productHistory[1]?.afterJson ?? '{}')).toEqual(disabledProduct.body.data);
      const reactivatedProduct = await request(app)
        .patch(productPath)
        .set(owner)
        .send({ isActive: true });
      expect(reactivatedProduct.status).toBe(200);
      expect(reactivatedProduct.body.data).toEqual({
        ...disabledProduct.body.data,
        isActive: true,
      });

      const pricesPath = `${productPath}/prices`;
      const getPrices = (scope: Record<string, string>) => request(app).get(pricesPath).set(scope);
      const patchPrices = (scope: Record<string, string>, body: object) =>
        request(app).patch(pricesPath).set(scope).send(body);
      expect((await getPrices(limited)).body.data).toEqual({ MXN: null, USD: null });
      expect((await getPrices(otherOwner)).status).toBe(404);
      expect((await patchPrices(otherOwner, { MXN: '100' })).status).toBe(404);
      expect((await patchPrices(limited, { MXN: '100' })).status).toBe(403);
      for (const invalid of [
        {},
        { MXN: 100 },
        { USD: '-1' },
        { USD: '5.00001' },
        { EUR: '100' },
        { MXN: '100', businessId: other.business.id },
      ]) {
        expect((await patchPrices(owner, invalid)).status).toBe(400);
      }

      const savedPrices = { MXN: '999999999999999.9999', USD: '2.5000' };
      const priced = await patchPrices(owner, { ...savedPrices, USD: '2.5' });
      expect(priced.status).toBe(200);
      expect(priced.body.data).toEqual(savedPrices);
      expect(priced.body.meta.requestId).toEqual(expect.any(String));
      expect((await getPrices(limited)).body.data).toEqual(savedPrices);
      expect((await patchPrices(owner, { USD: '2.50' })).body.data).toEqual(savedPrices);
      expect((await patchPrices(owner, { USD: '0' })).body.data).toEqual({
        ...savedPrices,
        USD: '0.0000',
      });
      expect((await patchPrices(owner, { USD: null })).body.data).toEqual({
        ...savedPrices,
        USD: null,
      });
      expect((await getPrices(owner)).body.data).toEqual({ ...savedPrices, USD: null });
      const priceHistory = await prisma.auditLog.findMany({
        where: {
          businessId: stored.id,
          entityType: 'ProductPrices',
          entityId: product.body.data.id,
        },
        orderBy: { id: 'asc' },
      });
      expect(priceHistory).toHaveLength(3);
      expect(JSON.parse(priceHistory[0]?.beforeJson ?? '{}')).toEqual({ MXN: null, USD: null });
      expect(JSON.parse(priceHistory[2]?.afterJson ?? '{}')).toEqual({ ...savedPrices, USD: null });

      const concurrentPath = `${productsPath}/${relatedProduct.body.data.id}/prices`;
      const writes = await Promise.all([
        request(app).patch(concurrentPath).set(owner).send({ MXN: '10.0001' }),
        request(app).patch(concurrentPath).set(owner).send({ USD: '1.0002' }),
      ]);
      expect(writes.map(({ status }) => status)).toEqual([200, 200]);
      expect((await request(app).get(concurrentPath).set(owner)).body.data).toEqual({
        MXN: '10.0001',
        USD: '1.0002',
      });
    }, 15_000);
  },
);
