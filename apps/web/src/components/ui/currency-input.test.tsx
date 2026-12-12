import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Controller, useForm } from 'react-hook-form';
import { expect, it, vi } from 'vitest';

import { CurrencyInput } from '@/components/ui/currency-input';

function AmountForm({
  onSubmit,
  fractionDigits = 2,
  allowNegative = false,
}: {
  onSubmit: (amount: string) => void;
  fractionDigits?: 2 | 4;
  allowNegative?: boolean;
}) {
  const { control, handleSubmit } = useForm({ defaultValues: { amount: '' } });

  return (
    <form onSubmit={handleSubmit(({ amount }) => onSubmit(amount))}>
      <Controller
        control={control}
        name="amount"
        render={({ field: { onChange, ...field } }) => (
          <CurrencyInput
            {...field}
            currency="USD"
            label="Importe"
            onValueChange={onChange}
            fractionDigits={fractionDigits}
            allowNegative={allowNegative}
          />
        )}
      />
      <button type="submit">Guardar</button>
    </form>
  );
}

it('displays grouping but submits a decimal string with all its digits', async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<AmountForm onSubmit={onSubmit} />);
  const field = screen.getByRole('textbox', { name: 'Importe' });
  expect(field).toHaveAccessibleDescription('USD');
  await user.click(field);
  await user.type(field, 'abc');
  await user.paste('1e3');
  await user.paste('1.2.3');
  expect(field).toHaveValue('');
  await user.paste('-100.25');
  expect(field).toHaveValue('');
  await user.paste('100.251');
  expect(field).toHaveValue('');
  await user.paste('99,999,999,999,999,999.99');
  expect(field).toHaveValue('99,999,999,999,999,999.99');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('99999999999999999.99'));
});

it('supports signed amounts with four decimals and rejects amounts beyond SQL precision', async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<AmountForm onSubmit={onSubmit} allowNegative fractionDigits={4} />);
  const field = screen.getByRole('textbox', { name: 'Importe' });
  await user.click(field);
  await user.paste('1234567890123456.1234');
  expect(field).toHaveValue('');
  await user.type(field, '-12.0045');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('-12.0045'));
});
