import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { Select } from 'radix-ui';
import { useId, type FocusEventHandler, type Ref } from 'react';

import { formControlClass } from '@/components/ui/form-field';
import { cn } from '@/lib/utils';

export type SelectOption<Value extends string = string> = {
  value: Value;
  label: string;
  badge?: string;
  disabled?: boolean;
};

type SelectFieldProps<Value extends string> = {
  label: string;
  options: readonly SelectOption<Value>[];
  value: Value | '';
  onValueChange: (value: Value) => void;
  placeholder?: string;
  name?: string;
  hint?: string;
  error?: string | undefined;
  disabled?: boolean;
  required?: boolean;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
};

export function SelectField<Value extends string>({
  label,
  options,
  value,
  onValueChange,
  placeholder = 'Selecciona una opción',
  name,
  hint,
  error,
  disabled,
  required,
  onBlur,
  ref,
}: SelectFieldProps<Value>) {
  const id = useId();
  const description = error ?? hint;
  const selected = options.find((option) => option.value === value);

  return (
    <div className="grid min-w-0 gap-1.5">
      <label className="text-sm font-medium text-slate-800" htmlFor={id}>
        {label}
      </label>
      <Select.Root
        name={name}
        value={value}
        onValueChange={(nextValue) => {
          const option = options.find((item) => item.value === nextValue);
          if (option) onValueChange(option.value);
        }}
        disabled={disabled}
        required={required}
      >
        <Select.Trigger
          id={id}
          ref={ref}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={description ? `${id}-message` : undefined}
          className={cn(
            formControlClass,
            'group flex items-center justify-between gap-1.5 text-left transition-colors enabled:hover:border-slate-400 disabled:cursor-not-allowed data-placeholder:text-muted-foreground data-[state=open]:border-blue-500 data-[state=open]:ring-2 data-[state=open]:ring-blue-100',
          )}
        >
          <span className="min-w-0 truncate">
            <Select.Value placeholder={placeholder}>
              {selected && (
                <span className="flex min-w-0 items-center gap-1.5">
                  {selected.badge && (
                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                      {selected.badge}
                    </span>
                  )}
                  <span className="truncate">{selected.label}</span>
                </span>
              )}
            </Select.Value>
          </span>
          <Select.Icon asChild>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-slate-500 transition-transform group-data-[state=open]:rotate-180"
            />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            position="popper"
            align="start"
            sideOffset={6}
            collisionPadding={8}
            className="z-[60] max-h-(--radix-select-content-available-height) w-max min-w-(--radix-select-trigger-width) max-w-[min(24rem,var(--radix-select-content-available-width))] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg"
          >
            <Select.ScrollUpButton className="flex justify-center py-1 text-slate-500">
              <ChevronUp aria-hidden="true" className="size-4" />
            </Select.ScrollUpButton>
            <Select.Viewport className="p-1.5">
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  textValue={option.badge ? `${option.badge} ${option.label}` : option.label}
                  className="relative flex min-h-9 cursor-pointer items-center rounded-lg py-2 pr-8 pl-2.5 text-sm leading-5 outline-none select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:bg-slate-100 data-[state=checked]:bg-blue-50 data-[state=checked]:text-blue-900"
                >
                  <Select.ItemText>
                    <span className="flex min-w-0 items-center gap-2">
                      {option.badge && (
                        <span className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 text-xs font-semibold text-blue-700">
                          {option.badge}
                        </span>
                      )}
                      <span className="min-w-0 wrap-break-word">{option.label}</span>
                    </span>
                  </Select.ItemText>
                  <Select.ItemIndicator className="absolute right-2.5 text-blue-700">
                    <Check aria-hidden="true" className="size-4" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
            <Select.ScrollDownButton className="flex justify-center py-1 text-slate-500">
              <ChevronDown aria-hidden="true" className="size-4" />
            </Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      {description && (
        <p
          id={`${id}-message`}
          className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {description}
        </p>
      )}
    </div>
  );
}
