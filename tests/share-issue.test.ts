import { describe, expect, test } from 'bun:test';
import { issueLink, shareWay } from '@robis/web/features/issues/share-link.ts';

describe('the link to an issue', () => {
  test('its own page, on the address the app is served from', () => {
    expect(issueLink('https://robis.me', 'ws-1', 'is-9')).toBe(
      'https://robis.me/workspaces/ws-1/issues/is-9',
    );
  });

  test('ids are kept to one path segment each', () => {
    expect(issueLink('https://robis.me', 'a/b', 'c?d')).toBe(
      'https://robis.me/workspaces/a%2Fb/issues/c%3Fd',
    );
  });
});

describe('how an issue is shared', () => {
  test('the phone’s own share sheet where there is one and a finger is the pointer', () => {
    expect(shareWay({ canShare: true, coarsePointer: true })).toBe('share');
  });

  test('copied otherwise: no share sheet, or a mouse, where copying is what people expect', () => {
    expect(shareWay({ canShare: false, coarsePointer: true })).toBe('copy');
    expect(shareWay({ canShare: true, coarsePointer: false })).toBe('copy');
  });
});
