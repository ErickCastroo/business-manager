import type { UnitOfMeasureData } from '@business-manager/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';

import { PageHeader } from '@/components/page-header';
import { PermissionGuard } from '@/components/permission-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { useSession } from '@/features/auth/session-context';
import { deleteUnitOfMeasure, listUnitsOfMeasure } from '@/features/inventory/api/units-of-measure';
import {
  CatalogActions,
  DeleteCatalogItemDialog,
} from '@/features/inventory/components/catalog-actions';
import { InventoryNav } from '@/features/inventory/components/inventory-nav';
import { UnitEditor } from '@/features/inventory/components/unit-editor';
import type { ActiveTenant } from '@/features/tenancy/use-active-tenant';
import { ApiError, apiErrorMessage } from '@/lib/api';

const emptyUnits: UnitOfMeasureData[] = [];
const unitId = (row: UnitOfMeasureData) => row.id;

export function UnitsOfMeasurePage() {
  const { membership } = useOutletContext<Pick<ActiveTenant, 'membership'>>();
  const { profile } = useSession();
  if (!membership || !profile) return null;
  return (
    <UnitDirectory
      key={`${profile.user.id}:${membership.business.id}`}
      userId={profile.user.id}
      businessId={membership.business.id}
    />
  );
}

function UnitDirectory({ userId, businessId }: { userId: string; businessId: string }) {
  const { client } = useSession();
  const cache = useQueryClient();
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  const [editor, setEditor] = useState<UnitOfMeasureData | null>();
  const [deletion, setDeletion] = useState<UnitOfMeasureData>();
  const [notice, setNotice] = useState('');
  const key = ['tenant', userId, businessId, 'units-of-measure'] as const;
  const units = useQuery({
    queryKey: [...key, pagination.pageIndex, pagination.pageSize],
    queryFn: ({ signal }) =>
      listUnitsOfMeasure(client, businessId, pagination.pageIndex + 1, pagination.pageSize, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const canManage = !units.isError && units.data?.meta.canCreate === true;
  const {
    mutate: removeUnit,
    reset: resetDeletion,
    isPending: deleting,
    error: deletionError,
  } = useMutation({
    mutationFn: (unit: UnitOfMeasureData) => deleteUnitOfMeasure(client, businessId, unit.id),
    onSuccess: async (_, unit) => {
      if (units.data?.data.length === 1) {
        setPagination((page) => ({ ...page, pageIndex: Math.max(0, page.pageIndex - 1) }));
      }
      await cache.invalidateQueries({ queryKey: key });
      setDeletion(undefined);
      setNotice(`Unidad «${unit.name}» eliminada.`);
    },
  });
  const actionsDisabled = units.isPlaceholderData || deleting;
  const columns = useMemo<ColumnDef<UnitOfMeasureData>[]>(() => {
    const definitions: ColumnDef<UnitOfMeasureData>[] = [
      {
        id: 'name',
        header: 'Unidad',
        cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.name}</span>,
      },
      { accessorKey: 'code', header: 'Código' },
      { accessorKey: 'decimalPlaces', header: 'Decimales' },
      {
        id: 'status',
        header: 'Estado',
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={
              row.original.isActive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'text-muted-foreground'
            }
          >
            {row.original.isActive ? 'Activa' : 'Inactiva'}
          </Badge>
        ),
      },
    ];
    if (canManage) {
      definitions.push({
        id: 'actions',
        header: 'Acciones',
        cell: ({ row: { original } }) => (
          <CatalogActions
            name={original.name}
            disabled={actionsDisabled}
            onEdit={() => {
              setNotice('');
              setEditor(original);
            }}
            onDelete={() => {
              setNotice('');
              resetDeletion();
              setDeletion(original);
            }}
          />
        ),
      });
    }
    return definitions;
  }, [canManage, actionsDisabled, resetDeletion]);
  const denied = units.error instanceof ApiError && [403, 404].includes(units.error.status);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Unidades de medida"
        description="Define cómo se cuentan o miden los productos, por ejemplo por pieza, kilogramo o litro."
        actions={
          <PermissionGuard allowed={canManage}>
            <Button
              onClick={() => {
                setNotice('');
                setEditor(null);
              }}
            >
              <Plus aria-hidden="true" /> Nueva unidad
            </Button>
          </PermissionGuard>
        }
      />
      <InventoryNav />
      {notice && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      <DataTable
        label="Catálogo de unidades"
        columns={columns}
        rows={units.data?.data ?? emptyUnits}
        getRowId={unitId}
        emptyMessage="Aún no hay unidades de medida."
        status={
          units.isError
            ? {
                type: 'error',
                message: apiErrorMessage(units.error),
                onRetry: denied ? undefined : () => void units.refetch(),
                retrying: units.isFetching,
              }
            : units.isPending
              ? { type: 'loading', message: 'Cargando unidades…' }
              : { type: 'ready', isFetching: units.isFetching }
        }
        pagination={{
          value: pagination,
          onChange: setPagination,
          total: units.data?.meta.total ?? 0,
          isChangingPage: units.isPlaceholderData,
        }}
      />
      {editor !== undefined && canManage && (
        <UnitEditor
          businessId={businessId}
          unit={editor}
          onClose={() => setEditor(undefined)}
          onSaved={(name) => {
            setEditor(undefined);
            setNotice(`Unidad «${name}» ${editor ? 'actualizada' : 'creada'}.`);
            void cache.invalidateQueries({ queryKey: key });
          }}
        />
      )}
      {deletion && canManage && (
        <DeleteCatalogItemDialog
          name={deletion.name}
          title="¿Eliminar unidad?"
          actionLabel="Eliminar unidad"
          pending={deleting}
          error={
            deletionError &&
            `No se pudo eliminar «${deletion.name}». ${apiErrorMessage(deletionError)}`
          }
          onCancel={() => {
            resetDeletion();
            setDeletion(undefined);
          }}
          onConfirm={() => removeUnit(deletion)}
        />
      )}
    </div>
  );
}
