import { describe, expect, test } from 'bun:test';
import type { RiskStatus } from '@robis/shared';
import { PACK_RISKS_SHOWN, packRisks } from '@robis/web/features/risks/risk-model.ts';

const risk = (id: string, likelihood: number, impact: number, status: RiskStatus = 'open') => ({
  id,
  likelihood,
  impact,
  status,
});

describe('the high risks in a meeting pack', () => {
  test('lists only high risks not closed, in the order given', () => {
    const list = [
      risk('a', 5, 5),
      risk('b', 5, 4, 'closed'),
      risk('c', 2, 5),
      risk('d', 3, 3),
      risk('e', 4, 3, 'accepted'),
    ];
    const { shown, total } = packRisks(list);
    expect(shown.map((r) => r.id)).toEqual(['a', 'c', 'e']);
    expect(total).toBe(3);
  });

  test(`shows at most ${PACK_RISKS_SHOWN} and counts the rest`, () => {
    const list = Array.from({ length: 8 }, (_, i) => risk(`r${i}`, 5, 4));
    const { shown, total } = packRisks(list);
    expect(shown).toHaveLength(PACK_RISKS_SHOWN);
    expect(total).toBe(8);
  });

  test('is empty when no risk scores high, so the pack leaves it out', () => {
    expect(packRisks([risk('a', 3, 3), risk('b', 1, 1)])).toEqual({ shown: [], total: 0 });
  });
});
