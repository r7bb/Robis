import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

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
    const note = form.slice(form.indexOf('function SignedInNote'));
    expect(note).toContain(
      "{t('try.signedIn')} <AuthLink href=\"/workspaces\">{t('try.openWorkspaces')}</AuthLink>",
    );
    expect(en['try.signedIn']).toContain('signs you out of your account on this browser');
    expect(en['try.openWorkspaces']).toBe('Open your workspaces');
    expect(en['try.signedIn']).not.toMatch(/[\u2013\u2014]/);
  });

  test('the note comes before the form, so it is read before the start button', () => {
    expect(form.indexOf('<SignedInNote />')).toBeLessThan(form.indexOf('<form onSubmit'));
  });
});
