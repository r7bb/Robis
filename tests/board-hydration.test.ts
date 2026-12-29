import { describe, expect, test } from 'bun:test';

/*
 * The board sits in its own Suspense boundary, which React may hydrate after
 * the workspace frame around it. By then the frame's queries (the boards,
 * the workspace and your role) can have answered into the shared cache, so
 * the board's first client render showed the board's name where the server
 * had written "this board", and buttons the server had left out: React threw
 * error 418 and drew the board again (seen in WebKit, which hydrates later).
 * The board now mounts only once the page has hydrated, so its first render
 * on the client is never compared with the server's.
 *
 * The frame had the same race one level up: the layout above it asks who you
 * are and for the workspace, and the frame, in a boundary of its own, could
 * hydrate after they answered (the sandbox banner wrote the real time where
 * the server had a placeholder). It has no boundary now, so it hydrates in
 * the same pass as the layout, before any query can answer.
 */
const PAGE = 'frontend/app/workspaces/[workspaceId]/(board)/projects/[projectId]/page.tsx';
const HOOK = 'frontend/lib/use-hydrated.ts';
const FRAME_LAYOUT = 'frontend/app/workspaces/[workspaceId]/(board)/layout.tsx';

describe('the board and hydration', () => {
  test('useHydrated is false on the server and while hydrating, true after', async () => {
    const hook = await Bun.file(HOOK).text();
    expect(hook).toMatch(
      /useSyncExternalStore\(\s*noSubscription,\s*\(\) => true,\s*\(\) => false,?\s*\)/,
    );
  });

  test('the board page draws the board only once hydrated', async () => {
    const page = await Bun.file(PAGE).text();
    expect(page).toContain("from '../../../../../../lib/use-hydrated.ts'");
    expect(page).toMatch(/hydrated \?\s*\(?\s*<(ProjectBoard|BoardOrRewind)/);
  });

  test('the workspace frame hydrates with the layout above it, not after', async () => {
    const layout = await Bun.file(FRAME_LAYOUT).text();
    expect(layout).not.toContain('<Suspense');
    expect(layout).toContain('<WorkspaceFrame>');
  });
});
