import { expect, test } from 'bun:test';
import { VALUE_CHIP } from '@robis/web/features/issues/property-look.ts';

/**
 * The quick due days and Clear on an issue were about 20px high with a
 * mouse, two pixels apart: the accessibility journey failed them once it
 * checked WCAG 2.2 target size. They are at least 24px now, and finger
 * sized on a touch screen as before.
 */
test('a small action among an issue’s values is at least 24px to press', () => {
  expect(VALUE_CHIP).toContain('min-h-6');
  expect(VALUE_CHIP).toContain('inline-flex');
  expect(VALUE_CHIP).toContain('[@media(pointer:coarse)]:min-h-11');
  expect(VALUE_CHIP).not.toContain('py-0.5');
});
