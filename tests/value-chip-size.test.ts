import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

/** The class string a `const NAME =` or `className="…"` line sets. */
function classesAfter(text: string, marker: string): string {
  const at = text.indexOf(marker);
  if (at < 0) throw new Error(`missing ${marker}`);
  const rest = text.slice(at + marker.length);
  const quote = rest.search(/['"]/);
  const close = rest.indexOf(rest[quote] ?? '', quote + 1);
  return rest.slice(quote + 1, close);
}

/**
 * Edit labels, the saved replies button beside a box and the quick time
 * buttons were 20 to 22px high with a mouse. They passed the target size
 * check only because of the space around them; they are at least 24px now.
 */
test.each([
  [
    'frontend/features/issues/label-picker.tsx',
    'onClick={() => setOpen(!open)}\n            className=',
  ],
  ['frontend/features/issues/time-spent.tsx', 'const QUICK_BUTTON ='],
  ['frontend/features/replies/reply-picker.tsx', 'const PLAIN ='],
  ['frontend/features/replies/reply-picker.tsx', 'const FRAMED ='],
])('a small control in %s (%s) is at least 24px to press', (path, marker) => {
  const classes = classesAfter(source(path), marker);
  expect(classes).toContain('min-h-6');
  expect(classes).toContain('inline-flex');
  expect(classes).not.toContain('py-0.5');
});
