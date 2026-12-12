import {
  createProductSchema,
  type CreateProductInput,
  type ProductData,
  type UpdateProductInput,
} from '@business-manager/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField, formControlClass } from '@/components/ui/form-field';
import { SelectField } from '@/components/ui/select-field';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/features/auth/session-context';
import {
  createProduct,
  loadProductCatalogs,
  updateProduct,
} from '@/features/inventory/api/products';
import { apiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

const stockDraftPattern = /^\d{0,15}(?:[.,]\d{0,3})?$/;
const productEditorSchema = createProductSchema.extend({
  minimumStockDefault: z
    .string()
    .regex(stockDraftPattern, 'Escribe una cantidad de hasta tres decimales.')
    .transform((value) => {
      const [integer = '', fraction] = value.split(/[.,]/);
      const whole = integer.replace(/^0+(?=\d)/, '') || '0';
      return fraction ? `${whole}.${fraction}` : whole;
    })
    .pipe(createProductSchema.shape.minimumStockDefault.unwrap()),
});

export function ProductEditor({
  userId,
  businessId,
  product,
  onClose,
  onSaved,
}: {
  userId: string;
  businessId: string;
  product: ProductData | null;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const { client } = useSession();
  const [error, setError] = useState<string>();
  const descriptionId = useId();
  const catalogs = useQuery({
    queryKey: ['tenant', userId, businessId, 'product-catalogs'],
    queryFn: ({ signal }) => loadProductCatalogs(client, businessId, signal),
    retry: false,
  });
  const {
    control,
    register,
    handleSubmit,
    formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<z.input<typeof productEditorSchema>, unknown, CreateProductInput>({
    resolver: zodResolver(productEditorSchema),
    defaultValues: {
      name: product?.name ?? '',
      sku: product?.sku ?? '',
      barcode: product?.barcode ?? '',
      description: product?.description ?? '',
      categoryId: product?.category?.id ?? null,
      unitId: product?.unit.id ?? '',
      isActive: product?.isActive ?? true,
      trackInventory: product?.trackInventory ?? true,
      minimumStockDefault: product?.minimumStockDefault ?? '0',
    },
  });
  const unitOptions =
    catalogs.data?.units
      .filter((unit) => unit.isActive || unit.id === product?.unit.id)
      .map((unit) => ({
        value: unit.id,
        label: unit.isActive ? unit.name : `${unit.name} (inactiva)`,
        badge: unit.code,
      })) ?? [];
  const categoryOptions = [
    { value: 'none', label: 'Sin categoría' },
    ...(catalogs.data?.categories
      .filter((category) => category.isActive || category.id === product?.category?.id)
      .map((category) => ({
        value: category.id,
        label: category.parent ? `${category.parent.name} / ${category.name}` : category.name,
      })) ?? []),
  ];
  const fieldsDisabled = isSubmitting || catalogs.isPending || catalogs.isError;
  const submit = handleSubmit(async (input) => {
    setError(undefined);
    try {
      const changes: UpdateProductInput = Object.fromEntries(
        Object.entries(input).filter(([field]) => dirtyFields[field as keyof CreateProductInput]),
      );
      const { data } = product
        ? await updateProduct(client, businessId, product.id, changes)
        : await createProduct(client, businessId, input);
      onSaved(data.name);
    } catch (reason) {
      setError(`No se pudo guardar «${input.name}». ${apiErrorMessage(reason)}`);
    }
  });

  return (
    <Sheet open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <SheetContent
        className="overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-lg sm:p-6"
        showCloseButton={false}
      >
        <div className="space-y-1">
          <SheetTitle className="text-lg">
            {product ? 'Editar producto' : 'Nuevo producto'}
          </SheetTitle>
          <SheetDescription>
            Elige un nombre, un SKU y una unidad de medida para identificar el producto.
          </SheetDescription>
        </div>
        {catalogs.isPending && <p role="status">Cargando categorías y unidades…</p>}
        {catalogs.isError && (
          <ErrorState
            message={apiErrorMessage(catalogs.error)}
            onRetry={() => void catalogs.refetch()}
            retrying={catalogs.isFetching}
          />
        )}
        {catalogs.isSuccess && unitOptions.length === 0 && (
          <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
            Registra una unidad activa en{' '}
            <Link to="/inventory/units" className="font-medium underline">
              Unidades de medida
            </Link>{' '}
            para guardar el producto.
          </p>
        )}
        <form className="space-y-4" noValidate onSubmit={submit}>
          <FormField
            label="Nombre"
            placeholder="Ej. Tornillo galvanizado"
            maxLength={150}
            error={errors.name?.message}
            disabled={isSubmitting}
            {...register('name')}
          />
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField
              label="SKU"
              placeholder="Ej. TOR-001"
              hint="Código interno del producto."
              maxLength={50}
              error={errors.sku?.message}
              disabled={isSubmitting}
              {...register('sku')}
            />
            <FormField
              label="Código de barras"
              hint="Opcional"
              maxLength={80}
              error={errors.barcode?.message}
              disabled={isSubmitting}
              {...register('barcode')}
            />
            <Controller
              name="categoryId"
              control={control}
              render={({ field }) => (
                <SelectField
                  label="Categoría"
                  options={categoryOptions}
                  value={field.value ?? 'none'}
                  onValueChange={(value) => field.onChange(value === 'none' ? null : value)}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  error={errors.categoryId && 'Selecciona una categoría válida.'}
                  disabled={fieldsDisabled}
                />
              )}
            />
            <Controller
              name="unitId"
              control={control}
              render={({ field }) => (
                <SelectField
                  label="Unidad de medida"
                  options={unitOptions}
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  error={errors.unitId && 'Selecciona una unidad de medida.'}
                  disabled={fieldsDisabled || unitOptions.length === 0}
                />
              )}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={descriptionId} className="text-sm font-medium text-slate-800">
              Descripción
            </label>
            <textarea
              id={descriptionId}
              className={cn(formControlClass, 'h-auto py-2')}
              rows={2}
              maxLength={500}
              disabled={isSubmitting}
              {...register('description')}
            />
          </div>
          <fieldset className="space-y-3 rounded-lg border px-3 py-2.5" disabled={isSubmitting}>
            <legend className="px-1 font-medium">Inventario</legend>
            <label className="flex w-fit items-center gap-2">
              <input type="checkbox" {...register('trackInventory')} /> Controlar existencias
            </label>
            <Controller
              name="minimumStockDefault"
              control={control}
              render={({ field }) => (
                <FormField
                  label="Stock mínimo"
                  inputMode="decimal"
                  hint="Umbral de inventario bajo si controlas existencias."
                  error={errors.minimumStockDefault?.message}
                  {...field}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (stockDraftPattern.test(value)) field.onChange(value);
                  }}
                />
              )}
            />
          </fieldset>
          <label className="flex w-fit items-center gap-2 text-sm font-medium">
            <input type="checkbox" disabled={isSubmitting} {...register('isActive')} />
            Producto activo
          </label>
          {error && <ErrorState message={error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                fieldsDisabled || unitOptions.length === 0 || (product !== null && !isDirty)
              }
            >
              {isSubmitting ? 'Guardando…' : 'Guardar producto'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
