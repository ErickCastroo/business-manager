import {
  Check,
  ChevronRight,
  Crown,
  Package,
  Receipt,
  Shield,
  ShieldCheck,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState } from 'react';

import type { MemberRole } from '@/features/members/api/members';
import { cn } from '@/lib/utils';

const roleGuide = new Map<string, { icon: LucideIcon; summary: string; description: string }>([
  [
    'OWNER',
    {
      icon: Crown,
      summary: 'Configuración y acceso del equipo',
      description:
        'Controla la configuración del negocio y quién puede entrar al equipo. Tiene acceso a todas las sucursales activas.',
    },
  ],
  [
    'ADMIN',
    {
      icon: Shield,
      summary: 'Supervisión de la operación',
      description:
        'Pensado para supervisar ventas, compras, inventario y finanzas. También permite consultar el equipo y el historial de actividad.',
    },
  ],
  [
    'CASHIER',
    {
      icon: Receipt,
      summary: 'Atención y ventas en caja',
      description:
        'Pensado para atender en caja, registrar ventas y consultar precios, existencias y clientes durante la atención.',
    },
  ],
  [
    'INVENTORY',
    {
      icon: Package,
      summary: 'Productos y existencias',
      description:
        'Pensado para mantener el catálogo, corregir existencias y mover mercancía entre almacenes.',
    },
  ],
  [
    'FINANCE',
    {
      icon: WalletCards,
      summary: 'Cobros, pagos y cuentas',
      description:
        'Pensado para dar seguimiento a lo que se cobra y se paga, registrar ingresos y gastos, y mover fondos entre cuentas.',
    },
  ],
]);

const roleOrder = new Map([...roleGuide.keys()].map((code, index) => [code, index]));

const permissionGroups = [
  {
    name: 'Negocio y sucursales',
    actions: {
      'business.read': 'Ver la información del negocio',
      'business.settings.manage': 'Cambiar la configuración general',
      'branches.read': 'Consultar sucursales',
      'branches.manage': 'Crear y editar sucursales',
    },
  },
  {
    name: 'Equipo y personal',
    actions: {
      'users.read': 'Ver los integrantes y sus accesos',
      'users.manage': 'Invitar personas, cambiar sus accesos y retirarlas del equipo',
      'employees.read': 'Consultar la ficha de los empleados',
      'employees.manage': 'Dar de alta y editar empleados',
      'employees.pay': 'Registrar pagos y anticipos a empleados',
    },
  },
  {
    name: 'Ventas y clientes',
    actions: {
      'sales.read': 'Consultar ventas',
      'sales.create': 'Registrar y completar ventas',
      'sales.change_price': 'Cambiar precios durante una venta',
      'sales.discount': 'Aplicar descuentos',
      'sales.cancel': 'Cancelar ventas completadas',
      'customers.read': 'Consultar clientes',
      'customers.manage': 'Dar de alta y editar clientes',
    },
  },
  {
    name: 'Productos e inventario',
    actions: {
      'products.read': 'Consultar el catálogo de productos',
      'products.manage': 'Crear y editar productos',
      'inventory.read': 'Ver existencias y movimientos de mercancía',
      'inventory.adjust': 'Registrar ajustes de existencias',
      'inventory.transfer': 'Mover mercancía entre almacenes',
    },
  },
  {
    name: 'Compras y proveedores',
    actions: {
      'purchases.read': 'Consultar compras',
      'purchases.create': 'Registrar y completar compras',
      'purchases.cancel': 'Cancelar compras completadas',
      'suppliers.read': 'Consultar proveedores',
      'suppliers.manage': 'Dar de alta y editar proveedores',
    },
  },
  {
    name: 'Cobros, pagos y cuentas',
    actions: {
      'receivables.read': 'Ver lo que los clientes deben',
      'receivables.collect': 'Registrar cobros de clientes',
      'payables.read': 'Ver lo que el negocio debe',
      'payables.pay': 'Registrar pagos de deudas del negocio',
      'finance.read': 'Ver cuentas y movimientos de dinero',
      'finance.transaction.create': 'Registrar ingresos y gastos manualmente',
      'finance.transfer': 'Transferir dinero entre cuentas',
      'finance.adjust': 'Registrar ajustes financieros',
    },
  },
  {
    name: 'Reportes e historial',
    actions: {
      'reports.read': 'Consultar reportes del negocio',
      'audit.read': 'Consultar el historial de actividad del negocio',
    },
  },
];

export function RolesAndPermissions({
  roles,
  currentRoleId,
}: {
  roles: readonly MemberRole[];
  currentRoleId: string;
}) {
  const headingId = useId();
  const panelId = useId();
  const [selectedId, setSelectedId] = useState(currentRoleId);
  const orderedRoles = [...roles].sort(
    (left, right) =>
      (roleOrder.get(left.code) ?? roleOrder.size) - (roleOrder.get(right.code) ?? roleOrder.size),
  );
  const selected = orderedRoles.find(({ id }) => id === selectedId) ?? orderedRoles[0];
  if (!selected) return null;

  const selectedGuide = roleGuide.get(selected.code);
  const assigned = new Set(selected.permissionCodes);
  const ownerOnlyActions = selected.code !== 'OWNER' && assigned.delete('users.manage');
  const visibleGroups = permissionGroups
    .map(({ name, actions }) => ({
      name,
      labels: Object.entries(actions)
        .filter(([code]) => assigned.has(code))
        .map(([, label]) => label),
    }))
    .filter(({ labels }) => labels.length > 0);
  const hasUnlabeledActions =
    visibleGroups.reduce((count, { labels }) => count + labels.length, 0) < assigned.size;

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-start gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
          <ShieldCheck aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id={headingId} className="text-base font-semibold text-slate-950">
            Roles y permisos
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            El rol define qué puede hacer cada persona. Las asignaciones de sucursal indican en
            cuáles puede trabajar.
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <div
          aria-label="Roles disponibles"
          role="group"
          className="grid content-start gap-2 border-b border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-2 lg:grid-cols-1 lg:border-r lg:border-b-0"
        >
          {orderedRoles.map((role) => {
            const guide = roleGuide.get(role.code);
            const Icon = guide?.icon ?? Shield;
            const active = role.id === selected.id;
            return (
              <button
                key={role.id}
                type="button"
                aria-controls={panelId}
                aria-pressed={active}
                onClick={() => setSelectedId(role.id)}
                className={cn(
                  'flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none',
                  active
                    ? 'border-blue-200 bg-blue-50 text-blue-900'
                    : 'border-transparent text-slate-800 hover:border-slate-200 hover:bg-white',
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn('size-4 shrink-0', active ? 'text-blue-700' : 'text-slate-500')}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{role.name}</span>
                  {guide && <span className="block text-xs text-slate-600">{guide.summary}</span>}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className={cn('size-4 shrink-0', active ? 'text-blue-700' : 'text-slate-400')}
                />
              </button>
            );
          })}
        </div>

        <div id={panelId} className="min-w-0 px-4 py-5 sm:px-5">
          <h3 className="text-lg font-semibold tracking-tight text-slate-950">{selected.name}</h3>
          {selectedGuide && (
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
              {selectedGuide.description}
            </p>
          )}
          {ownerOnlyActions && (
            <p className="mt-4 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-950">
              Solo el propietario puede invitar, cambiar accesos o retirar integrantes del equipo.
            </p>
          )}
          {visibleGroups.length > 0 && (
            <div className="mt-4 grid items-start gap-3 xl:grid-cols-2">
              {visibleGroups.map(({ name, labels }) => (
                <div key={name} className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="text-sm font-semibold text-slate-950">{name}</h4>
                  <ul className="mt-2 space-y-1.5">
                    {labels.map((label) => (
                      <li key={label} className="flex gap-2 text-sm leading-5 text-slate-700">
                        <Check
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-teal-700"
                        />
                        {label}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {hasUnlabeledActions && (
            <p className="mt-4 text-sm text-slate-600">
              Hay permisos asignados que todavía no tienen una descripción disponible.
            </p>
          )}
          {selected.permissionCodes.length === 0 && (
            <p className="mt-4 text-sm text-slate-600">Este rol aún no tiene permisos asignados.</p>
          )}
        </div>
      </div>
    </section>
  );
}
