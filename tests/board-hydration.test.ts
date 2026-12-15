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
 */
const PAGE = 'frontend/app/workspaces/[workspaceId]/(board)/projects/[projectId]/page.tsx';
const HOOK = 'frontend/lib/use-hydrated.ts';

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
    expect(page).toMatch(/hydrated \?\s*\(?\s*<ProjectBoard/);
  });
});
