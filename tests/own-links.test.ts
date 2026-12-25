import { describe, expect, test } from 'bun:test';
import { ownLink } from '@robis/web/lib/own-links.ts';

const ORIGIN = 'https://robis.me';
const WS = '28f9d182-61bf-44c6-9905-c52f38ce3a45';
const ID = '02cdcb7e-b7ee-4f54-b038-d5362023b901';
const OTHER = '6a2b3dfb-d3cb-496b-bc36-70f4348d41db';

describe('links to this workspace’s own pages', () => {
  test('an issue’s page', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID}`, ORIGIN, WS)).toEqual({
      kind: 'issue',
      id: ID,
      path: `/workspaces/${WS}/issues/${ID}`,
    });
  });

  test('a document', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/documents/${ID}`, ORIGIN, WS)?.kind).toBe(
      'document',
    );
  });

  test('a board, keeping its filters for when it opens', () => {
    expect(
      ownLink(`${ORIGIN}/workspaces/${WS}/projects/${ID}?status=in_progress`, ORIGIN, WS),
    ).toEqual({
      kind: 'board',
      id: ID,
      path: `/workspaces/${WS}/projects/${ID}?status=in_progress`,
    });
  });

  test('only what a board reads rides along; the rest is dropped', () => {
    expect(
      ownLink(`${ORIGIN}/workspaces/${WS}/projects/${ID}?status=todo&new=1&title=Pay`, ORIGIN, WS)
        ?.path,
    ).toBe(`/workspaces/${WS}/projects/${ID}?status=todo`);
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID}?next=/x`, ORIGIN, WS)?.path).toBe(
      `/workspaces/${WS}/issues/${ID}`,
    );
  });

  test('ids written in capitals are read as the same ids', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID.toUpperCase()}`, ORIGIN, WS)?.id).toBe(
      ID,
    );
  });

  test('a board with an issue open over it is that issue', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/projects/${ID}?issue=${OTHER}`, ORIGIN, WS)).toEqual(
      { kind: 'issue', id: OTHER, path: `/workspaces/${WS}/projects/${ID}?issue=${OTHER}` },
    );
  });

  test('a trailing slash and a fragment are fine', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID}/#x`, ORIGIN, WS)?.path).toBe(
      `/workspaces/${WS}/issues/${ID}#x`,
    );
  });
});

describe('links left as they are', () => {
  test('another site, even one that looks the same', () => {
    expect(ownLink(`https://evil.example/workspaces/${WS}/issues/${ID}`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`http://robis.me/workspaces/${WS}/issues/${ID}`, ORIGIN, WS)).toBeNull();
    expect(
      ownLink(`https://robis.me.evil.example/workspaces/${WS}/issues/${ID}`, ORIGIN, WS),
    ).toBeNull();
  });

  test('an empty segment, which would make the path read as another site', () => {
    expect(ownLink(`${ORIGIN}//workspaces/${WS}/issues/${ID}`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`${ORIGIN}/workspaces//${WS}/issues/${ID}`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID}//`, ORIGIN, WS)).toBeNull();
  });

  test('another workspace', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${OTHER}/issues/${ID}`, ORIGIN, WS)).toBeNull();
  });

  test('pages that are not one thing', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/feed`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/projects/${ID}/plan`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/not-an-id`, ORIGIN, WS)).toBeNull();
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/projects/${ID}?issue=nope`, ORIGIN, WS)?.kind).toBe(
      'board',
    );
  });

  test('no origin known yet, or no address at all', () => {
    expect(ownLink(`${ORIGIN}/workspaces/${WS}/issues/${ID}`, null, WS)).toBeNull();
    expect(ownLink('not a url', ORIGIN, WS)).toBeNull();
  });
});
