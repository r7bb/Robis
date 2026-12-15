import { describe, expect, test } from 'bun:test';
import { labelTitle } from '@robis/web/lib/label-title.ts';

/** How a label reads on hover: its name, then what it is for when written. */
describe('a label’s hover text', () => {
  test('name and description together', () => {
    expect(labelTitle('Infra', 'Servers and deploys')).toBe('Infra: Servers and deploys');
  });

  test('the name alone without a description', () => {
    expect(labelTitle('Bug', null)).toBe('Bug');
    expect(labelTitle('Bug', undefined)).toBe('Bug');
    expect(labelTitle('Bug', '')).toBe('Bug');
  });
});
