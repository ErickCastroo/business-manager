import {
  productPriceCurrencies,
  salePriceSchema,
  type ProductPricesData,
  type UpdateProductPricesInput,
} from '@business-manager/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { PermissionGuard } from '@/components/permission-guard';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ErrorState } from '@/components/ui/error-state';
import { Money } from '@/components/ui/money';
import { useSession } from '@/features/auth/session-context';
import { getProductPrices, updateProductPrices } from '@/features/inventory/api/products';
import { apiErrorMessage } from '@/lib/api';

const currencyLabels = { MXN: 'Pesos mexicanos', USD: 'Dólares estadounidenses' };
const optionalPrice = z.literal('').or(salePriceSchema);
const formSchema = z.object({ MXN: optionalPrice, USD: optionalPrice });

export function ProductPrices({
  userId,
  businessId,
  productId,
  canManage,
}: {
  userId: string;
  businessId: string;
  productId: string;
  canManage: boolean;
}) {
  const { client } = useSession();
  const cache = useQueryClient();
  const headingId = useId();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const queryKey = ['tenant', userId, businessId, 'products', 'prices', productId] as const;
  const prices = useQuery({
    queryKey,
    queryFn: ({ signal }) => getProductPrices(client, businessId, productId, signal),
    retry: false,
  });
  const save = useMutation({
    mutationFn: (input: UpdateProductPricesInput) =>
      updateProductPrices(client, businessId, productId, input),
    onSuccess: async (result) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, result);
      setSaved(true);
      setEditing(false);
    },
  });

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="font-semibold">
          Precios de venta
        </h2>
        {prices.isSuccess && !editing && (
          <PermissionGuard allowed={canManage}>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSaved(false);
                save.reset();
                setEditing(true);
              }}
            >
              Editar precios
            </Button>
          </PermissionGuard>
        )}
      </div>
      {prices.isPending && (
        <p role="status" className="text-muted-foreground">
          Cargando precios…
        </p>
      )}
      {prices.isError && (
        <ErrorState
          message={apiErrorMessage(prices.error)}
          onRetry={() => void prices.refetch()}
          retrying={prices.isFetching}
        />
      )}
      {prices.isSuccess &&
        (editing && canManage ? (
          <PriceForm
            prices={prices.data.data}
            pending={save.isPending}
            error={save.error}
            onSave={save.mutate}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <dl className="grid gap-2 sm:grid-cols-2">
            {productPriceCurrencies.map((currency) => {
              const amount = prices.data.data[currency];
              return (
                <div key={currency} className="min-w-0 rounded-md bg-muted/60 p-3">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {currencyLabels[currency]}
                  </dt>
                  <dd className="mt-1 overflow-x-auto font-semibold">
                    {amount === null ? (
                      'Sin precio'
                    ) : (
                      <Money amount={amount} currency={currency} fractionDigits={4} />
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        ))}
      {saved && (
        <p role="status" className="text-emerald-800">
          Precios guardados.
        </p>
      )}
    </section>
  );
}

function PriceForm({
  prices,
  pending,
  error,
  onSave,
  onCancel,
}: {
  prices: ProductPricesData;
  pending: boolean;
  error: Error | null;
  onSave: (input: UpdateProductPricesInput) => void;
  onCancel: () => void;
}) {
  const {
    control,
    handleSubmit,
    formState: { dirtyFields, errors, isDirty },
  } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { MXN: prices.MXN ?? '', USD: prices.USD ?? '' },
  });
  const submit = handleSubmit(({ MXN, USD }) => {
    if (!isDirty || pending) return;
    onSave({
      ...(dirtyFields.MXN && { MXN: MXN || null }),
      ...(dirtyFields.USD && { USD: USD || null }),
    });
  });

  return (
    <form className="space-y-3" noValidate onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        {productPriceCurrencies.map((currency) => (
          <Controller
            key={currency}
            name={currency}
            control={control}
            render={({ field }) => (
              <CurrencyInput
                label={`Precio en ${currency}`}
                currency={currency}
                fractionDigits={4}
                disabled={pending}
                error={errors[currency]?.message}
                {...field}
                onValueChange={field.onChange}
              />
            )}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Para quitar un precio, deja su campo vacío y guarda.
      </p>
      {error && <ErrorState message={apiErrorMessage(error)} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button size="sm" type="submit" disabled={pending || !isDirty}>
          {pending ? 'Guardando…' : 'Guardar precios'}
        </Button>
      </div>
    </form>
  );
}
