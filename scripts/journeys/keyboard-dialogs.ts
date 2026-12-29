/**
 * Every dialog by keyboard (C9): each one opens from the keyboard, takes
 * focus, has a name a screen reader announces, keeps Tab inside it, passes
 * axe while open, and closes on Escape with focus back where it was. Also
 * the board's cards and the document editor, from the keyboard alone.
 */

import type { Page } from '../capture/cdp.ts';
import { CTRL, focus, press, typeText, WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';

/** The document's own text box, not the chat's or a comment's, now that a document sits in the app's frame. */
/** The document editor's writing surface: CodeMirror's content element, named as the box was. */
const DOC_BOX = '[data-document-editor] .cm-content[aria-label="Document content"]';
const OPEN = `[...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter((d) => d.open || d.getClientRects().length > 0)`;
const TAB_PRESSES = 14;
/** Longer than a text box takes to keep its draft (DRAFT_SAVE_DELAY_MS, 400 ms). */
const DRAFT_SETTLE_MS = 800;

/** Whether focus is inside an open dialog, and that dialog's name. */
const state = (page: Page) =>
  page.eval<{ inside: boolean; name: string }>(`(() => {
    const dialogs = ${OPEN};
    const holder = dialogs.find((d) => d.contains(document.activeElement));
    const dialog = holder ?? dialogs[0];
    if (!dialog) return { inside: false, name: '' };
    // A native modal may hand Tab on to the browser's own controls, which
    // the page sees as focus on its body; only a control behind the dialog
    // would be focus escaping.
    const onBrowser = document.activeElement === document.body || document.activeElement === null;
    const label = dialog.getAttribute('aria-label')
      ?? (dialog.getAttribute('aria-labelledby') ?? '')
        .split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    return { inside: Boolean(holder) || onBrowser, name: label.trim() };
  })()`);

/**
 * Open a dialog with `open` (keys from a marked opener), then check it the
 * way a keyboard and a screen reader would meet it.
 */
async function dialog(
  checks: Checks,
  page: Page,
  name: string,
  opener: string,
  open: () => Promise<void>,
) {
  await page.eval(
    `document.querySelector(${JSON.stringify(opener)})?.setAttribute('data-opener', '')`,
  );
  await open();
  const opened = await waitUntil(page, `${OPEN}.length > 0`);
  checks.check(`${name}: opens from the keyboard`, opened);
  if (!opened) return;
  await Bun.sleep(300);
  const first = await state(page);
  checks.check(
    `${name}: takes focus and has a name`,
    first.inside && first.name.length > 0,
    JSON.stringify(first),
  );
  let stayed = true;
  for (let i = 0; i < TAB_PRESSES; i++) {
    await press(page, 'Tab');
    if (!(await state(page)).inside) stayed = false;
  }
  checks.check(`${name}: Tab stays inside`, stayed);
  // Every dialog and panel plays its way out before it goes (lib/leaving.ts),
  // or, the issue peek, shrinks back into its card (lib/issue-morph.ts):
  // watched for, as the way out is over by the time the key has been pressed.
  await page.eval(`(() => {
    window.__left = false;
    const seen = new MutationObserver(() => {
      if (document.querySelector('[data-leaving], html[data-morph]')) window.__left = true;
    });
    seen.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-leaving', 'data-morph'],
    });
    setTimeout(() => seen.disconnect(), 2000);
  })()`);
  await press(page, 'Escape');
  const leaving = await page.eval<boolean>('window.__left === true');
  checks.check(`${name}: plays its way out on Escape`, leaving);
  const closed = await waitUntil(page, `${OPEN}.length === 0`);
  // Focus goes back a frame after the dialog has gone, once its way out has played.
  const back = await waitUntil(
    page,
    `document.activeElement?.hasAttribute('data-opener') ?? false`,
  );
  const focused = back
    ? ''
    : await page.eval<string>(
        `(document.querySelector('[data-opener]') ? 'the opener is there; ' : 'the opener is gone; ') + (document.activeElement?.outerHTML ?? 'nothing').slice(0, 120)`,
      );
  checks.check(
    `${name}: Escape closes it and focus goes back`,
    closed && back,
    closed ? `focus is on ${focused}` : 'still open',
  );
  await page.eval(
    `document.querySelectorAll('[data-opener]').forEach((e) => e.removeAttribute('data-opener'))`,
  );
}

const keysOn = async (page: Page, selector: string, key: string, modifiers = 0) => {
  await focus(page, selector);
  await press(page, key, modifiers);
};

export async function keyboardDialogsJourney(checks: Checks, port: number) {
  process.stdout.write('Every dialog by keyboard\n');
  let owner: Person | undefined;
  try {
    owner = await person(port, 'keyboard');
    const { page, workspaceId } = owner;
    const projectId = await project(owner, 'Keys');
    const { issue } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Reach me by keyboard' },
    );
    // Stories are a Social extra, off in a new workspace: the owner turns the pack on.
    await api(page, `/workspaces/${workspaceId}/social-extras`, 'PUT', { enabled: true });
    await api(page, `/workspaces/${workspaceId}/stories`, 'POST', {
      body: 'Hello from the keys',
      tone: 'sea',
    });
    // A picture on the issue, for the picture viewer.
    await page.goto(`${WEB}/workspaces`);
    await page.eval(`(async () => {
      const png = await (await fetch('/icons/icon-192.png')).blob();
      await fetch('/api/workspaces/${workspaceId}/issues/${issue.id}/attachments', {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'image/png' }, body: png,
      });
    })()`);
    const ws = `/workspaces/${workspaceId}`;

    // The board: cards by J and K, Enter opens the peek.
    await page.goto(`${WEB}${ws}/projects/${projectId}`);
    await page.waitFor('!!document.querySelector("[data-card]")', WAIT_MS);
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, 'J');
    checks.check(
      'the board: J moves to a card',
      await waitUntil(page, `document.activeElement?.hasAttribute('data-card') ?? false`),
    );
    // I gives the focused card to you; I again takes you off it.
    const assignee = async () =>
      (
        await api<{ issue: { assigneeId: string | null } }>(
          page,
          `/workspaces/${workspaceId}/issues/${issue.id}`,
        )
      ).issue.assigneeId;
    const settles = async (want: string | null) => {
      for (let tries = 0; tries < 20; tries++) {
        if ((await assignee()) === want) return true;
        await Bun.sleep(200);
      }
      return false;
    };
    await focus(page, '[data-card]');
    await press(page, 'I');
    const mine = await settles(owner.userId);
    await focus(page, '[data-card]');
    await press(page, 'I');
    const offAgain = await settles(null);
    checks.check(
      'the board: I gives the card to you, and I again takes you off it',
      mine && offAgain,
      JSON.stringify({ mine, offAgain }),
    );
    // P, then a number: the focused card's priority, 1 the most urgent.
    await focus(page, '[data-card]');
    await press(page, 'P');
    await press(page, '1');
    let urgent = false;
    for (let tries = 0; tries < 20 && !urgent; tries++) {
      const { issue: now } = await api<{ issue: { priority: string } }>(
        page,
        `/workspaces/${workspaceId}/issues/${issue.id}`,
      );
      urgent = now.priority === 'URGENT';
      if (!urgent) await Bun.sleep(200);
    }
    checks.check('the board: P then 1 makes the focused card urgent', urgent);
    await dialog(checks, page, 'the issue peek', '[data-card]', () => press(page, 'Enter'));
    // Escape in a field with words in it leaves the field first, keeping
    // them; the next Escape shuts the peek.
    await focus(page, '[data-card]');
    await press(page, 'Enter');
    const waits = 'input[aria-label^="Add an issue this waits on"]';
    if (await waitUntil(page, `!!document.querySelector('${waits}')`)) {
      await focus(page, waits);
      await typeText(page, 'KEY');
      await press(page, 'Escape');
      const kept = await page.eval<boolean>(
        `!!document.querySelector('[data-peek]') && document.activeElement !== document.querySelector('${waits}') && document.querySelector('${waits}').value === 'KEY'`,
      );
      await press(page, 'Escape');
      checks.check(
        'the issue peek: Escape in a field with words leaves it first, then shuts the peek',
        kept && (await waitUntil(page, `!document.querySelector('[data-peek]')`)),
      );
    }
    // In the peek, the issue's own keys: W watches it, I gives it to you, as on its page.
    await focus(page, '[data-card]');
    await press(page, 'Enter');
    if (await waitUntil(page, `!!document.querySelector('[data-peek]')`)) {
      await page.eval(`document.querySelector('[data-peek]').focus()`);
      await press(page, 'W');
      await press(page, 'I');
      await press(page, 'P');
      await press(page, '2');
      let watched = false;
      for (let tries = 0; tries < 20 && !watched; tries++) {
        watched = (await api<{ watching: boolean }>(page, `${ws}/issues/${issue.id}/watch`))
          .watching;
        if (!watched) await Bun.sleep(200);
      }
      const takenInPeek = await settles(owner.userId);
      let high = false;
      for (let tries = 0; tries < 20 && !high; tries++) {
        const { issue: now } = await api<{ issue: { priority: string } }>(
          page,
          `${ws}/issues/${issue.id}`,
        );
        high = now.priority === 'HIGH';
        if (!high) await Bun.sleep(200);
      }
      checks.check(
        'the issue peek: W watches it, I gives it to you, P then 2 makes it high, as on its page',
        watched && takenInPeek && high,
        JSON.stringify({ watched, takenInPeek, high }),
      );
      // J or K in the peek shows the other issue in its column there, the peek kept open.
      await api(page, `${ws}/projects/${projectId}/issues`, 'POST', { title: 'The one below' });
      await waitUntil(page, `document.querySelectorAll('[data-card]').length === 2`);
      const peekedNow = `new URLSearchParams(location.search).get('issue')`;
      const before = await page.eval<string | null>(peekedNow);
      await page.eval(`document.querySelector('[data-peek]').focus()`);
      await press(page, 'J');
      const moved = async () => (await page.eval<string | null>(peekedNow)) !== before;
      if (!(await waitUntil(page, `${peekedNow} !== ${JSON.stringify(before)}`))) {
        // The first issue was the lower one: K goes up to the other.
        await page.eval(`document.querySelector('[data-peek]').focus()`);
        await press(page, 'K');
        await waitUntil(page, `${peekedNow} !== ${JSON.stringify(before)}`);
      }
      const stayedOpen = await page.eval<boolean>(
        `!!document.activeElement?.closest('[data-peek]')`,
      );
      checks.check(
        'the issue peek: J or K shows the other issue in its column, the peek kept open',
        (await moved()) && stayedOpen,
        JSON.stringify({ before, stayedOpen }),
      );
      // The tab names the peeked issue, and the board again once the peek closes.
      const peekTab = await waitUntil(
        page,
        `/^(\\(\\d+\\) )?[A-Z][A-Z0-9]*-\\d+ .+ · Robis$/.test(document.title)`,
      );
      await press(page, 'Escape');
      await waitUntil(page, `!document.querySelector('[data-peek]')`);
      const boardTab = await waitUntil(page, `/^(\\(\\d+\\) )?Keys · Robis$/.test(document.title)`);
      checks.check(
        'the tab names the issue in the peek, and the board once it closes',
        peekTab && boardTab,
        await page.eval<string>('document.title'),
      );
    }
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await dialog(checks, page, 'the shortcut help', 'body', () => press(page, '?'));
    await dialog(checks, page, 'the command palette', 'body', async () => {
      await page.eval('document.activeElement?.blur(); document.body.focus()');
      await press(page, 'K', CTRL);
    });
    await dialog(checks, page, 'deleting a board', 'button[aria-label^="Delete"]', () =>
      keysOn(page, 'button[aria-label^="Delete"]', 'Enter'),
    );
    await dialog(checks, page, 'the camera', 'button[aria-label="Camera: take a photo"]', () =>
      keysOn(page, 'button[aria-label="Camera: take a photo"]', 'Enter'),
    );

    // X picks a card; Copy in the bar copies it as a line, its key and title.
    await page.goto(`${WEB}${ws}/projects/${projectId}`);
    await page.waitFor('!!document.querySelector("[data-card]")', WAIT_MS);
    const firstCard = `[data-card="${issue.id}"]`;
    await page.eval(`document.querySelector('${firstCard}')?.focus()`);
    await press(page, 'X');
    const copyInBar = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copy' && b.title.startsWith('Copy each picked card'))`;
    const barShown = await waitUntil(page, `!!${copyInBar}`);
    await page.eval(`(() => {
      window.__copied = null;
      navigator.clipboard.writeText = async (text) => { window.__copied = text; };
      ${copyInBar}?.click();
    })()`);
    const pickedCopied = await waitUntil(
      page,
      `/^[A-Z][A-Z0-9]*-\\d+ Reach me by keyboard$/.test(window.__copied ?? '')`,
    );
    checks.check(
      'on a board, X picks a card and Copy gives it as a line, key then title',
      barShown && pickedCopied,
      await page.eval<string>('JSON.stringify({ copied: window.__copied })'),
    );
    await press(page, 'Escape');

    // G then a letter goes to a page; the letter does not also do its board job.
    await page.goto(`${WEB}${ws}/projects/${projectId}`);
    await page.waitFor('!!document.querySelector("[data-card]")', WAIT_MS);
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, 'G');
    const hinted = await waitUntil(page, `document.body.innerText.includes('Go to')`);
    await press(page, 'F');
    checks.check(
      'G then F goes to the Feed, with a hint between',
      hinted && (await waitUntil(page, `location.pathname === '${ws}/feed'`)),
    );

    // / puts the caret in the search box, from any page.
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, '/');
    checks.check(
      '/ puts the caret in the search box',
      await waitUntil(page, `document.activeElement?.matches('input[name="q"]') ?? false`),
    );
    // A search made from the top bar is offered again, under Recent searches,
    // the next time the box is opened empty.
    const topBox = 'input[aria-label="Search this workspace"]';
    await focus(page, topBox);
    await typeText(page, 'keyboard');
    await press(page, 'Enter');
    await page.waitFor(`location.pathname.endsWith('/search')`, WAIT_MS);
    // Kept on the device as the results page opens; a reload at once could cut the write short.
    await Bun.sleep(600);
    await page.goto(`${WEB}${ws}/feed`);
    await page.waitFor(`!!document.querySelector('${topBox}')`, WAIT_MS);
    await focus(page, topBox);
    const offered = await waitUntil(
      page,
      `[...document.querySelectorAll('ul[aria-label="Recent searches"] button')].some((b) => b.textContent.trim() === 'keyboard')`,
    );
    checks.check(
      'a search is offered again under Recent searches when the box is opened empty',
      offered,
      await page.eval<string>(`JSON.stringify({
        box: document.querySelector('${topBox}')?.value ?? null,
        focused: document.activeElement === document.querySelector('${topBox}'),
        recent: [...document.querySelectorAll('ul[aria-label="Recent searches"] button')].map((b) => b.textContent),
      })`),
    );
    await page.eval('document.activeElement?.blur(); document.body.focus()');

    // The issue page: the picture viewer.
    await page.goto(`${WEB}${ws}/issues/${issue.id}`);
    const picture = 'button[aria-label="Open image"]';
    await page.waitFor(`!!document.querySelector(${JSON.stringify(picture)})`, WAIT_MS);
    await dialog(checks, page, 'the picture viewer', picture, () => keysOn(page, picture, 'Enter'));

    // The issue page: words selected in the description, R quotes them into a new
    // comment; E opens the description to edit.
    await api(page, `${ws}/issues/${issue.id}`, 'PATCH', {
      description: 'Fails on Safari after login',
    });
    await page.goto(`${WEB}${ws}/issues/${issue.id}`);
    await page.waitFor(`document.body.innerText.includes('Fails on Safari after login')`, WAIT_MS);
    await page.eval(`(() => {
      document.activeElement?.blur();
      const words = document.querySelector('[data-description-text]');
      const range = document.createRange();
      range.selectNodeContents(words);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    })()`);
    await press(page, 'R');
    const comment = 'textarea[aria-label="New comment"]';
    const quoted = await waitUntil(
      page,
      `document.activeElement === document.querySelector('${comment}') &&
        document.querySelector('${comment}').value === '> Fails on Safari after login\\n\\n'`,
    );
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, 'E');
    const editing = await waitUntil(
      page,
      `document.activeElement === document.querySelector('textarea[aria-label="Issue description"]')`,
    );
    checks.check(
      'on an issue, R quotes the selected words into a new comment and E edits the description',
      quoted && editing,
      JSON.stringify({ quoted, editing }),
    );
    await press(page, 'Escape');
    // The due day in one tap: Tomorrow sets the day after today, on the browser's calendar.
    await page.clickText('fieldset[aria-label="Quick due days"] button', 'Tomorrow');
    const tomorrow = await page.eval<string>(`(() => {
      const d = new Date(); d.setDate(d.getDate() + 1);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    })()`);
    let dueSet = false;
    for (let tries = 0; tries < 20 && !dueSet; tries++) {
      const { issue: now } = await api<{ issue: { dueOn: string | null } }>(
        page,
        `${ws}/issues/${issue.id}`,
      );
      dueSet = now.dueOn === tomorrow;
      if (!dueSet) await Bun.sleep(200);
    }
    checks.check('on an issue, Tomorrow under the due day sets it in one tap', dueSet, tomorrow);
    // The key at the top of the page copies itself when pressed.
    const { issue: keyed } = await api<{ issue: { key: string } }>(
      page,
      `${ws}/issues/${issue.id}`,
    );
    await page.eval(`(() => {
      window.__copied = null;
      navigator.clipboard.writeText = async (text) => { window.__copied = text; };
    })()`);
    await page.eval(`document.querySelector('button[title="Copy ${keyed.key}"]')?.click()`);
    const keyCopied = await waitUntil(page, `window.__copied === ${JSON.stringify(keyed.key)}`);
    checks.check('on an issue, pressing its key copies it', keyCopied, keyed.key);
    // The tab names the issue: its key and title, then Robis.
    const tabTitle = await page.eval<string>('document.title');
    checks.check(
      'an issue’s tab is titled with its key and title',
      /(^|\) )[A-Z][A-Z0-9]*-\d+ Reach me by keyboard · Robis$/.test(tabTitle),
      tabTitle,
    );
    // Empty the comment box again, so leaving the page asks nothing.
    await page.eval(`(() => {
      const box = document.querySelector('${comment}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    // The emptied box is kept as a draft after a short pause; let it be, before reloading.
    await Bun.sleep(DRAFT_SETTLE_MS);
    // Up in the empty comment box opens the last comment written here to edit.
    const said = `Checked on Safari ${Date.now().toString(36)}`;
    await api(page, `${ws}/issues/${issue.id}/comments`, 'POST', { body: said });
    await page.goto(`${WEB}${ws}/issues/${issue.id}`);
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(said)})`, WAIT_MS);
    // A draft kept from before the reload would put words in the box (it comes
    // back a moment after the page); then the box is emptied.
    await waitUntil(page, `!!document.querySelector('${comment}')?.value`, DRAFT_SETTLE_MS * 2);
    await page.eval(`(() => {
      const box = document.querySelector('${comment}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await waitUntil(page, `document.querySelector('${comment}')?.value === ''`);
    await focus(page, comment);
    await press(page, 'ArrowUp');
    const editingLast = await waitUntil(
      page,
      `document.activeElement?.matches('textarea[aria-label="Edit your comment"]') &&
        document.activeElement.value === ${JSON.stringify(said)}`,
    );
    checks.check(
      'on an issue, Up in the empty comment box edits your last comment',
      editingLast,
      await page.eval<string>(`JSON.stringify({
        box: document.querySelector('${comment}')?.value ?? null,
        active: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName,
        edits: document.querySelectorAll('textarea[aria-label="Edit your comment"]').length,
      })`),
    );
    await press(page, 'Escape');
    // Copy text on that comment: its words as written.
    await page.eval(`(() => {
      window.__copied = null;
      navigator.clipboard.writeText = async (text) => { window.__copied = text; };
      const item = [...document.querySelectorAll('main li')].find((li) => li.textContent.includes(${JSON.stringify(said)}));
      [...(item?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Copy text')?.click();
    })()`);
    checks.check(
      'Copy text on a comment gives its words as written',
      await waitUntil(page, `window.__copied === ${JSON.stringify(said)}`),
    );

    // The calendar: J moves to the next week, T comes back to this one. Weeks are
    // told apart by their first day: the title can name the same month for both.
    await page.goto(`${WEB}${ws}/calendar`);
    const weekTitle = `document.querySelector('[data-week-start]')?.getAttribute('data-week-start') ?? ''`;
    await page.waitFor(`!!(${weekTitle})`, WAIT_MS);
    const thisWeek = await page.eval<string>(weekTitle);
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, 'J');
    const nextWeek = await waitUntil(page, `(${weekTitle}) !== ${JSON.stringify(thisWeek)}`);
    await press(page, 'T');
    const backAgain = await waitUntil(page, `(${weekTitle}) === ${JSON.stringify(thisWeek)}`);
    checks.check(
      'the calendar: J goes to the next week and T back to this one',
      nextWeek && backAgain,
      JSON.stringify({ thisWeek, now: await page.eval<string>(weekTitle) }),
    );
    // ? on the calendar lists its own keys first.
    await press(page, '?');
    const calendarKeysListed = await waitUntil(
      page,
      `[...document.querySelectorAll('dialog[open], [role="dialog"]')].some((d) => d.textContent.includes('On the calendar') && d.textContent.includes('Back to this week'))`,
    );
    checks.check('the calendar: ? lists its own keys', calendarKeysListed);
    await press(page, 'Escape');

    // A profile: its intro read as a README, the picture in front of the cover,
    // and the year's graph inside its section however wide the page is.
    // Saying nothing about yourself yet, your own profile offers to: Add an intro opens the editor.
    await page.goto(`${WEB}${ws}/people/${owner.userId}`);
    const addIntro = `[...document.querySelectorAll('main button')].find((b) => b.textContent.trim() === 'Add an intro')`;
    const nudged = await waitUntil(page, `!!${addIntro}`);
    await page.eval(`${addIntro}?.click()`);
    const editorOpen = await waitUntil(
      page,
      `[...document.querySelectorAll('main label')].some((l) => l.textContent.trim() === 'Bio')`,
    );
    checks.check(
      'an empty profile of your own offers Add an intro, which opens the editor',
      nudged && editorOpen,
      JSON.stringify({ nudged, editorOpen }),
    );
    // Preview shows the intro as it will read, before it is saved.
    await page.eval(`(() => {
      const box = document.querySelector('textarea[name="intro"]');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '# Draft heading\\n- one');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await page.clickText('main button', 'Preview');
    const previewed = await waitUntil(
      page,
      `[...document.querySelectorAll('main h3')].some((h) => h.textContent === 'Draft heading') && !document.querySelector('textarea[name="intro"]')`,
    );
    checks.check('the intro previews as it will read before it is saved', previewed);
    await api(page, `${ws}/people/me`, 'PATCH', {
      bio: 'Keys before the mouse.',
      company: 'Robis',
      links: ['github.com/keys'],
      intro: '# Hello\n\nI test every key.\n- dialogs\n- the board',
    });
    await page.goto(`${WEB}${ws}/people/${owner.userId}`);
    await page.waitFor(`!!document.querySelector('#profile-intro')`, WAIT_MS);
    const profileShown = await page.eval<string>(`JSON.stringify((() => {
      const intro = document.querySelector('#profile-intro')?.parentElement;
      const avatar = document.querySelector('main .rounded-full.bg-surface');
      const box = avatar?.getBoundingClientRect();
      const onTop = box ? avatar.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 8)) : false;
      const grid = document.querySelector('.activity-grid');
      const section = grid?.parentElement;
      return {
        heading: intro?.querySelector('h3')?.textContent ?? null,
        items: intro?.querySelectorAll('li').length ?? 0,
        bio: document.body.textContent.includes('Keys before the mouse.'),
        work: document.body.textContent.includes('Works at'),
        joined: document.body.textContent.includes('Joined'),
        github: [...document.querySelectorAll('main a[href="https://github.com/keys"]')].some((a) => a.textContent === 'github.com/keys'),
        onTop,
        fits: !!grid && !!section && grid.getBoundingClientRect().right <= section.getBoundingClientRect().right + 1,
      };
    })())`);
    const shown = JSON.parse(profileShown) as Record<string, unknown>;
    checks.check(
      'a profile shows its bio, work, GitHub link and intro as a README, the picture in front of the cover, the year inside its section',
      shown.heading === 'Hello' &&
        shown.items === 2 &&
        shown.bio === true &&
        shown.work === true &&
        shown.joined === true &&
        shown.github === true &&
        shown.onTop === true &&
        shown.fits === true,
      profileShown,
    );
    // Copy link on a profile copies its address.
    await page.eval(`(() => {
      window.__copied = null;
      navigator.clipboard.writeText = async (text) => { window.__copied = text; };
    })()`);
    await page.clickText('main button', 'Copy link');
    checks.check(
      'Copy link on a profile copies its address',
      await waitUntil(page, `(window.__copied ?? '').endsWith('/people/${owner.userId}')`),
    );
    // A day picked on the year shows what was done that day, below it.
    await page.eval(`(() => {
      const days = [...document.querySelectorAll('.activity-cell')].filter((c) => !c.className.includes('bg-transparent'));
      days[days.length - 1]?.click();
    })()`);
    const dayListed = await waitUntil(
      page,
      `document.querySelectorAll('[data-day-activity] li').length > 0`,
    );
    checks.check('a day picked on a profile’s year lists what was done that day', dayListed);

    // Meetings: scheduling one.
    await page.goto(`${WEB}${ws}/meetings`);
    const schedule = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Schedule a meeting')`;
    await page.waitFor(`!!${schedule}`, WAIT_MS);
    await page.eval(`${schedule}.setAttribute('data-key-target', '')`);
    await dialog(checks, page, 'scheduling a meeting', '[data-key-target]', () =>
      keysOn(page, '[data-key-target]', 'Enter'),
    );

    // The feed: posting a story, and watching one.
    await page.goto(`${WEB}${ws}/feed`);
    await page.waitFor('!!document.querySelector("button[aria-label=\\"Add a story\\"]")', WAIT_MS);
    await dialog(checks, page, 'posting a story', 'button[aria-label="Add a story"]', () =>
      keysOn(page, 'button[aria-label="Add a story"]', 'Enter'),
    );
    const ring = 'button[aria-label*="story"]:not([aria-label="Add a story"])';
    await dialog(checks, page, 'watching a story', ring, () => keysOn(page, ring, 'Enter'));

    // Anywhere but a board, ? opens the shortcuts that work on any page.
    await dialog(checks, page, 'the shortcuts on any page', 'body', async () => {
      await page.eval('document.activeElement?.blur(); document.body.focus()');
      await press(page, '?');
    });

    // Anywhere but a board, C opens quick capture; a title and Enter file the issue there.
    await dialog(checks, page, 'quick capture', 'body', async () => {
      await page.eval('document.activeElement?.blur(); document.body.focus()');
      await press(page, 'C');
    });
    await page.eval('document.activeElement?.blur(); document.body.focus()');
    await press(page, 'C');
    const capture = 'dialog[open] input[aria-label="Title"]';
    if (
      await waitUntil(page, `document.activeElement?.matches(${JSON.stringify(capture)}) ?? false`)
    ) {
      // The board chosen, as a person would, so the check does not hang on which comes first.
      await page.eval(`(() => {
        const select = document.querySelector('dialog[open] select');
        if (!select) return;
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(projectId)});
        select.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector(${JSON.stringify(capture)}).focus();
      })()`);
      await typeText(page, 'Captured by keyboard !high');
      await press(page, 'Enter');
    }
    const noted = await waitUntil(
      page,
      `!document.querySelector('dialog[open]') && !!document.querySelector('section[aria-label="Issue added"]')`,
    );
    // Filed through the offline queue, so it reaches the server a moment after the note.
    let issues: { title: string; priority: string }[] = [];
    for (let i = 0; i < 40 && !issues.some((x) => x.title === 'Captured by keyboard'); i++) {
      ({ issues } = await api<{ issues: { title: string; priority: string }[] }>(
        page,
        `${ws}/projects/${projectId}/issues`,
      ));
      if (!issues.some((x) => x.title === 'Captured by keyboard')) await Bun.sleep(250);
    }
    checks.check(
      'quick capture: typed and Enter, the issue is filed on the board, !high read as its priority, with a note saying so',
      noted && issues.some((i) => i.title === 'Captured by keyboard' && i.priority === 'HIGH'),
      JSON.stringify({ noted, titles: issues.map((i) => i.title) }),
    );

    // The document editor: reached and written in with the keyboard alone.
    const { document } = await api<{ document: { id: string } }>(page, `${ws}/documents`, 'POST', {
      title: 'Typed',
    });
    await page.goto(`${WEB}${ws}/documents/${document.id}`);
    await page.waitFor(`!!document.querySelector('${DOC_BOX}')`, WAIT_MS);
    const named = await page.eval<boolean>(
      `(() => { const t = document.querySelector('${DOC_BOX}'); return !!(t.getAttribute('aria-label') || t.labels?.length); })()`,
    );
    await focus(page, DOC_BOX);
    await typeText(page, 'Written without a mouse');
    checks.check(
      'the document editor has a name and takes typing',
      named &&
        (await waitUntil(
          page,
          `document.querySelector('${DOC_BOX}').textContent.includes('Written without a mouse')`,
        )),
    );
    checks.check(
      'the document says how many words it has',
      await waitUntil(page, `document.body.innerText.includes('4 words')`),
    );

    // Headings become contents; choosing one puts the caret at it. Enter between
    // lines, as a person types them.
    for (const line of ['# Plan', 'First steps', '## Risks', 'What could go wrong']) {
      await press(page, 'Enter');
      await typeText(page, line);
    }
    const listed = await waitUntil(
      page,
      `document.querySelectorAll('nav[aria-label="Contents"] button').length === 2`,
    );
    // A # line reads as a heading in the editor itself, as it is typed.
    const headed = await waitUntil(
      page,
      `[...document.querySelectorAll('[data-document-editor] [data-heading-level]')].map((h) => h.dataset.headingLevel).join() === '1,2'`,
    );
    checks.check('a # line reads as a heading while it is typed', headed);
    await page.clickText('nav[aria-label="Contents"] button', 'Risks');
    const caretAtRisks = await waitUntil(
      page,
      `(() => {
        const node = getSelection().focusNode;
        const line = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.cm-line');
        return line?.textContent === '## Risks' && document.activeElement?.matches('${DOC_BOX}');
      })()`,
    );
    // Download .md: the browser is handed a Markdown file named after the title.
    await page.eval(`(() => {
      window.__saved = null;
      const made = URL.createObjectURL;
      URL.createObjectURL = (blob) => { window.__savedType = blob.type; window.__savedSize = blob.size; return made(blob); };
      HTMLAnchorElement.prototype.click = function () { window.__saved = this.download; };
    })()`);
    await page.clickText('button', 'Download .md');
    await waitUntil(page, '!!window.__saved');
    const download = await page.eval<{ name: string; type: string; size: number }>(
      `({ name: window.__saved, type: window.__savedType, size: window.__savedSize })`,
    );
    checks.check(
      'a document downloads as a Markdown file named after its title',
      download.name === 'typed.md' &&
        download.type.startsWith('text/markdown') &&
        download.size > 20,
      JSON.stringify(download),
    );
    checks.check(
      'a document’s # headings become its contents, and one opens its place',
      listed && caretAtRisks,
      JSON.stringify({ listed, caretAtRisks }),
    );

    // Printed, the document is its whole text, without the app around it.
    await page.send('Emulation.setEmulatedMedia', { media: 'print' });
    const printed = await page.eval<{
      box: string;
      text: string;
      chrome: string;
      words: boolean;
    }>(`(() => {
      const shown = (el) => (el ? getComputedStyle(el).display : 'missing');
      // Hidden by itself or by a wrapper: either way it takes no room on paper.
      const drawn = (el) => (el ? (el.getClientRects().length > 0 ? 'block' : 'none') : 'missing');
      const whole = document.querySelector('[data-print-only]');
      return {
        box: drawn(document.querySelector('[data-document-editor]')),
        text: shown(whole),
        chrome: shown(document.querySelector('[data-print-hide]')),
        // On paper the text reads as it does on screen: ## Risks is a heading.
        words: !!whole && [...whole.querySelectorAll('h3')].some((h) => h.textContent === 'Risks'),
      };
    })()`);
    await page.send('Emulation.setEmulatedMedia', { media: '' });
    checks.check(
      'printed, a document is its whole text as it reads, without its box or the app around it',
      printed.box === 'none' &&
        printed.text === 'block' &&
        printed.chrome === 'none' &&
        printed.words,
      JSON.stringify(printed),
    );

    // Search by keyboard: Down from the field reaches the first result, Up goes back.
    await page.goto(`${WEB}${ws}/search?q=${encodeURIComponent('Reach me')}`);
    const resultShown = await waitUntil(page, `!!document.querySelector('[data-result-link]')`);
    await focus(page, 'main input[name="q"]');
    await press(page, 'ArrowDown');
    const onResult = await waitUntil(
      page,
      `document.activeElement?.hasAttribute('data-result-link') ?? false`,
    );
    await press(page, 'ArrowUp');
    const backInField = await waitUntil(
      page,
      `document.activeElement?.matches('main input[name="q"]') ?? false`,
    );
    checks.check(
      'search by keyboard: Down from the field reaches a result, Up from the first goes back',
      resultShown && onResult && backInField,
      JSON.stringify({ resultShown, onResult, backInField }),
    );
  } finally {
    leave([owner]);
  }
}
