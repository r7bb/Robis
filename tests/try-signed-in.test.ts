import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * Try it first is the header's button for everyone now, signed in or not
 * (`ways-in.ts`). A sandbox is its own account, so someone signed in is told
 * before they start that it signs them out here, with the way back instead.
 */
describe('trying while signed in', () => {
  const form = readFileSync(
    join(import.meta.dir, '../frontend/features/sandbox/try-form.tsx'),
    'utf8',
  );

  test('the try page asks whether this browser is signed in', () => {
    expect(form).toContain("contracts['auth.session']");
    expect(form).toContain('{session.data?.signedIn ? <SignedInNote /> : null}');
  });

  test('says it signs them out here, and offers their workspaces instead', () => {
    const note = form.slice(form.indexOf('const SIGNED_IN_NOTE'));
    expect(note).toContain('signs you out of your account on this browser');
    expect(note).toContain('<AuthLink href="/workspaces">Open your workspaces</AuthLink>');
    expect(note).not.toMatch(/[\u2013\u2014]/);
  });

  test('the note comes before the form, so it is read before Start trying', () => {
    expect(form.indexOf('<SignedInNote />')).toBeLessThan(form.indexOf('<form onSubmit'));
  });
});
