import { describe, expect, test } from 'bun:test';
import { issueLink, markdownLink } from '@robis/web/features/issues/share-link.ts';
import { afterShareFailed, shareLabel, shareWay } from '@robis/web/lib/share-way.ts';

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

  test('a share sheet put away says nothing; one that failed falls back to copying', () => {
    expect(afterShareFailed(new DOMException('dismissed', 'AbortError'))).toBe('quiet');
    expect(afterShareFailed(new DOMException('no', 'NotAllowedError'))).toBe('copy');
    expect(afterShareFailed(new Error('broken'))).toBe('copy');
  });
});

describe('an issue as a Markdown link', () => {
  const url = 'https://robis.me/workspaces/w/issues/i';

  test('its key and title, linked', () => {
    expect(markdownLink('WEB-12', 'Fix the login redirect', url)).toBe(
      `[WEB-12 Fix the login redirect](${url})`,
    );
  });

  test('brackets and backslashes in the title cannot end the link early', () => {
    expect(markdownLink('WEB-3', 'Handle [draft] a\\b', url)).toBe(
      `[WEB-3 Handle \\[draft\\] a\\\\b](${url})`,
    );
  });

  test('a title over several lines stays on one', () => {
    expect(markdownLink('WEB-4', 'One\n two', url)).toBe(`[WEB-4 One two](${url})`);
  });
});

describe('what a share button says', () => {
  test('Share on a phone, Copy link elsewhere, until pressed', () => {
    expect(shareLabel(null, 'share')).toBe('Share');
    expect(shareLabel(null, 'copy')).toBe('Copy link');
  });

  test('then how the copy went, for a moment', () => {
    expect(shareLabel('copied', 'copy')).toBe('Copied');
    expect(shareLabel('failed', 'share')).toBe('Could not copy');
    expect(shareLabel('copied', 'copy', 'Link copied')).toBe('Link copied');
  });
});
