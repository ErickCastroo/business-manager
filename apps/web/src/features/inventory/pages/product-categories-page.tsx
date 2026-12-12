import type { ProductCategoryData } from '@business-manager/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FolderPlus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';

import { PageHeader } from '@/components/page-header';
import { PermissionGuard } from '@/components/permission-guard';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useSession } from '@/features/auth/session-context';
import {
  deleteProductCategory,
  listProductCategories,
} from '@/features/inventory/api/product-categories';
import {
  CatalogActions,
  DeleteCatalogItemDialog,
} from '@/features/inventory/components/catalog-actions';
import {
  CategoryEditor,
  type CategoryEditorMode,
} from '@/features/inventory/components/category-editor';
import { InventoryNav } from '@/features/inventory/components/inventory-nav';
import type { ActiveTenant } from '@/features/tenancy/use-active-tenant';
import { ApiError, apiErrorMessage } from '@/lib/api';

const emptyCategories: ProductCategoryData[] = [];
const categoryId = (row: ProductCategoryData) => row.id;

export function ProductCategoriesPage() {
  const { membership } = useOutletContext<Pick<ActiveTenant, 'membership'>>();
  const { profile } = useSession();
  if (!membership || !profile) return null;
  return (
    <CategoryDirectory
      key={`${profile.user.id}:${membership.business.id}`}
      userId={profile.user.id}
      businessId={membership.business.id}
    />
  );
}

function CategoryDirectory({ userId, businessId }: { userId: string; businessId: string }) {
  const { client } = useSession();
  const cache = useQueryClient();
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  const [editor, setEditor] = useState<CategoryEditorMode>();
  const [deletion, setDeletion] = useState<ProductCategoryData>();
  const [notice, setNotice] = useState('');
  const key = ['tenant', userId, businessId, 'product-categories'] as const;
  const categories = useQuery({
    queryKey: [...key, pagination.pageIndex, pagination.pageSize],
    queryFn: ({ signal }) =>
      listProductCategories(
        client,
        businessId,
        pagination.pageIndex + 1,
        pagination.pageSize,
        signal,
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const canManage = !categories.isError && categories.data?.meta.canCreate === true;
  const {
    mutate: removeCategory,
    reset: resetDeletion,
    isPending: deleting,
    error: deletionError,
  } = useMutation({
    mutationFn: (category: ProductCategoryData) =>
      deleteProductCategory(client, businessId, category.id),
    onSuccess: async (_, category) => {
      if (categories.data?.data.length === 1) {
        setPagination((page) => ({ ...page, pageIndex: Math.max(0, page.pageIndex - 1) }));
      }
      await cache.invalidateQueries({ queryKey: key });
      setDeletion(undefined);
      setNotice(`Categoría «${category.name}» eliminada.`);
    },
  });
  const actionsDisabled = categories.isPlaceholderData || deleting;
  const columns = useMemo<ColumnDef<ProductCategoryData>[]>(
    () => [
      {
        id: 'category',
        header: 'Categoría',
        cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.name}</span>,
      },
      {
        id: 'parent',
        header: 'Categoría principal',
        accessorFn: (row) => row.parent?.name ?? '—',
      },
      ...(canManage
        ? [
            {
              id: 'actions',
              header: 'Acciones',
              cell: ({ row: { original } }: { row: { original: ProductCategoryData } }) => (
                <CatalogActions
                  name={original.name}
                  disabled={actionsDisabled}
                  onEdit={() => {
                    setNotice('');
                    setEditor({ type: 'edit', category: original });
                  }}
                  onDelete={() => {
                    setNotice('');
                    resetDeletion();
                    setDeletion(original);
                  }}
                >
                  <DropdownMenuItem
                    disabled={!original.isActive}
                    onSelect={() => {
                      setNotice('');
                      setEditor({ type: 'create', parent: original });
                    }}
                  >
                    <FolderPlus aria-hidden="true" /> Agregar subcategoría
                  </DropdownMenuItem>
                </CatalogActions>
              ),
            },
          ]
        : []),
    ],
    [canManage, actionsDisabled, resetDeletion],
  );
  const denied =
    categories.error instanceof ApiError &&
    (categories.error.status === 403 || categories.error.status === 404);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventario"
        description="Organiza los productos del negocio en categorías y subcategorías."
        actions={
          <PermissionGuard allowed={canManage}>
            <Button
              onClick={() => {
                setNotice('');
                setEditor({ type: 'create', parent: null });
              }}
            >
              <Plus aria-hidden="true" /> Nueva categoría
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
        label="Categorías de productos"
        columns={columns}
        rows={categories.data?.data ?? emptyCategories}
        getRowId={categoryId}
        emptyMessage="Aún no hay categorías de productos."
        status={
          categories.isError
            ? {
                type: 'error',
                message: apiErrorMessage(categories.error),
                onRetry: denied ? undefined : () => void categories.refetch(),
                retrying: categories.isFetching,
              }
            : categories.isPending
              ? { type: 'loading', message: 'Cargando categorías…' }
              : { type: 'ready', isFetching: categories.isFetching }
        }
        pagination={{
          value: pagination,
          onChange: setPagination,
          total: categories.data?.meta.total ?? 0,
          isChangingPage: categories.isPlaceholderData,
        }}
      />
      {editor && canManage && (
        <CategoryEditor
          businessId={businessId}
          mode={editor}
          onClose={() => setEditor(undefined)}
          onSaved={(name) => {
            setEditor(undefined);
            setNotice(`Categoría «${name}» ${editor.type === 'edit' ? 'actualizada' : 'creada'}.`);
            void cache.invalidateQueries({ queryKey: key });
          }}
        />
      )}
      {deletion && canManage && (
        <DeleteCatalogItemDialog
          name={deletion.name}
          title="¿Eliminar categoría?"
          actionLabel="Eliminar categoría"
          pending={deleting}
          error={
            deletionError instanceof ApiError &&
            deletionError.code === 'PRODUCT_CATEGORY_HAS_CHILDREN'
              ? `«${deletion.name}» tiene subcategorías. Elimínalas primero.`
              : deletionError &&
                `No se pudo eliminar «${deletion.name}». ${apiErrorMessage(deletionError)}`
          }
          onCancel={() => {
            resetDeletion();
            setDeletion(undefined);
          }}
          onConfirm={() => removeCategory(deletion)}
        />
      )}
    </div>
  );
}
