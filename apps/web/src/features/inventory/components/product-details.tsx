import type { ProductData } from '@business-manager/contracts';
import { useQuery } from '@tanstack/react-query';

import { PermissionGuard } from '@/components/permission-guard';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/features/auth/session-context';
import { getProduct } from '@/features/inventory/api/products';
import { ProductPrices } from '@/features/inventory/components/product-prices';
import { apiErrorMessage } from '@/lib/api';

export function ProductDetails({
  userId,
  businessId,
  selection,
  canManage,
  onClose,
  onEdit,
}: {
  userId: string;
  businessId: string;
  selection: { id: string; name: string };
  canManage: boolean;
  onClose: () => void;
  onEdit: (product: ProductData) => void;
}) {
  const { client } = useSession();
  const detail = useQuery({
    queryKey: ['tenant', userId, businessId, 'products', 'detail', selection.id],
    queryFn: ({ signal }) => getProduct(client, businessId, selection.id, signal),
    retry: false,
  });
  const product = detail.isError ? undefined : detail.data?.data;
  const fields = product && [
    ['SKU', product.sku],
    ['Estado', product.isActive ? 'Activo' : 'Inactivo'],
    ['Categoría', product.category?.name ?? 'Sin categoría'],
    ['Unidad de medida', `${product.unit.name} (${product.unit.code})`],
    ['Código de barras', product.barcode ?? 'Sin código de barras'],
    ['Control de existencias', product.trackInventory ? 'Sí' : 'No'],
    ...(product.trackInventory ? [['Stock mínimo', product.minimumStockDefault]] : []),
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-lg sm:p-6"
        showCloseButton={false}
      >
        <div className="space-y-1">
          <SheetTitle className="text-lg wrap-break-word">
            {product?.name ?? selection.name}
          </SheetTitle>
          <SheetDescription>Ficha del producto</SheetDescription>
        </div>
        {detail.isPending && <p role="status">Cargando producto…</p>}
        {detail.isError && (
          <ErrorState
            message={apiErrorMessage(detail.error)}
            onRetry={() => void detail.refetch()}
            retrying={detail.isFetching}
          />
        )}
        {product && fields && (
          <>
            <dl className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
              {fields.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 wrap-break-word">{value}</dd>
                </div>
              ))}
            </dl>
            {product.description && (
              <section className="space-y-1">
                <h2 className="font-medium">Descripción</h2>
                <p className="wrap-break-word whitespace-pre-wrap text-muted-foreground">
                  {product.description}
                </p>
              </section>
            )}
            <ProductPrices
              userId={userId}
              businessId={businessId}
              productId={product.id}
              canManage={canManage}
            />
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {product && (
            <PermissionGuard allowed={canManage}>
              <Button onClick={() => onEdit(product)}>Editar producto</Button>
            </PermissionGuard>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
