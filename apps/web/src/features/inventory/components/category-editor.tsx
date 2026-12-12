import {
  updateProductCategorySchema,
  type ProductCategoryData,
  type UpdateProductCategoryInput,
} from '@business-manager/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/features/auth/session-context';
import {
  createProductCategory,
  updateProductCategory,
} from '@/features/inventory/api/product-categories';
import { apiErrorMessage } from '@/lib/api';

export type CategoryEditorMode =
  | { type: 'create'; parent: ProductCategoryData | null }
  | { type: 'edit'; category: ProductCategoryData };

export function CategoryEditor({
  businessId,
  mode,
  onClose,
  onSaved,
}: {
  businessId: string;
  mode: CategoryEditorMode;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const { client } = useSession();
  const parent = mode.type === 'create' ? mode.parent : mode.category.parent;
  const [error, setError] = useState<string>();
  const {
    handleSubmit,
    register,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<UpdateProductCategoryInput>({
    resolver: zodResolver(updateProductCategorySchema),
    defaultValues: { name: mode.type === 'edit' ? mode.category.name : '' },
  });
  const submit = handleSubmit(async (input) => {
    setError(undefined);
    try {
      const { data } =
        mode.type === 'edit'
          ? await updateProductCategory(client, businessId, mode.category.id, input)
          : await createProductCategory(client, businessId, {
              ...input,
              ...(parent && { parentId: parent.id }),
            });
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
          <SheetTitle className="text-lg">
            {mode.type === 'edit'
              ? 'Editar categoría'
              : parent
                ? 'Nueva subcategoría'
                : 'Nueva categoría'}
          </SheetTitle>
          <SheetDescription>
            {parent ? (
              <>
                Categoría principal <strong className="text-foreground">{parent.name}</strong>
              </>
            ) : (
              'Elige un nombre que identifique el grupo de productos.'
            )}
          </SheetDescription>
        </div>
        <form className="space-y-4" noValidate onSubmit={submit}>
          <FormField
            label="Nombre"
            placeholder={parent ? 'Ej. Bebidas sin azúcar' : 'Ej. Bebidas'}
            error={errors.name?.message}
            disabled={isSubmitting}
            {...register('name')}
          />
          {error && <ErrorState message={error} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || (mode.type === 'edit' && !isDirty)}>
              {isSubmitting ? 'Guardando…' : 'Guardar categoría'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
