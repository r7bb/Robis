import { describe, expect, test } from 'bun:test';
import { loggableUrl } from '@robis/api/tracing';
import {
  documentLinkPath,
  draftNestingAllowed,
  isDocumentLinkToken,
  parentOnPublish,
  shareRefusal,
} from '@robis/shared';

/**
 * Sharing a document by link and keeping drafts to yourself: the rules the
 * API and the web app both read.
 */

const TOKEN = `${'A'.repeat(21)}_-${'z9'.repeat(10)}`;

describe('a document link', () => {
  test('a token is 43 base64url characters, nothing else', () => {
    expect(TOKEN).toHaveLength(43);
    expect(isDocumentLinkToken(TOKEN)).toBe(true);
    expect(isDocumentLinkToken(TOKEN.slice(1))).toBe(false);
    expect(isDocumentLinkToken(`${TOKEN}a`)).toBe(false);
    expect(isDocumentLinkToken(`${TOKEN.slice(1)}/`)).toBe(false);
    expect(isDocumentLinkToken(`${TOKEN.slice(1)}=`)).toBe(false);
    expect(isDocumentLinkToken('')).toBe(false);
  });

  test('its page is /d/ and the token', () => {
    expect(documentLinkPath(TOKEN)).toBe(`/d/${TOKEN}`);
  });

  test('only a published text document goes on a link', () => {
    expect(shareRefusal({ kind: 'text', draft: false })).toBeNull();
    expect(shareRefusal({ kind: 'text', draft: true })).toBe('draft');
    expect(shareRefusal({ kind: 'whiteboard', draft: false })).toBe('whiteboard');
    // A draft is refused first: publishing comes before anything else.
    expect(shareRefusal({ kind: 'whiteboard', draft: true })).toBe('draft');
  });

  test('a link’s address is kept out of the logs', () => {
    expect(loggableUrl(`/public/documents/${TOKEN}`)).toBe('/public/documents/[token]');
  });
});

describe('drafts in the tree', () => {
  test('a page inside a draft is a draft; a draft may sit anywhere', () => {
    expect(draftNestingAllowed({ draft: true }, { draft: true })).toBe(true);
    expect(draftNestingAllowed({ draft: true }, { draft: false })).toBe(true);
    expect(draftNestingAllowed({ draft: false }, { draft: false })).toBe(true);
    expect(draftNestingAllowed({ draft: false }, { draft: true })).toBe(false);
  });

  test('published, a draft stays inside a published parent and leaves a draft one', () => {
    expect(parentOnPublish({ id: 'p', draft: false })).toBe('p');
    expect(parentOnPublish({ id: 'p', draft: true })).toBeNull();
    expect(parentOnPublish(null)).toBeNull();
  });
});
