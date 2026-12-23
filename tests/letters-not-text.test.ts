import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Initials and board letters sit inside labelled controls ("Your account",
 * a workspace switcher, "Use the lime pattern"). Written as text, even
 * hidden, axe reads them as visible words the label does not contain
 * (label-content-name-mismatch, serious), which failed the accessibility
 * journey on every signed-in page. So they are drawn from a `data-letters`
 * attribute by CSS instead, and this keeps them that way.
 */

const FILES = [
  'frontend/components/ui/avatar.tsx',
  'frontend/components/ui/tint-mark.tsx',
  'frontend/features/welcome/avatar-picker.tsx',
];

describe('letters on tints are drawn, not written', () => {
  for (const file of FILES) {
    test(file, () => {
      const source = readFileSync(join(import.meta.dir, '..', file), 'utf8');
      expect(source).toContain('data-letters=');
      // No letters as a JSX child: `>{initialsOf(...)}<`, `>{markLetter(...)}<`, `>{initials}<`.
      expect(source).not.toMatch(/>\s*\{\s*(initialsOf\(|markLetter\(|initials\s*\})/);
    });
  }

  test('the class that shows them is the one Tailwind generates', () => {
    const avatar = readFileSync(
      join(import.meta.dir, '../frontend/components/ui/avatar.tsx'),
      'utf8',
    );
    expect(avatar).toContain("'before:content-[attr(data-letters)]'");
  });
});
