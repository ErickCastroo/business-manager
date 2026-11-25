import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Money } from '@/components/ui/money';

describe('Money', () => {
  it('keeps all digits of SQL Server decimal amounts and shows the currency code', () => {
    render(<Money amount="99999999999999999.99" currency="MXN" />);
    expect(screen.getByText('MXN 99,999,999,999,999,999.99')).toBeVisible();
  });

  it('shows negative amounts and four decimal places when requested', () => {
    render(<Money amount="-12.0045" currency="USD" fractionDigits={4} />);
    expect(screen.getByText('-USD 12.0045')).toBeVisible();
  });

  it('distinguishes a zero balance from an unavailable amount', () => {
    const { rerender } = render(<Money amount="0" currency="USD" />);
    expect(screen.getByText('USD 0.00')).toBeVisible();
    rerender(<Money amount={null} currency="USD" />);
    expect(screen.getByText('Importe no disponible')).toBeInTheDocument();
    expect(screen.queryByText('USD 0.00')).not.toBeInTheDocument();
  });
});
