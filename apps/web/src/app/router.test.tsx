import type {
  ProductCategoryData,
  ProductData,
  ProductPricesData,
  UnitOfMeasureData,
} from '@business-manager/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppProviders } from '@/app/providers';
import { appRoutes } from '@/app/router';

const account = {
  id: '1',
  firstName: 'Alicia',
  lastName: 'Pérez',
  email: 'alicia@example.test',
  phone: null,
  createdAt: '2026-11-18T12:00:00.000Z',
};
const token = { accessToken: 'test-access-token', expiresIn: 900, tokenType: 'Bearer' };
const code = 'A'.repeat(43);
const ownerRole = { id: '5', code: 'OWNER', name: 'Propietario' };
const editorRole = { id: '6', code: 'ADMIN', name: 'Administrador' };
const cashierRole = { id: '7', code: 'CASHIER', name: 'Cajero' };
const member = {
  id: '22',
  businessId: '10',
  email: 'caja@example.test',
  firstName: 'Daniel',
  lastName: null,
  role: cashierRole,
  branchIds: ['11'],
  isOwner: false,
  isActive: true,
};
const firstBusiness = {
  id: '10',
  name: 'Ferretería Centro',
  baseCurrencyCode: 'MXN',
  timezone: 'America/Mazatlan',
};
const secondBusiness = {
  ...firstBusiness,
  id: '20',
  name: 'Ferretería Sur',
  baseCurrencyCode: 'USD',
};
const mainBranch = {
  id: '11',
  businessId: '10',
  name: 'Centro',
  code: 'CENTRO',
  timezone: 'America/Mazatlan',
  isMain: true,
};
const northBranch = { ...mainBranch, id: '12', name: 'Norte', code: 'NORTE', isMain: false };
const southBranch = { ...mainBranch, id: '21', businessId: '20', name: 'Sur', code: 'SUR' };
const membership = (business: typeof firstBusiness, branchIds: string[]) => ({
  branchIds,
  business,
  businessUserId: business.id,
  isOwner: true,
  role: ownerRole,
});

const sampleProduct: ProductData = {
  id: '70',
  name: 'Tornillo',
  sku: 'TOR',
  barcode: null,
  description: null,
  category: null,
  unit: { id: '60', code: 'PZA', name: 'Pieza' },
  isActive: true,
  trackInventory: false,
  minimumStockDefault: '0.000',
};

function mockApi({
  signedIn = true,
  initialMemberships = [membership(firstBusiness, ['11', '12'])],
  forbidDirectory = false,
  emailAvailable = true,
  additionalMembers = 0,
  directoryUnavailable = (): boolean => false,
  canCreateCategories = true,
  initialCategories = [] as ProductCategoryData[],
  canCreateUnits = true,
  initialUnits = [] as UnitOfMeasureData[],
  canManageProducts = true,
  initialProducts = [] as ProductData[],
  initialPrices = { MXN: null, USD: null } as ProductPricesData,
} = {}) {
  let loggedIn = signedIn;
  let memberships = initialMemberships;
  let branches = [mainBranch, northBranch, southBranch];
  let colleague = member;
  let colleagueRemoved = false;
  let units = initialUnits;
  let products = initialProducts;
  let prices = initialPrices;
  const categoriesByBusiness = new Map<string | null, ProductCategoryData[]>([
    ['10', initialCategories],
  ]);
  const ok = (data: unknown, status = 200) => Response.json({ data }, { status });
  const fetchMock = vi.fn(async (input: string, options?: RequestInit) => {
    const { pathname, searchParams } = new URL(input);
    const headers = new Headers(options?.headers);
    if (/^\/api\/v1\/products\/\d+\/prices$/.test(pathname)) {
      expect(headers.get('x-business-id')).toBe('10');
      if (options?.method === 'PATCH') prices = { ...prices, ...JSON.parse(String(options.body)) };
      return ok(prices);
    }
    if (/^\/api\/v1\/products(?:\/\d+)?$/.test(pathname)) {
      expect(headers.get('x-business-id')).toBe('10');
      if (options?.method === 'POST') {
        const { categoryId, unitId, ...input } = JSON.parse(String(options.body));
        const unit = units.find((row) => row.id === unitId);
        const category = initialCategories.find((row) => row.id === categoryId);
        if (!unit) throw new Error('Missing unit fixture.');
        const row: ProductData = {
          ...input,
          id: '70',
          sku: String(input.sku).toUpperCase(),
          unit: { id: unit.id, name: unit.name, code: unit.code },
          category: category ? { id: category.id, name: category.name } : null,
        };
        products = [...products, row];
        return ok(row, 201);
      }
      const id = /^\/api\/v1\/products\/(\d+)$/.exec(pathname)?.[1];
      if (id) {
        const product = products.find((row) => row.id === id);
        if (!product) throw new Error('Missing product fixture.');
        if (options?.method !== 'PATCH') return ok(product);
        const updated = { ...product, ...JSON.parse(String(options.body)) };
        products = products.map((row) => (row.id === id ? updated : row));
        return ok(updated);
      }
      const search = searchParams.get('search')?.toUpperCase();
      const status = searchParams.get('status');
      const data = products.filter(
        (row) =>
          (!status || row.isActive === (status === 'active')) &&
          (!search ||
            [row.name, row.sku, row.barcode].some((value) =>
              value?.toUpperCase().includes(search),
            )),
      );
      return Response.json({ data, meta: { total: data.length, canCreate: canManageProducts } });
    }
    if (/^\/api\/v1\/units-of-measure(?:\/\d+)?$/.test(pathname)) {
      expect(headers.get('x-business-id')).toBe('10');
      if (options?.method === 'POST') {
        const input = JSON.parse(String(options.body));
        const unit = { ...input, code: String(input.code).toUpperCase(), id: '60' };
        units = [...units, unit];
        return ok(unit, 201);
      }
      const id = pathname.split('/').at(-1);
      if (options?.method === 'PATCH') {
        const existing = units.find((unit) => unit.id === id);
        const updated = { ...existing, ...JSON.parse(String(options.body)) };
        units = units.map((unit) => (unit.id === id ? updated : unit));
        return ok(updated);
      }
      if (options?.method === 'DELETE') {
        units = units.filter((unit) => unit.id !== id);
        return ok({ id, deleted: true });
      }
      return Response.json({
        data: units,
        meta: { total: units.length, canCreate: canCreateUnits },
      });
    }
    const categoryId = /^\/api\/v1\/product-categories\/(\d+)$/.exec(pathname)?.[1];
    if (categoryId) {
      const activeBusiness = headers.get('x-business-id');
      const data = categoriesByBusiness.get(activeBusiness) ?? [];
      const category = data.find(({ id }) => id === categoryId);
      if (!category) throw new Error('Category fixture is missing.');
      if (options?.method === 'PATCH') {
        const { name } = JSON.parse(String(options.body));
        if (data.some((row) => row.id !== categoryId && row.name === name)) {
          return Response.json(
            {
              error: {
                code: 'PRODUCT_CATEGORY_NAME_ALREADY_EXISTS',
                message: 'Ya existe una categoría con ese nombre en el negocio.',
                requestId: 'category-edit-request',
              },
            },
            { status: 409 },
          );
        }
        const updated = { ...category, name };
        categoriesByBusiness.set(
          activeBusiness,
          data.map((row) =>
            row.id === categoryId
              ? updated
              : row.parent?.id === categoryId
                ? { ...row, parent: { id: categoryId, name } }
                : row,
          ),
        );
        return ok(updated);
      }
      if (options?.method === 'DELETE') {
        if (data.some(({ parent }) => parent?.id === categoryId)) {
          return Response.json(
            {
              error: {
                code: 'PRODUCT_CATEGORY_HAS_CHILDREN',
                message: 'Elimina primero las subcategorías de esta categoría.',
                requestId: 'category-delete-request',
              },
            },
            { status: 409 },
          );
        }
        categoriesByBusiness.set(
          activeBusiness,
          data.filter(({ id }) => id !== categoryId),
        );
        return ok({ id: categoryId, deleted: true });
      }
    }
    switch (pathname) {
      case '/api/v1/auth/refresh':
        return loggedIn
          ? ok({ token })
          : Response.json(
              { error: { code: 'AUTH_REFRESH_MISSING', message: 'Inicia sesión.' } },
              { status: 401 },
            );
      case '/api/v1/auth/login':
      case '/api/v1/auth/register':
        loggedIn = true;
        return ok({ token, user: account }, pathname.endsWith('/register') ? 201 : 200);
      case '/api/v1/auth/me':
        expect(headers.get('authorization')).toBe('Bearer test-access-token');
        return ok({ user: account, memberships });
      case '/api/v1/auth/logout':
        loggedIn = false;
        return ok({ loggedOut: true });
      case '/api/v1/businesses': {
        const body = JSON.parse(String(options?.body));
        const business = { ...firstBusiness, name: body.name };
        const branch = { ...mainBranch, name: body.mainBranch.name };
        memberships = [membership(business, [branch.id])];
        branches = [branch];
        return ok({ business, mainBranch: branch, businessUserId: '10' }, 201);
      }
      case '/api/v1/branches':
        return Response.json({
          data: branches.filter((branch) => branch.businessId === headers.get('x-business-id')),
          meta: { totalPages: 1 },
        });
      case '/api/v1/roles':
        if (forbidDirectory) {
          return Response.json(
            { error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.' } },
            { status: 403 },
          );
        }
        return ok([
          { ...ownerRole, permissionCodes: ['users.read', 'users.manage'] },
          { ...editorRole, permissionCodes: ['users.read', 'users.manage'] },
          {
            ...cashierRole,
            permissionCodes: ['business.read', 'sales.create', 'customers.read'],
          },
        ]);
      case '/api/v1/product-categories': {
        const activeBusiness = headers.get('x-business-id');
        const data = categoriesByBusiness.get(activeBusiness) ?? [];
        if (options?.method === 'POST') {
          const input = JSON.parse(String(options.body));
          const parent = data.find(({ id }) => id === input.parentId);
          const category = {
            id: String(30 + data.length),
            name: input.name,
            isActive: true,
            parent: parent ? { id: parent.id, name: parent.name } : null,
          };
          categoriesByBusiness.set(activeBusiness, [...data, category]);
          return ok(category, 201);
        }
        return Response.json({
          data,
          meta: { total: data.length, canCreate: canCreateCategories },
        });
      }
      case '/api/v1/users': {
        if (directoryUnavailable()) {
          return Response.json(
            {
              error: {
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Detalle interno de prueba',
                requestId: 'users-test-503',
              },
            },
            { status: 503 },
          );
        }
        const data = [
          {
            ...member,
            id: '10',
            email: account.email,
            firstName: account.firstName,
            isOwner: true,
            role: ownerRole,
          },
          ...(colleagueRemoved ? [] : [colleague]),
          ...Array.from({ length: additionalMembers }, (_, index) => ({
            ...member,
            id: String(30 + index),
            email: `cuenta-${index + 1}@example.test`,
          })),
        ].filter((row) => row.businessId === headers.get('x-business-id'));
        const page = Number(searchParams.get('page') ?? 1);
        const pageSize = Number(searchParams.get('pageSize') ?? 25);
        const offset = (page - 1) * pageSize;
        return Response.json({
          data: data.slice(offset, offset + pageSize),
          meta: {
            page,
            pageSize,
            total: data.length,
            totalPages: Math.ceil(data.length / pageSize),
          },
        });
      }
      case '/api/v1/users/invitations':
        return ok({ invitationCode: code, expiresAt: '2026-12-01T12:00:00.000Z' }, 201);
      case '/api/v1/users/invitations/email':
        return emailAvailable
          ? ok({ sent: true, expiresAt: '2026-12-01T12:00:00.000Z' }, 201)
          : Response.json(
              { error: { code: 'INVITATION_EMAIL_UNAVAILABLE', message: 'SMTP unavailable.' } },
              { status: 503 },
            );
      case '/api/v1/users/invitations/accept':
        memberships = [
          ...memberships,
          {
            ...membership(secondBusiness, ['21']),
            role: cashierRole,
            isOwner: false,
          },
        ];
        return ok({ ...member, businessId: '20', branchIds: ['21'], email: account.email }, 201);
      case '/api/v1/users/22': {
        if (options?.method === 'DELETE') {
          colleagueRemoved = true;
          return ok({ id: colleague.id, removed: true });
        }
        const changes = JSON.parse(String(options?.body));
        colleague = {
          ...colleague,
          ...changes,
          ...(changes.roleId === '6' && { role: editorRole }),
        };
        // The member response includes the role summary rather than a separate roleId.
        const { roleId: _roleId, ...data } = colleague as typeof member & { roleId?: string };
        colleague = data;
        return ok(data);
      }
      default:
        throw new Error(`Unexpected API request: ${pathname}`);
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  mockApi();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRoute(path: string, routes: RouteObject[] = appRoutes) {
  const router = createMemoryRouter(routes, {
    initialEntries: [path],
  });
  const user = userEvent.setup();

  const view = render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );

  return { router, user, unmount: view.unmount };
}

describe('application router', () => {
  it('renders the Dashboard inside the administrative shell', async () => {
    renderRoute('/dashboard');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Panel de control' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
    expect(screen.getByText('Ventas de hoy')).toBeInTheDocument();
    expect(screen.getAllByText('Sin datos')).toHaveLength(4);
  });

  it('opens inventory categories from the sidebar', async () => {
    const { user } = renderRoute('/dashboard');

    await user.click(await screen.findByRole('link', { name: 'Inventario' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Inventario' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Aún no hay categorías de productos.')).toBeVisible();
  });

  it('creates a category and a subcategory in the active business', async () => {
    const api = mockApi();
    const { user } = renderRoute('/inventory');
    await screen.findByRole('table', { name: 'Categorías de productos' });
    await user.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    let form = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await user.click(within(form).getByRole('button', { name: 'Guardar categoría' }));
    expect(within(form).getByText('Escribe el nombre de la categoría.')).toBeVisible();
    await user.type(within(form).getByRole('textbox', { name: 'Nombre' }), ' Bebidas ');
    await user.click(within(form).getByRole('button', { name: 'Guardar categoría' }));
    await user.click(await screen.findByRole('button', { name: 'Acciones de Bebidas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Agregar subcategoría' }));
    form = await screen.findByRole('dialog', { name: 'Nueva subcategoría' });
    expect(form).toHaveTextContent('Categoría principal Bebidas');
    await user.type(within(form).getByRole('textbox', { name: 'Nombre' }), 'Aguas');
    await user.click(within(form).getByRole('button', { name: 'Guardar categoría' }));
    expect(await screen.findByRole('row', { name: /Aguas Bebidas/ })).toBeVisible();
    const writes = api.mock.calls.filter(
      ([url, options]) => url.endsWith('/product-categories') && options?.method === 'POST',
    );
    expect(writes.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
      { name: 'Bebidas' },
      { name: 'Aguas', parentId: '30' },
    ]);
    expect(writes.map(([, options]) => new Headers(options?.headers).get('x-business-id'))).toEqual(
      ['10', '10'],
    );
  });

  it('renames categories and confirms deletion while protecting parents with children', async () => {
    const main = { id: '40', name: 'Bebidas', parent: null, isActive: true };
    const sub = {
      id: '41',
      name: 'Aguas',
      parent: { id: main.id, name: main.name },
      isActive: true,
    };
    const api = mockApi({ initialCategories: [main, sub] });
    const { user } = renderRoute('/inventory');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    async function selectAction(category: string, action: string) {
      await user.click(await screen.findByRole('button', { name: `Acciones de ${category}` }));
      await user.click(await screen.findByRole('menuitem', { name: action }));
    }

    await selectAction('Bebidas', 'Editar');
    const editor = await screen.findByRole('dialog', { name: 'Editar categoría' });
    const name = within(editor).getByRole('textbox', { name: 'Nombre' });
    expect(name).toHaveValue('Bebidas');
    await user.clear(name);
    await user.type(name, 'Aguas');
    await user.click(within(editor).getByRole('button', { name: 'Guardar categoría' }));
    const editAlert = await within(editor).findByRole('alert');
    expect(editAlert).toHaveTextContent('No se pudo guardar «Aguas».');
    expect(editAlert).not.toHaveTextContent('category-edit-request');
    await user.clear(name);
    await user.type(name, 'Bebidas frías');
    await user.click(within(editor).getByRole('button', { name: 'Guardar categoría' }));
    expect(await screen.findByRole('row', { name: /Aguas Bebidas frías/ })).toBeVisible();
    await selectAction('Bebidas frías', 'Eliminar');
    let confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar categoría?' });
    expect(confirmation).toHaveTextContent('Bebidas frías');
    await user.click(within(confirmation).getByRole('button', { name: 'Eliminar categoría' }));
    const deleteAlert = await within(confirmation).findByRole('alert');
    expect(deleteAlert).toHaveTextContent(
      '«Bebidas frías» tiene subcategorías. Elimínalas primero.',
    );
    expect(deleteAlert).not.toHaveTextContent('category-delete-request');
    await user.click(within(confirmation).getByRole('button', { name: 'Cancelar' }));
    await selectAction('Aguas', 'Eliminar');
    confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar categoría?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Cancelar' }));
    expect(
      api.mock.calls.some(
        ([url, options]) => url.endsWith('/product-categories/41') && options?.method === 'DELETE',
      ),
    ).toBe(false);
    await selectAction('Aguas', 'Eliminar');
    confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar categoría?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Eliminar categoría' }));
    expect(await screen.findByText('Categoría «Aguas» eliminada.')).toBeVisible();
    expect(screen.queryByRole('row', { name: /Aguas/ })).not.toBeInTheDocument();
    const writes = api.mock.calls.filter(
      ([, options]) => options?.method === 'DELETE' || options?.method === 'PATCH',
    );
    expect(writes.map(([, options]) => new Headers(options?.headers).get('x-business-id'))).toEqual(
      ['10', '10', '10', '10'],
    );
  });

  it('hides category creation when the active role only has read access', async () => {
    mockApi({ canCreateCategories: false });
    renderRoute('/inventory');
    await screen.findByRole('table', { name: 'Categorías de productos' });
    expect(screen.queryByRole('button', { name: 'Nueva categoría' })).not.toBeInTheDocument();
  });

  it('opens units from inventory and supports creating, deactivating and deleting one', async () => {
    const api = mockApi();
    const { user } = renderRoute('/inventory');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    await user.click(await screen.findByRole('link', { name: 'Unidades de medida' }));
    expect(await screen.findByRole('heading', { name: 'Unidades de medida' })).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Nueva unidad' }));
    const create = await screen.findByRole('dialog', { name: 'Nueva unidad' });
    await user.type(within(create).getByRole('textbox', { name: 'Nombre' }), 'Kilogramo');
    await user.type(within(create).getByRole('textbox', { name: 'Código' }), 'kg');
    await user.click(within(create).getByRole('combobox', { name: 'Decimales permitidos' }));
    await user.click(await screen.findByRole('option', { name: '3 · Ej. 1.125' }));
    await user.click(within(create).getByRole('button', { name: 'Guardar unidad' }));
    expect(await screen.findByRole('row', { name: /Kilogramo KG 3 Activa/ })).toBeVisible();

    async function selectAction(action: string) {
      await user.click(await screen.findByRole('button', { name: 'Acciones de Kilogramo' }));
      await user.click(await screen.findByRole('menuitem', { name: action }));
    }

    await selectAction('Editar');
    const edit = await screen.findByRole('dialog', { name: 'Editar unidad' });
    expect(within(edit).getByRole('textbox', { name: 'Código' })).toHaveValue('KG');
    await user.click(within(edit).getByRole('checkbox', { name: 'Unidad activa' }));
    await user.click(within(edit).getByRole('button', { name: 'Guardar unidad' }));
    expect(await screen.findByRole('row', { name: /Kilogramo KG 3 Inactiva/ })).toBeVisible();

    await selectAction('Eliminar');
    const confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar unidad?' });
    expect(confirmation).toHaveTextContent('Kilogramo');
    await user.click(within(confirmation).getByRole('button', { name: 'Eliminar unidad' }));
    expect(await screen.findByText('Unidad «Kilogramo» eliminada.')).toBeVisible();
    expect(screen.getByText('Aún no hay unidades de medida.')).toBeVisible();
    expect(
      api.mock.calls
        .filter(([url, options]) => url.includes('/units-of-measure') && options?.method)
        .map(([, options]) => options?.method),
    ).toEqual(['POST', 'PATCH', 'DELETE']);
  });

  it('shows units with read access and hides editing actions', async () => {
    mockApi({
      canCreateUnits: false,
      initialUnits: [{ id: '60', name: 'Pieza', decimalPlaces: 0, code: 'PZA', isActive: true }],
    });
    renderRoute('/inventory/units');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    expect(await screen.findByRole('row', { name: /Pieza PZA 0 Activa/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Nueva unidad' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acciones de Pieza' })).not.toBeInTheDocument();
  });

  it('creates, opens and deactivates a product with named catalog selections', async () => {
    const api = mockApi({
      initialCategories: [{ id: '40', name: 'Ferretería', isActive: true, parent: null }],
      initialUnits: [{ id: '60', name: 'Pieza', code: 'PZA', decimalPlaces: 0, isActive: true }],
    });
    const { user } = renderRoute('/inventory');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    await user.click(await screen.findByRole('link', { name: 'Productos' }));
    await user.click(await screen.findByRole('button', { name: 'Nuevo producto' }));
    const form = await screen.findByRole('dialog', { name: 'Nuevo producto' });
    await user.type(within(form).getByRole('textbox', { name: 'Nombre' }), 'Tornillo');
    await user.type(within(form).getByRole('textbox', { name: 'SKU' }), 'tor_123');
    await user.type(within(form).getByRole('textbox', { name: 'Código de barras' }), '00012345');
    await user.click(within(form).getByRole('combobox', { name: 'Categoría' }));
    await user.click(await screen.findByRole('option', { name: 'Ferretería' }));
    await user.click(within(form).getByRole('combobox', { name: 'Unidad de medida' }));
    await user.click(await screen.findByRole('option', { name: /Pieza/ }));
    const threshold = within(form).getByRole('textbox', { name: 'Stock mínimo' });
    await user.clear(threshold);
    await user.paste('12kg');
    expect(threshold).toHaveValue('');
    await user.type(threshold, '5,125');
    await user.type(threshold, 'a6.7');
    expect(threshold).toHaveValue('5,125');
    await user.click(within(form).getByRole('button', { name: 'Guardar producto' }));
    expect(
      await screen.findByRole('row', { name: /Tornillo TOR_123 Ferretería Pieza Activo/ }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Tornillo' }));
    const detail = await screen.findByRole('dialog', { name: 'Tornillo' });
    expect(await within(detail).findByText('00012345')).toBeVisible();
    expect(within(detail).getByText('5.125')).toBeVisible();
    await user.click(within(detail).getByRole('button', { name: 'Editar producto' }));
    const edit = await screen.findByRole('dialog', { name: 'Editar producto' });
    await user.click(within(edit).getByRole('checkbox', { name: 'Producto activo' }));
    await user.click(within(edit).getByRole('button', { name: 'Guardar producto' }));
    expect(
      await screen.findByRole('row', { name: /Tornillo TOR_123 Ferretería Pieza Inactivo/ }),
    ).toBeVisible();

    await user.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'no existe');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(
      await screen.findByText('No hay productos que coincidan con los filtros.'),
    ).toBeVisible();
    const writes = api.mock.calls.filter(
      ([url, options]) => /\/products(?:\/70)?$/.test(url) && options?.method,
    );
    expect(JSON.parse(String(writes[0]?.[1]?.body))).toMatchObject({
      categoryId: '40',
      unitId: '60',
      minimumStockDefault: '5.125',
      barcode: '00012345',
    });
    expect(JSON.parse(String(writes[1]?.[1]?.body))).toEqual({ isActive: false });
  });

  it('lets a read-only role open product details while hiding editing actions', async () => {
    mockApi({
      canManageProducts: false,
      initialProducts: [sampleProduct],
      initialPrices: { MXN: '75.4321', USD: null },
    });
    const { user } = renderRoute('/inventory/products');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    await user.click(await screen.findByRole('button', { name: 'Tornillo' }));
    const detail = await screen.findByRole('dialog', { name: 'Tornillo' });
    expect(await within(detail).findByText('Pieza (PZA)')).toBeVisible();
    expect(await within(detail).findByText(/75\.4321/)).toBeVisible();
    expect(
      within(detail).queryByRole('button', { name: 'Editar precios' }),
    ).not.toBeInTheDocument();
    expect(
      within(detail).queryByRole('button', { name: 'Editar producto' }),
    ).not.toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('button', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acciones de Tornillo' })).not.toBeInTheDocument();
  });

  it('sets a price and clears the other currency through the product details', async () => {
    const api = mockApi({
      initialProducts: [sampleProduct],
      initialPrices: { MXN: null, USD: '2.5000' },
    });
    const { user } = renderRoute('/inventory/products');
    await screen.findByRole('button', { name: 'Sucursal activa: Centro' });
    await user.click(await screen.findByRole('button', { name: 'Tornillo' }));
    const detail = await screen.findByRole('dialog', { name: 'Tornillo' });
    const panel = within(await within(detail).findByRole('region', { name: 'Precios de venta' }));
    await user.click(await panel.findByRole('button', { name: 'Editar precios' }));
    await user.type(panel.getByRole('textbox', { name: 'Precio en MXN' }), '125.4321');
    await user.click(panel.getByRole('button', { name: 'Guardar precios' }));
    expect(await panel.findByText('Precios guardados.')).toBeVisible();
    expect(panel.getByText(/125\.4321/)).toBeVisible();
    expect(panel.getByText(/2\.5000/)).toBeVisible();

    await user.click(panel.getByRole('button', { name: 'Editar precios' }));
    await user.clear(panel.getByRole('textbox', { name: 'Precio en USD' }));
    await user.click(panel.getByRole('button', { name: 'Guardar precios' }));
    expect(await panel.findByText('Sin precio')).toBeVisible();
    const writes = api.mock.calls.filter(
      ([url, options]) => url.endsWith('/products/70/prices') && options?.method === 'PATCH',
    );
    expect(writes.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
      { MXN: '125.4321' },
      { USD: null },
    ]);
  });

  it('opens the responsive navigation and closes it after navigating', async () => {
    const { user } = renderRoute('/dashboard');

    await user.click(await screen.findByRole('button', { name: 'Abrir menú' }));

    const dialog = await screen.findByRole('dialog', { name: 'Navegación principal' });
    const mobileNavigation = within(dialog).getByRole('navigation', {
      name: 'Navegación principal',
    });

    await user.click(within(mobileNavigation).getByRole('link', { name: 'Ventas' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Ventas' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Navegación principal' })).not.toBeInTheDocument();
  });

  it('renders a clear not-found page for unknown routes', async () => {
    renderRoute('/does-not-exist');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Esta página no existe' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Error 404')).toBeInTheDocument();
  });

  it('isolates a route failure and keeps the business navigation available', async () => {
    function withFailingSales(routes: RouteObject[]): RouteObject[] {
      return routes.map((route) => {
        if (route.path === 'sales') {
          return {
            ...route,
            loader: () => {
              throw new Error('Detalle interno de prueba');
            },
          };
        }
        return route.children ? { ...route, children: withFailingSales(route.children) } : route;
      });
    }
    const { user } = renderRoute('/dashboard', withFailingSales(appRoutes));
    await user.click(await screen.findByRole('link', { name: 'Ventas' }));
    expect(
      await screen.findByRole('heading', { name: 'No pudimos abrir esta pantalla' }),
    ).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Recargar pantalla' })).toBeEnabled();
    expect(screen.queryByText('Detalle interno de prueba')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ir al panel' }));
    expect(await screen.findByRole('heading', { name: 'Panel de control' })).toBeVisible();
  });

  it('redirects a guest and opens the dashboard after login', async () => {
    const api = mockApi({ signedIn: false });
    const { router, user } = renderRoute('/dashboard');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/login');
    await user.type(screen.getByLabelText('Correo electrónico'), 'alicia@example.test');
    await user.type(screen.getByLabelText('Contraseña'), 'TestPassword7');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Panel de control' })).toBeVisible();
    expect(api.mock.calls.find(([url]) => url.endsWith('/auth/login'))?.[1]).toMatchObject({
      credentials: 'include',
    });
  });

  it('registers a user and creates the first business and branch', async () => {
    const api = mockApi({ signedIn: false, initialMemberships: [] });
    const { user } = renderRoute('/registro');
    await user.click(await screen.findByRole('button', { name: 'Crear cuenta' }));
    expect(screen.getByText('El correo es obligatorio.')).toBeVisible();
    expect(api.mock.calls.some(([url]) => url.endsWith('/auth/register'))).toBe(false);
    await user.type(screen.getByLabelText('Nombre', { exact: true }), 'Alicia');
    await user.type(screen.getByLabelText('Correo electrónico'), 'alicia@example.test');
    await user.type(screen.getByLabelText('Contraseña'), 'TestPassword7');
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Configura tu negocio' })).toBeVisible();
    const currency = screen.getByRole('combobox', { name: 'Moneda base' });
    expect(currency).toHaveTextContent('MXN');
    currency.focus();
    await user.keyboard('{ArrowDown}');
    await screen.findByRole('option', { name: /Dólar estadounidense/ });
    await user.keyboard('{End}{Enter}');
    expect(currency).toHaveTextContent('USD');
    await user.type(screen.getByLabelText('Nombre del negocio'), 'Negocio nuevo');
    await user.click(screen.getByRole('button', { name: 'Crear negocio' }));
    expect(
      await screen.findByRole('button', { name: 'Negocio activo: Negocio nuevo' }),
    ).toBeVisible();
    expect(
      await screen.findByRole('button', { name: 'Sucursal activa: Sucursal principal' }),
    ).toBeVisible();
    const created = api.mock.calls.find(([url]) => url.endsWith('/businesses'))?.[1];
    expect(JSON.parse(String(created?.body))).toMatchObject({ baseCurrencyCode: 'USD' });
  });

  it('scopes branches to the active business and returns to login after logout', async () => {
    const api = mockApi({
      initialMemberships: [
        membership(firstBusiness, ['11', '12']),
        membership(secondBusiness, ['21']),
      ],
    });
    const { user } = renderRoute('/dashboard');
    await user.click(await screen.findByRole('button', { name: 'Sucursal activa: Centro' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Norte' }));
    expect(screen.getByRole('button', { name: 'Sucursal activa: Norte' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Negocio activo: Ferretería Centro' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /Ferretería Sur/ }));
    expect(await screen.findByRole('button', { name: 'Sucursal activa: Sur' })).toBeVisible();
    const requests = api.mock.calls
      .filter(([url]) => new URL(url).pathname.endsWith('/branches'))
      .map(([, request]) => new Headers(request?.headers).get('x-business-id'));
    expect(requests).toEqual(['10', '20']);

    await user.click(screen.getByRole('button', { name: 'Cuenta: Alicia Pérez' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Negocio activo/ })).not.toBeInTheDocument();
  });

  it('lets the owner issue a code and edit another membership in the active business', async () => {
    const api = mockApi();
    const { user } = renderRoute('/administration');
    await screen.findByRole('table', { name: 'Usuarios del negocio' });
    expect(
      screen.queryByRole('button', { name: 'Acciones de alicia@example.test' }),
    ).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Invitar usuario' }));
    let dialog = await screen.findByRole('dialog', { name: 'Invitar usuario' });
    await user.type(
      within(dialog).getByLabelText('Correo de la persona invitada'),
      'nuevo@example.test',
    );
    const role = within(dialog).getByRole('combobox', { name: 'Rol' });
    await user.click(within(dialog).getByRole('button', { name: 'Generar enlace' }));
    expect(role).toHaveAccessibleDescription('Selecciona un rol.');
    await user.click(role);
    await user.click(await screen.findByRole('option', { name: 'Cajero' }));
    await user.click(within(dialog).getByRole('checkbox', { name: /Norte/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Generar enlace' }));
    dialog = await screen.findByRole('dialog', { name: 'Invitación creada' });
    expect(within(dialog).getByLabelText('Enlace de invitación')).toHaveValue(
      `${window.location.origin}/registro?continuar=invitacion#codigo=${code}`,
    );
    await user.click(within(dialog).getByText('Ver código manual'));
    expect(within(dialog).getByLabelText('Código de un solo uso')).toHaveValue(code);
    const invitationRequest = api.mock.calls.find(([url]) =>
      url.endsWith('/users/invitations'),
    )?.[1];
    expect(new Headers(invitationRequest?.headers).get('x-business-id')).toBe('10');
    expect(JSON.parse(String(invitationRequest?.body))).toEqual({
      email: 'nuevo@example.test',
      roleId: '7',
      branchIds: ['12'],
    });
    await user.click(within(dialog).getByRole('button', { name: 'Listo' }));
    expect(screen.queryByLabelText('Código de un solo uso')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Acciones de caja@example.test' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    dialog = await screen.findByRole('dialog', { name: 'Editar acceso' });
    await user.click(within(dialog).getByRole('combobox', { name: 'Rol' }));
    await user.click(await screen.findByRole('option', { name: 'Administrador' }));
    await user.click(within(dialog).getByRole('checkbox', { name: /Centro/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: /Norte/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Acceso activo al negocio' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Acceso actualizado.')).toBeVisible();
    const change = api.mock.calls.find(([url]) => url.endsWith('/users/22'))?.[1];
    expect(new Headers(change?.headers).get('x-business-id')).toBe('10');
    expect(JSON.parse(String(change?.body))).toEqual({
      roleId: '6',
      branchIds: ['12'],
      isActive: false,
    });
    expect(await within(screen.getByRole('table')).findByText('Inactivo')).toBeVisible();
  });

  it('offers reversible access changes and requires confirmation before removing a member', async () => {
    const api = mockApi();
    const { user } = renderRoute('/administration');
    const openActions = async () =>
      user.click(await screen.findByRole('button', { name: 'Acciones de caja@example.test' }));
    await openActions();
    const row = screen.getByRole('row', { name: /caja@example\.test/ });
    await user.click(screen.getByRole('menuitem', { name: 'Desactivar' }));
    expect(await within(row).findByText('Inactivo')).toBeVisible();
    const toggle = api.mock.calls.find(([url]) => url.endsWith('/users/22'))?.[1];
    expect(toggle?.method).toBe('PATCH');
    expect(JSON.parse(String(toggle?.body))).toEqual({ isActive: false });
    expect(await screen.findByText('Acceso desactivado.')).toBeVisible();

    await openActions();
    await user.click(screen.getByRole('menuitem', { name: 'Activar' }));
    expect(await screen.findByText('Acceso reactivado.')).toBeVisible();
    expect(within(row).getByText('Activo')).toBeVisible();

    await openActions();
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar del equipo' }));
    let confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar del equipo?' });
    expect(confirmation).toHaveTextContent('caja@example.test');
    await user.click(within(confirmation).getByRole('button', { name: 'Cancelar' }));
    expect(api.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);

    await openActions();
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar del equipo' }));
    confirmation = await screen.findByRole('alertdialog', { name: '¿Eliminar del equipo?' });
    await user.click(within(confirmation).getByRole('button', { name: 'Eliminar del equipo' }));
    expect(await screen.findByText('Usuario eliminado del equipo.')).toBeVisible();
    const removal = api.mock.calls.find(([, options]) => options?.method === 'DELETE');
    expect(removal?.[0]).toMatch(/\/users\/22$/);
    expect(new Headers(removal?.[1]?.headers).get('x-business-id')).toBe('10');
    expect(row).not.toBeInTheDocument();
  });

  it('shows the directory read-only for an administrator and hides denied data for a cashier', async () => {
    mockApi({
      initialMemberships: [
        {
          ...membership(firstBusiness, ['11']),
          role: editorRole,
          isOwner: false,
        },
      ],
    });
    const view = renderRoute('/administration');
    expect(await screen.findByRole('table')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Invitar usuario' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acciones de/ })).not.toBeInTheDocument();
    view.unmount();

    const api = mockApi({ forbidDirectory: true });
    renderRoute('/administration');
    expect(await screen.findByRole('alert')).toHaveTextContent('Tu rol no tiene permiso');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => new URL(url).pathname.endsWith('/users'))).toBe(false);
  });

  it('explains the selected role and shows its actions in plain Spanish', async () => {
    const { user } = renderRoute('/administration');
    await screen.findByRole('table', { name: 'Usuarios del negocio' });
    const guide = await screen.findByRole('region', { name: 'Roles y permisos' });
    expect(within(guide).getByRole('button', { name: /^Propietario/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const manageTeam = 'Invitar personas, cambiar sus accesos y retirarlas del equipo';
    expect(within(guide).getByText(manageTeam)).toBeVisible();

    await user.click(within(guide).getByRole('button', { name: /^Administrador/ }));
    expect(within(guide).getByText('Ver los integrantes y sus accesos')).toBeVisible();
    expect(within(guide).getByText(/Solo el propietario puede invitar/)).toBeVisible();
    expect(within(guide).queryByText(manageTeam)).not.toBeInTheDocument();

    const cashier = within(guide).getByRole('button', { name: /^Cajero/ });
    await user.click(cashier);
    expect(cashier).toHaveAttribute('aria-pressed', 'true');
    expect(within(guide).getByRole('heading', { name: 'Ventas y clientes' })).toBeVisible();
    expect(within(guide).getByText('Registrar y completar ventas')).toBeVisible();
    expect(within(guide).getByText('Consultar clientes')).toBeVisible();
    expect(within(guide).queryByText('sales.create')).not.toBeInTheDocument();
    expect(within(guide).queryByText('Ver los integrantes y sus accesos')).not.toBeInTheDocument();
  });

  it('changes directory pages on the server and resets to the first page when resizing', async () => {
    const api = mockApi({ additionalMembers: 26 });
    const { user } = renderRoute('/administration');
    await screen.findByRole('table', { name: 'Usuarios del negocio' });
    expect(screen.getByText('1–25 de 28')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(await screen.findByText('26–28 de 28')).toBeVisible();
    expect(screen.getByText('Página 2 de 2')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();

    await user.click(screen.getByRole('combobox', { name: 'Filas por página' }));
    await user.click(await screen.findByRole('option', { name: '10' }));
    expect(await screen.findByText('1–10 de 28')).toBeVisible();
    expect(screen.getByText('Página 1 de 3')).toBeVisible();
    const resized = api.mock.calls.find(([url]) => url.endsWith('/users?page=1&pageSize=10'));
    expect(new Headers(resized?.[1]?.headers).get('x-business-id')).toBe('10');
  });

  it('shows a request reference and recovers from a directory server error', async () => {
    let unavailable = true;
    mockApi({ directoryUnavailable: () => unavailable });
    const { user } = renderRoute('/administration');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('El servidor no pudo completar la solicitud.');
    expect(alert).toHaveTextContent('Referencia users-test-503');
    expect(alert).not.toHaveTextContent('Detalle interno de prueba');
    unavailable = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table', { name: 'Usuarios del negocio' })).toBeVisible();
  });

  it('returns a guest to the invitation after login and selects the newly joined business', async () => {
    const api = mockApi({ signedIn: false, initialMemberships: [] });
    const { user, router } = renderRoute('/invitacion');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'href',
      '/registro?continuar=invitacion',
    );
    await user.type(screen.getByLabelText('Correo electrónico'), account.email);
    await user.type(screen.getByLabelText('Contraseña'), 'TestPassword7');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Aceptar invitación' })).toBeVisible();
    await user.type(screen.getByLabelText('Código de invitación'), code);
    await user.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    expect(
      await screen.findByRole('button', { name: 'Negocio activo: Ferretería Sur' }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/dashboard');
    const acceptance = api.mock.calls.find(([url]) => url.endsWith('/invitations/accept'))?.[1];
    expect(new Headers(acceptance?.headers).has('x-business-id')).toBe(false);
    expect(JSON.parse(String(acceptance?.body))).toEqual({ invitationCode: code });
  });

  it('offers a copyable link when email is unavailable and reports email success separately', async () => {
    const api = mockApi({ emailAvailable: false });
    const first = renderRoute('/administration');
    await screen.findByRole('table');
    await first.user.click(await screen.findByRole('button', { name: 'Invitar usuario' }));
    let dialog = await screen.findByRole('dialog', { name: 'Invitar usuario' });
    await first.user.type(
      within(dialog).getByLabelText('Correo de la persona invitada'),
      'nuevo@example.test',
    );
    await first.user.click(within(dialog).getByRole('combobox', { name: 'Rol' }));
    await first.user.click(await screen.findByRole('option', { name: 'Cajero' }));
    await first.user.click(within(dialog).getByRole('button', { name: 'Enviar invitación' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'El correo aún no está configurado. Puedes generar un enlace para compartirlo.',
    );
    await first.user.click(within(dialog).getByRole('button', { name: 'Generar enlace' }));
    dialog = await screen.findByRole('dialog', { name: 'Invitación creada' });
    await first.user.click(within(dialog).getByRole('button', { name: 'Copiar enlace' }));
    const copied = await navigator.clipboard.readText();
    expect(copied).toBe(`${window.location.origin}/registro?continuar=invitacion#codigo=${code}`);
    const emailCall = api.mock.calls.find(([url]) => url.endsWith('/invitations/email'))?.[1];
    expect(new Headers(emailCall?.headers).get('x-business-id')).toBe('10');
    first.unmount();

    mockApi();
    const second = renderRoute('/administration');
    await screen.findByRole('table');
    await second.user.click(await screen.findByRole('button', { name: 'Invitar usuario' }));
    dialog = await screen.findByRole('dialog', { name: 'Invitar usuario' });
    await second.user.type(
      within(dialog).getByLabelText('Correo de la persona invitada'),
      'nuevo@example.test',
    );
    await second.user.click(within(dialog).getByRole('combobox', { name: 'Rol' }));
    await second.user.click(await screen.findByRole('option', { name: 'Cajero' }));
    await second.user.click(within(dialog).getByRole('button', { name: 'Enviar invitación' }));
    expect(await screen.findByRole('dialog', { name: 'Invitación enviada' })).toBeVisible();
    expect(screen.queryByLabelText('Enlace de invitación')).not.toBeInTheDocument();
  });

  it('carries the email link through registration and consumes it only on confirmation', async () => {
    const api = mockApi({ signedIn: false, initialMemberships: [] });
    const { user, router } = renderRoute(`/registro?continuar=invitacion#codigo=${code}`);
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      `/login?continuar=invitacion#codigo=${code}`,
    );
    expect(router.state.location.hash).toBe(`#codigo=${code}`);
    await user.type(await screen.findByLabelText('Nombre', { exact: true }), 'Alicia');
    await user.type(screen.getByLabelText('Correo electrónico'), account.email);
    await user.type(screen.getByLabelText('Contraseña'), 'TestPassword7');
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    await screen.findByRole('heading', { name: 'Aceptar invitación' });
    expect(screen.queryByLabelText('Código de invitación')).not.toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => url.endsWith('/invitations/accept'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Aceptar invitación' }));
    expect(
      await screen.findByRole('button', { name: 'Negocio activo: Ferretería Sur' }),
    ).toBeVisible();
    expect(router.state.location.hash).toBe('');
    const acceptance = api.mock.calls.find(([url]) => url.endsWith('/invitations/accept'))?.[1];
    expect(JSON.parse(String(acceptance?.body))).toEqual({ invitationCode: code });
  });
});
