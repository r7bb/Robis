import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The quieter ways in on the sign-in and sign-up pages (Google, GitHub, a
 * company's sign-in, a passkey) and the age and terms box. How they look
 * is checked in a browser; this keeps the pieces that make them readable.
 */

const WEB = join(import.meta.dir, '../frontend');
const read = (path: string) => readFileSync(join(WEB, path), 'utf8');

describe('the quieter ways in', () => {
  test('providers and the passkey share one button, edged like a field', () => {
    for (const file of ['app/login/provider-buttons.tsx', 'app/login/passkey-button.tsx']) {
      const source = read(file);
      expect(source).toContain('AUTH_SECONDARY_BUTTON');
      expect(source).toContain('data-door-button=""');
    }
    expect(read('components/auth-shell.tsx')).toContain('bg-raised');
    expect(read('components/front-door/front-door.css')).toMatch(
      /\[data-front-door\] \[data-door-button\] \{\s*--border: var\(--field-edge\);/,
    );
  });

  test('the age and terms boxes take the page’s accent as a colour, not as bare numbers', () => {
    for (const file of [
      'app/signup/agree-box.tsx',
      'features/sandbox/try-form.tsx',
      'features/account/consent-flow.tsx',
    ]) {
      const source = read(file);
      expect(source).toContain('accent-[rgb(var(--accent))]');
      expect(source).not.toContain('accent-[var(--accent');
    }
  });

  test('sign-up keeps the age question and the terms and privacy links', () => {
    const agree = read('app/signup/agree-box.tsx');
    expect(agree).toContain('href="/terms"');
    expect(agree).toContain('href="/privacy"');
    expect(agree).toContain('required');
    expect(read('app/signup/provider-signup-form.tsx')).toContain('<AgreeBox');
    expect(read('app/signup/signup-form.tsx')).toContain('<AgreeBox');
  });
});
