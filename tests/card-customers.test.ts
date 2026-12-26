import { describe, expect, test } from 'bun:test';
import { customerChip } from '@robis/web/features/board/card-customers.ts';

describe('a card’s customers chip', () => {
  test('says nothing with no customers', () => {
    expect(customerChip(0)).toBeNull();
    expect(customerChip(-1)).toBeNull();
    expect(customerChip(Number.NaN)).toBeNull();
  });

  test('counts one customer, then more, with a sentence to read aloud', () => {
    expect(customerChip(1)).toEqual({ text: '1 customer', sentence: 'Asked for by 1 customer' });
    expect(customerChip(3)).toEqual({ text: '3 customers', sentence: 'Asked for by 3 customers' });
  });
});
