/**
 * A quieter feed: the Following tab starts empty with teammates to follow,
 * following one from there fills it with their posts and nobody else's, the
 * arrow keys move between tabs, and Everyone opens on what is happening,
 * the check-in first, above the posts.
 */

import { press, WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person } from './people.ts';

const tab = (name: string) =>
  `[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim().startsWith(${JSON.stringify(name)}))`;

export async function followingJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('A quieter feed\n');
  let reader: Person | undefined;
  let writer: Person | undefined;
  try {
    reader = await person(ports[0], 'reader');
    writer = await person(ports[1], 'writer');
    await join(reader, writer, 'MEMBER');
    const ws = `/workspaces/${reader.workspaceId}`;
    await api(writer.page, `${ws}/posts`, 'POST', { body: 'From someone worth following' });
    await api(reader.page, `${ws}/posts`, 'POST', { body: 'From the reader' });

    const { page } = reader;
    await page.goto(`${WEB}${ws}/feed`);
    await page.waitFor(`!!${tab('Following')}`, WAIT_MS);
    await page.eval(`${tab('Following')}.click()`);
    checks.check(
      'an empty Following tab offers teammates to follow',
      await waitUntil(
        page,
        `!!document.querySelector('[role="tabpanel"] button[aria-label^="Follow "]')`,
      ),
    );
    await page.eval(
      `document.querySelector('[role="tabpanel"] button[aria-label^="Follow "]').click()`,
    );
    checks.check(
      'following someone fills the tab with their posts',
      await waitUntil(
        page,
        `document.querySelector('[role="tabpanel"]').textContent.includes('From someone worth following')`,
      ),
    );

    await page.eval(`${tab('Following')}.focus()`);
    await press(page, 'ArrowRight');
    checks.check(
      'the arrow keys move to Everyone, which opens on what is happening, the check-in first',
      await waitUntil(
        page,
        `${tab('Everyone')}.getAttribute('aria-selected') === 'true' && document.activeElement === ${tab('Everyone')} && document.querySelector('[role="tabpanel"]').textContent.includes('What are you working on')`,
      ),
    );

    // A space: follow it from its page, and its new threads come to Following.
    const { space } = await api<{ space: { id: string } }>(writer.page, `${ws}/spaces`, 'POST', {
      name: 'IT help',
    });
    await page.goto(`${WEB}${ws}/spaces/${space.id}`);
    const follow = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Follow')`;
    await page.waitFor(`!!${follow}`, WAIT_MS);
    await page.eval(`${follow}.click()`);
    await page.waitFor(
      `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Following')`,
      WAIT_MS,
    );
    await api(writer.page, `${ws}/spaces/${space.id}/threads`, 'POST', {
      kind: 'question',
      title: 'Why does the VPN drop at noon',
    });
    await page.goto(`${WEB}${ws}/feed`);
    await page.waitFor(`!!${tab('Following')}`, WAIT_MS);
    await page.eval(`${tab('Following')}.click()`);
    checks.check(
      'following a space brings its new threads to the Following tab',
      await waitUntil(
        page,
        `document.querySelector('[role="tabpanel"]').textContent.includes('Why does the VPN drop at noon')`,
      ),
    );

    // A link to one post (Copy link, an email) opens the feed at it, on Everyone,
    // even with Following last chosen; the post's own Copy link gives that address.
    const { post } = await api<{ post: { id: string } }>(writer.page, `${ws}/posts`, 'POST', {
      body: 'Linked straight to',
    });
    // From another page, so the feed loads afresh rather than only moving to the hash.
    await page.goto(`${WEB}/workspaces`);
    await page.goto(`${WEB}${ws}/feed#post-${post.id}`);
    const landed = await waitUntil(page, `document.activeElement?.id === 'post-${post.id}'`);
    const onEveryone = await page.eval<boolean>(
      `${tab('Everyone')}?.getAttribute('aria-selected') === 'true'`,
    );
    await page.eval(`(() => {
      window.__copied = null;
      navigator.clipboard.writeText = async (text) => { window.__copied = text; };
      [...document.getElementById('post-${post.id}').querySelectorAll('button')]
        .find((b) => b.textContent.trim() === 'Copy link')?.click();
    })()`);
    const copiedPost = await waitUntil(
      page,
      `(window.__copied ?? '').endsWith('/feed#post-${post.id}')`,
    );
    checks.check(
      'a link to a post opens the feed at it, on Everyone, and the post copies that link',
      landed && onEveryone && copiedPost,
      JSON.stringify({ landed, onEveryone, copiedPost }),
    );
  } finally {
    leave([reader, writer]);
  }
}
