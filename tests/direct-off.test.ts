import { describe, expect, test } from 'bun:test';
import { directPage, directSwitchHref } from '@robis/web/features/direct/direct-off.ts';

/**
 * The Direct page, reached by an old link while a workspace has direct
 * messages off, says so instead of an empty list that asked the server for
 * conversations it will not give.
 */

describe('what the Direct page shows', () => {
  test('waits for the workspace before asking for any conversation', () => {
    expect(directPage(undefined)).toBe('waiting');
  });

  test('says direct messages are off when the workspace has them off', () => {
    expect(directPage(false)).toBe('off');
  });

  test('shows the conversations when they are on', () => {
    expect(directPage(true)).toBe('on');
  });

  test('when the workspace could not be read, leaves the list to say what went wrong', () => {
    expect(directPage(undefined, true)).toBe('on');
  });
});

describe('the way to the switch', () => {
  test('leads to the direct messages switch in the workspace settings', () => {
    expect(directSwitchHref('ws-1')).toBe('/workspaces/ws-1/settings/features#direct-policy');
  });
});
