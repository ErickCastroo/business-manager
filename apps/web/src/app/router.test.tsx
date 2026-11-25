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

function mockApi({
  signedIn = true,
  initialMemberships = [membership(firstBusiness, ['11', '12'])],
  forbidDirectory = false,
  emailAvailable = true,
  additionalMembers = 0,
  directoryUnavailable = (): boolean => false,
} = {}) {
  let loggedIn = signedIn;
  let memberships = initialMemberships;
  let branches = [mainBranch, northBranch, southBranch];
  let colleague = member;
  let colleagueRemoved = false;
  const ok = (data: unknown, status = 200) => Response.json({ data }, { status });
  const fetchMock = vi.fn(async (input: string, options?: RequestInit) => {
    const { pathname, searchParams } = new URL(input);
    const headers = new Headers(options?.headers);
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

  it('navigates to a prepared module from the sidebar', async () => {
    const { user } = renderRoute('/dashboard');

    await user.click(await screen.findByRole('link', { name: 'Inventario' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Inventario' }),
    ).toBeInTheDocument();
    expect(screen.getByText('El módulo de inventario está preparado')).toBeInTheDocument();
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
