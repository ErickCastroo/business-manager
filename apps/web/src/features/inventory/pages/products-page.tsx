import type { ProductData, ProductFilters } from '@business-manager/contracts';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';

import { PageHeader } from '@/components/page-header';
import { PermissionGuard } from '@/components/permission-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { FormField } from '@/components/ui/form-field';
import { SelectField } from '@/components/ui/select-field';
import { useSession } from '@/features/auth/session-context';
import { listProducts } from '@/features/inventory/api/products';
import { CatalogActions } from '@/features/inventory/components/catalog-actions';
import { InventoryNav } from '@/features/inventory/components/inventory-nav';
import { ProductDetails } from '@/features/inventory/components/product-details';
import { ProductEditor } from '@/features/inventory/components/product-editor';
import type { ActiveTenant } from '@/features/tenancy/use-active-tenant';
import { ApiError, apiErrorMessage } from '@/lib/api';

const emptyProducts: ProductData[] = [];
const rowId = (product: ProductData) => product.id;
const statusOptions = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'inactive', label: 'Inactivos' },
] as const;

export function ProductsPage() {
  const { membership } = useOutletContext<Pick<ActiveTenant, 'membership'>>();
  const { profile } = useSession();
  if (!membership || !profile) return null;
  return (
    <ProductDirectory
      key={`${profile.user.id}:${membership.business.id}`}
      userId={profile.user.id}
      businessId={membership.business.id}
    />
  );
}

function ProductDirectory({ userId, businessId }: { userId: string; businessId: string }) {
  const { client } = useSession();
  const cache = useQueryClient();
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<ProductFilters>({});
  const [editor, setEditor] = useState<ProductData | null>();
  const [detail, setDetail] = useState<{ id: string; name: string }>();
  const [notice, setNotice] = useState('');
  const key = ['tenant', userId, businessId, 'products'] as const;
  const products = useQuery({
    queryKey: [...key, 'list', filters, pagination.pageIndex, pagination.pageSize],
    queryFn: ({ signal }) =>
      listProducts(
        client,
        businessId,
        pagination.pageIndex + 1,
        pagination.pageSize,
        filters,
        signal,
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const canManage = !products.isError && products.data?.meta.canCreate === true;
  const isChangingPage = products.isPlaceholderData;
  const columns = useMemo<ColumnDef<ProductData>[]>(() => {
    const definitions: ColumnDef<ProductData>[] = [
      {
        id: 'name',
        header: 'Producto',
        cell: ({ row: { original } }) => (
          <button
            type="button"
            className="text-left font-medium text-primary hover:underline disabled:opacity-60"
            disabled={isChangingPage}
            onClick={() => setDetail(original)}
          >
            {original.name}
          </button>
        ),
      },
      { accessorKey: 'sku', header: 'SKU' },
      {
        id: 'category',
        header: 'Categoría',
        accessorFn: (product) => product.category?.name ?? '—',
      },
      { id: 'unit', header: 'Unidad', accessorFn: (product) => product.unit.name },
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
            {row.original.isActive ? 'Activo' : 'Inactivo'}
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
            disabled={isChangingPage}
            onEdit={() => {
              setNotice('');
              setEditor(original);
            }}
          >
            <DropdownMenuItem onSelect={() => setDetail(original)}>
              <Eye aria-hidden="true" /> Ver detalle
            </DropdownMenuItem>
          </CatalogActions>
        ),
      });
    }
    return definitions;
  }, [canManage, isChangingPage]);
  const denied = products.error instanceof ApiError && [403, 404].includes(products.error.status);
  const applyFilters = (next: ProductFilters) => {
    setFilters(next);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Productos"
        description="Consulta y administra los productos de tu negocio."
        actions={
          <PermissionGuard allowed={canManage}>
            <Button
              onClick={() => {
                setNotice('');
                setEditor(null);
              }}
            >
              <Plus aria-hidden="true" /> Nuevo producto
            </Button>
          </PermissionGuard>
        }
      />
      <InventoryNav />
      <form
        role="search"
        aria-label="Filtrar productos"
        className="flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          applyFilters({ ...filters, search: search.trim() || undefined });
        }}
      >
        <div className="min-w-0 flex-1">
          <FormField
            label="Buscar productos"
            placeholder="Nombre, SKU o código de barras"
            type="search"
            maxLength={150}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="sm:w-36">
          <SelectField
            label="Estado"
            options={statusOptions}
            value={filters.status ?? 'all'}
            onValueChange={(value) =>
              applyFilters({ ...filters, status: value === 'all' ? undefined : value })
            }
          />
        </div>
        <Button type="submit" className="h-10">
          <Search aria-hidden="true" /> Buscar
        </Button>
      </form>
      {notice && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      <DataTable
        label="Catálogo de productos"
        columns={columns}
        rows={products.data?.data ?? emptyProducts}
        getRowId={rowId}
        emptyMessage={
          filters.search || filters.status
            ? 'No hay productos que coincidan con los filtros.'
            : 'Aún no hay productos en el catálogo.'
        }
        status={
          products.isError
            ? {
                type: 'error',
                message: apiErrorMessage(products.error),
                onRetry: denied ? undefined : () => void products.refetch(),
                retrying: products.isFetching,
              }
            : products.isPending
              ? { type: 'loading', message: 'Cargando productos…' }
              : { type: 'ready', isFetching: products.isFetching }
        }
        pagination={{
          value: pagination,
          onChange: setPagination,
          total: products.data?.meta.total ?? 0,
          isChangingPage,
        }}
      />
      {detail && (
        <ProductDetails
          userId={userId}
          businessId={businessId}
          selection={detail}
          canManage={canManage}
          onClose={() => setDetail(undefined)}
          onEdit={(product) => {
            setDetail(undefined);
            setNotice('');
            setEditor(product);
          }}
        />
      )}
      {editor !== undefined && canManage && (
        <ProductEditor
          userId={userId}
          businessId={businessId}
          product={editor}
          onClose={() => setEditor(undefined)}
          onSaved={(name) => {
            setEditor(undefined);
            setNotice(`Producto «${name}» ${editor ? 'actualizado' : 'creado'}.`);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
            void cache.invalidateQueries({ queryKey: key });
          }}
        />
      )}
    </div>
  );
}
