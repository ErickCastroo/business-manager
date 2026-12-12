import { useId, type ComponentProps } from 'react';
import { NumericFormat } from 'react-number-format';

import { formControlClass } from '@/components/ui/form-field';
import { cn } from '@/lib/utils';

const pastedAmountPattern = /^-?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/;

type CurrencyInputProps = Pick<
  ComponentProps<'input'>,
  'className' | 'disabled' | 'name' | 'onBlur' | 'ref' | 'required'
> & {
  label: string;
  currency: string;
  value: string;
  onValueChange: (value: string) => void;
  fractionDigits?: 2 | 4;
  allowNegative?: boolean;
  error?: string | undefined;
  hint?: string;
};

export function CurrencyInput({
  label,
  currency,
  value,
  onValueChange,
  fractionDigits = 2,
  allowNegative = false,
  error,
  hint,
  className,
  ref,
  ...inputProps
}: CurrencyInputProps) {
  const id = useId();
  const currencyId = `${id}-currency`;
  const messageId = `${id}-message`;
  const description = error ?? hint;
  const integerDigits = 19 - fractionDigits;

  return (
    <div className="grid min-w-0 gap-1.5">
      <label className="text-sm font-medium text-slate-800" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <NumericFormat
          {...inputProps}
          id={id}
          getInputRef={ref ?? null}
          className={cn(formControlClass, 'pr-16 text-right tabular-nums', className)}
          type="text"
          inputMode="decimal"
          placeholder={`0.${'0'.repeat(fractionDigits)}`}
          value={value}
          valueIsNumericString
          thousandSeparator=","
          decimalSeparator="."
          allowNegative
          onPaste={(event) => {
            const text = event.clipboardData.getData('text').trim();
            if (!pastedAmountPattern.test(text)) event.preventDefault();
          }}
          isAllowed={({ value: draft }) => {
            const [integralPart = '', fractionalPart = ''] = draft.split('.');
            return (
              (allowNegative || !integralPart.startsWith('-')) &&
              integralPart.replace(/^-?0*/, '').length <= integerDigits &&
              fractionalPart.length <= fractionDigits
            );
          }}
          onValueChange={({ value: nextValue }, { source }) => {
            if (source === 'event') onValueChange(nextValue);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={description ? `${currencyId} ${messageId}` : currencyId}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
          <span
            id={currencyId}
            className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700"
          >
            {currency}
          </span>
        </span>
      </div>
      {description && (
        <p
          id={messageId}
          className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {description}
        </p>
      )}
    </div>
  );
}
