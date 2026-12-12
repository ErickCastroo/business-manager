import {
  createUnitOfMeasureSchema,
  type CreateUnitOfMeasureInput,
  type UnitOfMeasureData,
} from '@business-manager/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { SelectField } from '@/components/ui/select-field';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/features/auth/session-context';
import {
  createUnitOfMeasure,
  updateUnitOfMeasure,
} from '@/features/inventory/api/units-of-measure';
import { apiErrorMessage } from '@/lib/api';

const decimalOptions = [
  { value: '0', label: '0 · Solo cantidades enteras' },
  { value: '1', label: '1 · Ej. 1.5' },
  { value: '2', label: '2 · Ej. 1.25' },
  { value: '3', label: '3 · Ej. 1.125' },
];

export function UnitEditor({
  businessId,
  unit,
  onClose,
  onSaved,
}: {
  businessId: string;
  unit: UnitOfMeasureData | null;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const { client } = useSession();
  const [error, setError] = useState<string>();
  const {
    control,
    handleSubmit,
    register,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<CreateUnitOfMeasureInput>({
    resolver: zodResolver(createUnitOfMeasureSchema),
    defaultValues: {
      name: unit?.name ?? '',
      code: unit?.code ?? '',
      decimalPlaces: unit?.decimalPlaces ?? 0,
      isActive: unit?.isActive ?? true,
    },
  });

  const submit = handleSubmit(async (input) => {
    setError(undefined);
    try {
      const { data } = unit
        ? await updateUnitOfMeasure(client, businessId, unit.id, input)
        : await createUnitOfMeasure(client, businessId, input);
      onSaved(data.name);
    } catch (reason) {
      setError(`No se pudo guardar «${input.name}». ${apiErrorMessage(reason)}`);
    }
  });

  return (
    <Sheet open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <SheetContent
        className="overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-md sm:p-6"
        showCloseButton={false}
      >
        <div className="space-y-1">
          <SheetTitle className="text-lg">{unit ? 'Editar unidad' : 'Nueva unidad'}</SheetTitle>
          <SheetDescription>
            Define cómo se expresan las cantidades en esta unidad.
          </SheetDescription>
        </div>
        <form className="space-y-4" noValidate onSubmit={submit}>
          <div className="grid items-start gap-4 sm:grid-cols-[2fr_1fr]">
            <FormField
              label="Nombre"
              placeholder="Ej. Kilogramo"
              maxLength={50}
              error={errors.name?.message}
              disabled={isSubmitting}
              {...register('name')}
            />
            <FormField
              label="Código"
              placeholder="Ej. KG"
              maxLength={20}
              error={errors.code?.message}
              disabled={isSubmitting}
              {...register('code')}
            />
          </div>
          <Controller
            name="decimalPlaces"
            control={control}
            render={({ field }) => (
              <SelectField
                label="Decimales permitidos"
                options={decimalOptions}
                value={String(field.value)}
                onValueChange={(value) => field.onChange(Number(value))}
                onBlur={field.onBlur}
                ref={field.ref}
                disabled={isSubmitting}
                error={errors.decimalPlaces?.message}
              />
            )}
          />
          <label className="flex w-fit items-center gap-2 text-sm font-medium">
            <input type="checkbox" disabled={isSubmitting} {...register('isActive')} />
            Unidad activa
          </label>
          {error && <ErrorState message={error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || (unit !== null && !isDirty)}>
              {isSubmitting ? 'Guardando…' : 'Guardar unidad'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
