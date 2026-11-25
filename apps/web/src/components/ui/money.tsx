import { cn } from '@/lib/utils';

type MoneyProps = {
  amount: string | null;
  currency: string;
  fractionDigits?: 2 | 4;
  className?: string;
};

function isDecimalAmount(value: string): value is `${number}` {
  return /^-?\d+(?:\.\d+)?$/.test(value);
}

export function Money({ amount, currency, fractionDigits = 2, className }: MoneyProps) {
  const formatted =
    amount !== null && isDecimalAmount(amount) && /^[A-Z]{3}$/i.test(currency)
      ? new Intl.NumberFormat('es-MX', {
          style: 'currency',
          currency,
          currencyDisplay: 'code',
          minimumFractionDigits: fractionDigits,
          maximumFractionDigits: fractionDigits,
        }).format(amount)
      : null;

  return (
    <span className={cn('whitespace-nowrap tabular-nums', className)}>
      {formatted ?? (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">Importe no disponible</span>
        </>
      )}
    </span>
  );
}
