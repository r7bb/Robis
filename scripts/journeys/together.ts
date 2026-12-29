/**
 * Two people at once, each in a Chrome of their own: one document edited
 * by both, each seeing the other's words arrive, then an earlier version
 * restored from History (Rewind, R6) and reaching the other's open page,
 * every version kept; and a chat message that reaches the other person's
 * open room without a reload.
 */

import { CTRL, focus, press, typeText, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person } from './people.ts';

/** The editor's writing surface: CodeMirror's content element, named as the box was. */
const EDITOR = '[data-document-editor] .cm-content[aria-label="Document content"]';
const holds = (text: string) =>
  `document.querySelector('${EDITOR}')?.textContent.includes(${JSON.stringify(text)})`;

/** Put the cursor at the end of the document and type. */
async function typeAtEnd(someone: Person, text: string) {
  await someone.page.eval(`(() => {
    const el = document.querySelector('${EDITOR}');
    el.focus();
    const end = document.createRange();
    end.selectNodeContents(el.lastElementChild ?? el);
    end.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(end);
  })()`);
  await typeText(someone.page, text);
}

/** A shown button whose words are exactly `label`, pressed. */
const pressButton = (label: string) =>
  `(() => {
    const el = [...document.querySelectorAll('button')].find(
      (n) => n.textContent.trim() === ${JSON.stringify(label)} && n.getClientRects().length > 0,
    );
    if (!el) return false;
    el.click();
    return true;
  })()`;

/** Long enough for the gateway to store what was typed (its pause is half a second). */
const STORED_MS = 1500;

type Versions = { versions: { id: string; createdAt: string }[] };

/**
 * History as Rewind (R6): the document kept as a version, words added, then
 * History opened (the moment in the address), the version shown read only,
 * and Restore this version: the words go for both people, and every version
 * there before is still there, with two more.
 */
async function restoreJourney(checks: Checks, ada: Person, ben: Person, documentId: string) {
  const versionsPath = `/workspaces/${ada.workspaceId}/documents/${documentId}/versions`;
  await Bun.sleep(STORED_MS);
  await api(ada.page, versionsPath, 'POST', {});
  const before = await api<Versions>(ada.page, versionsPath);
  await typeAtEnd(ada, ' Later words.');
  await waitUntil(ben.page, holds('Later words.'));
  await Bun.sleep(STORED_MS);

  await ada.page.eval(pressButton('History'));
  // In brackets, so `!` and `.includes` apply to the words, not to half of `??`.
  const version = `(document.querySelector('[data-document-version]')?.innerText ?? '')`;
  checks.check(
    'History opens Rewind on the document, the moment in the address and the editor put away',
    await waitUntil(
      ada.page,
      `!!new URLSearchParams(location.search).get('at') && document.body.innerText.includes('Document as it was on') && !document.querySelector('${EDITOR}')?.checkVisibility()`,
    ),
  );
  checks.check(
    'it shows the version kept before the later words, read only',
    await waitUntil(
      ada.page,
      `${version}.includes('Ben too.') && !${version}.includes('Later words.') && !document.querySelector('[data-document-version] [contenteditable="true"]')`,
    ),
    await ada.page.eval<string>(version),
  );
  await ada.page.eval(pressButton('Restore this version'));
  checks.check(
    'Restore this version puts the words back for the other person too',
    await waitUntil(ben.page, `${holds('Ben too.')} && !${holds('Later words.')}`, 20_000),
  );
  const after = await api<Versions>(ada.page, versionsPath);
  const kept = before.versions.every((old) => after.versions.some((v) => v.id === old.id));
  checks.check(
    'restoring removed no version and added two: the words it replaced, then the restored ones',
    kept && after.versions.length === before.versions.length + 2,
    `${before.versions.length} before, ${after.versions.length} after`,
  );
  await ada.page.eval(pressButton('Back to now'));
  checks.check(
    'Back to now brings the editor back, reading as restored',
    await waitUntil(
      ada.page,
      `!new URLSearchParams(location.search).get('at') && !!document.querySelector('${EDITOR}')?.checkVisibility() && ${holds('Ben too.')} && !${holds('Later words.')}`,
    ),
  );
}

export async function documentJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('Two people editing one document\n');
  let ada: Person | undefined;
  let ben: Person | undefined;
  try {
    ada = await person(ports[0], 'docada');
    ben = await person(ports[1], 'docben');
    await join(ada, ben, 'MEMBER');
    const { document } = await api<{ document: { id: string } }>(
      ada.page,
      `/workspaces/${ada.workspaceId}/documents`,
      'POST',
      { title: 'Shared notes' },
    );
    const url = `${WEB}/workspaces/${ada.workspaceId}/documents/${document.id}`;
    await ada.page.goto(url);
    await ben.page.goto(url);
    await ada.page.waitFor(`!!document.querySelector('${EDITOR}')`);
    await ben.page.waitFor(`!!document.querySelector('${EDITOR}')`);

    await typeAtEnd(ada, 'Ada was here. ');
    checks.check(
      "Ben's open page shows Ada's words",
      await waitUntil(ben.page, holds('Ada was here.')),
    );
    await typeAtEnd(ben, 'Ben too.');
    checks.check("Ada's open page shows Ben's", await waitUntil(ada.page, holds('Ben too.')));
    checks.check(
      'both keep both',
      (await waitUntil(ada.page, holds('Ada was here.'))) &&
        (await waitUntil(ben.page, holds('Ada was here.'))),
    );
    await restoreJourney(checks, ada, ben, document.id);
  } finally {
    leave([ada, ben]);
  }
}

/** Records the page's requests and console errors, for a failed check to report. */
const RECORD_CALLS = `(() => {
  window.__calls = [];
  window.__errs = [];
  const original = window.fetch;
  window.fetch = async (...args) => {
    const request = args[0];
    const url = typeof request === 'string' ? request : request.url;
    const method = args[1]?.method ?? request.method ?? 'GET';
    const short = String(url).replace(/^.*\\/workspaces\\/[^/]+/, '');
    try {
      const response = await original(...args);
      window.__calls.push(method + ' ' + short + ' ' + response.status);
      return response;
    } catch (error) {
      window.__calls.push(method + ' ' + short + ' threw');
      throw error;
    }
  };
  const error = console.error;
  console.error = (...args) => { window.__errs.push(String(args[0]).slice(0, 240)); error(...args); };
  window.addEventListener('error', (event) => window.__errs.push('E ' + event.message));
})()`;

/** What the chat looks like now, for a failed check to say why. */
function chatState(page: Person['page'], words: string): Promise<unknown> {
  return page.eval(`(() => {
    const rows = [...document.querySelectorAll('[id^="message-"]')];
    const row = rows.find((r) => r.innerText.includes(${JSON.stringify(words)}));
    const active = document.activeElement;
    return {
      rows: rows.length,
      matching: rows.filter((r) => r.innerText.includes(${JSON.stringify(words)})).length,
      rowButtons: [...(row?.querySelectorAll('button') ?? [])].map((b) => b.textContent.trim()).slice(0, 8),
      editBox: document.querySelector('textarea[aria-label="Edit your message"]')?.value ?? null,
      composer: document.querySelector('textarea[aria-label^="Message #"]')?.value ?? null,
      active: active ? (active.getAttribute('aria-label') ?? active.tagName) : null,
      panels: document.querySelectorAll('aside[aria-label="Chat"]').length,
      composers: document.querySelectorAll('textarea[aria-label^="Message #"]').length,
      calls: (window.__calls ?? []).slice(-14),
      errors: (window.__errs ?? []).slice(0, 5),
    };
  })()`);
}

export async function chatJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('Chat delivery\n');
  let ada: Person | undefined;
  let ben: Person | undefined;
  try {
    ada = await person(ports[0], 'chatada');
    ben = await person(ports[1], 'chatben');
    await join(ada, ben, 'MEMBER');
    const home = `${WEB}/workspaces/${ada.workspaceId}`;
    const composer = '[aria-label="Message #general"]';
    await ada.page.goto(home);
    await ben.page.goto(home);
    await ada.page.waitFor(`!!document.querySelector('${composer}')`);
    await ben.page.waitFor(`!!document.querySelector('${composer}')`);
    await ada.page.eval(RECORD_CALLS);

    const words = `Lunch at one? ${Date.now().toString(36)}`;
    await focus(ada.page, composer);
    await typeText(ada.page, words);
    await press(ada.page, 'Enter');
    const said = `document.body.innerText.includes(${JSON.stringify(words)})`;
    checks.check('the message shows for its author', await waitUntil(ada.page, said));
    checks.check('and reaches the other open room, no reload', await waitUntil(ben.page, said));

    // Ada changes her words: Edit on her own message, new words, Enter.
    const fixed = `Lunch at half one? ${Date.now().toString(36)}`;
    await ada.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(words)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Edit')?.click();
    })()`);
    const box = 'textarea[aria-label="Edit your message"]';
    await ada.page.waitFor(`!!document.querySelector('${box}')`).catch(() => undefined);
    await ada.page.eval(`(() => {
      const box = document.querySelector('${box}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, ${JSON.stringify(fixed)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.focus();
    })()`);
    const beforeEnter = await chatState(ada.page, words);
    await press(ada.page, 'Enter');
    // The bubble marks it "edited" beside its time (data-edited).
    const edited = `[...document.querySelectorAll('[id^="message-"]')].some((row) => row.innerText.includes(${JSON.stringify(fixed)}) && !!row.querySelector('[data-edited]'))`;
    checks.check(
      'an edited message shows its new words, marked edited',
      await waitUntil(ada.page, edited),
      JSON.stringify({ beforeEnter, after: await chatState(ada.page, words) }),
    );
    checks.check(
      'and reaches the other open room the same, no reload',
      await waitUntil(ben.page, edited),
    );

    // Up in the empty message box opens her last message to edit; Escape puts it back.
    await focus(ada.page, composer);
    await press(ada.page, 'ArrowUp');
    const opened = await waitUntil(
      ada.page,
      `document.querySelector('${box}')?.value === ${JSON.stringify(fixed)}`,
    );
    await press(ada.page, 'Escape');
    checks.check(
      'Up in the empty box edits the last message sent; Escape returns to the box',
      opened &&
        (await waitUntil(
          ada.page,
          `!document.querySelector('${box}') && document.activeElement?.matches('${composer}')`,
        )),
    );

    // Ada pins her message: the row says Pinned, and Ben's open room counts it, no reload.
    await ada.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Pin')?.click();
    })()`);
    const pinnedHere = await waitUntil(
      ada.page,
      `[...document.querySelectorAll('[id^="message-"]')].some((r) => r.innerText.includes(${JSON.stringify(fixed)}) && r.innerText.includes('Pinned'))`,
    );
    const pinsButton = `[...document.querySelectorAll('aside[aria-label="Chat"] button')].find((b) => b.textContent.trim() === 'Pinned 1')`;
    const counted = await waitUntil(ben.page, `!!${pinsButton}`);
    await ben.page.eval(`${pinsButton}?.click()`);
    const listed = await waitUntil(
      ben.page,
      `document.querySelector('dialog[open]')?.innerText.includes(${JSON.stringify(fixed)})`,
    );
    await press(ben.page, 'Escape');
    // Copy link on her message: its room and the message itself, caught on its way to the
    // clipboard, as a headless browser's own needs focus that CI does not reliably give.
    await ada.page.eval(`(() => {
      window.__copied = '';
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Copy link')?.click();
    })()`);
    await waitUntil(ada.page, `!!window.__copied`);
    const copiedLink = await ada.page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy link on a message gives its room, opened at the message',
      /\/workspaces\/[^/?#]+\?[a-z]+=[0-9a-f-]+#message-[0-9a-f-]+$/.test(copiedLink),
      copiedLink,
    );
    // Copy text on the same message: its words as written.
    await ada.page.eval(`(() => {
      window.__copied = '';
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Copy text')?.click();
    })()`);
    await waitUntil(ada.page, `!!window.__copied`);
    const copiedText = await ada.page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy text on a message gives its words as written',
      copiedText === fixed,
      copiedText,
    );
    // Insights in the room's header: its two weeks, and who writes most.
    await ada.page.clickText('aside[aria-label="Chat"] header button', 'Insights');
    const insightsShown = await waitUntil(
      ada.page,
      `(() => {
        const panel = document.querySelector('[data-room-insights]');
        return !!panel && /\\d+ messages?/.test(panel.textContent) && panel.querySelectorAll('ol li').length > 0;
      })()`,
    );
    checks.check('a room’s Insights shows its two weeks and who writes most', insightsShown);
    await press(ada.page, 'Escape');
    // Send later: words, Later, In 1 hour; it waits above the box, then Send now posts it.
    const laterWords = `Notes after lunch ${Date.now().toString(36)}`;
    await focus(ada.page, composer);
    await typeText(ada.page, laterWords);
    await ada.page.click('button[title="Send later"]');
    await waitUntil(ada.page, `!!document.querySelector('[data-schedule-menu]')`);
    await ada.page.clickText('[data-schedule-menu] button', 'In 1 hour');
    const waitingStrip = `document.querySelector('ul[aria-label="Scheduled messages"]')?.innerText.includes(${JSON.stringify(laterWords)})`;
    const queued = await waitUntil(ada.page, waitingStrip);
    const boxEmptied = await ada.page.eval<boolean>(
      `document.querySelector('${composer}')?.value === ''`,
    );
    await ada.page.clickText('ul[aria-label="Scheduled messages"] button', 'Send now');
    const posted = await waitUntil(
      ben.page,
      `[...document.querySelectorAll('[id^="message-"]')].some((r) => r.innerText.includes(${JSON.stringify(laterWords)}))`,
    );
    checks.check(
      'a message scheduled for later waits above the box, and Send now posts it to the room',
      queued && boxEmptied && posted,
      JSON.stringify({ queued, boxEmptied, posted }),
    );

    // Undo send: a message just sent is taken back, gone from the other room, its words back in the box.
    const oops = `Wrong room ${Date.now().toString(36)}`;
    await focus(ada.page, composer);
    await typeText(ada.page, oops);
    await press(ada.page, 'Enter');
    const inBen = `[...document.querySelectorAll('[id^="message-"]')].some((r) => r.innerText.includes(${JSON.stringify(oops)}))`;
    const arrived = await waitUntil(ben.page, inBen);
    await ada.page.clickText('p[role="status"] button', 'Undo');
    const gone = await waitUntil(ben.page, `!${inBen}`);
    const back = await waitUntil(
      ada.page,
      `document.querySelector('${composer}')?.value.includes(${JSON.stringify(oops)})`,
    );
    checks.check(
      'Undo just after sending takes the message back and puts its words in the box',
      arrived && gone && back,
      JSON.stringify({ arrived, gone, back }),
    );
    await ada.page.eval(`(() => {
      const box = document.querySelector('${composer}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

    // Save her message: the button says Saved, and it is on her own Saved list.
    await ada.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Save')?.click();
    })()`);
    const savedHere = await waitUntil(
      ada.page,
      `[...document.querySelectorAll('[id^="message-"]')].some((r) => r.innerText.includes(${JSON.stringify(fixed)}) && [...r.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim() === 'Saved'))`,
    );
    const savedList = await api<{ saved: { body: string }[] }>(
      ada.page,
      `/workspaces/${ada.workspaceId}/saved-messages`,
    );
    checks.check(
      'a saved message says Saved and is on its saver’s list',
      savedHere && savedList.saved.some((m) => m.body === fixed),
      JSON.stringify({ savedHere, saved: savedList.saved.length }),
    );

    // Ben marks the room unread from Ada's message: "New" moves to it and the room counts again.
    await ben.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Mark unread')?.click();
    })()`);
    const newLine = await waitUntil(
      ben.page,
      `document.body.textContent.includes('New messages from here')`,
    );
    let waiting = 0;
    for (let tries = 0; tries < 20 && waiting === 0; tries++) {
      const reads = await api<{ rooms: { unread: number }[] }>(
        ben.page,
        `/workspaces/${ada.workspaceId}/channel-reads`,
      );
      waiting = Math.max(0, ...reads.rooms.map((room) => room.unread));
      if (waiting === 0) await Bun.sleep(250);
    }
    checks.check(
      'marking a room unread from a message shows New there and counts the room again',
      newLine && waiting > 0,
      JSON.stringify({ newLine, waiting }),
    );

    // Ben mutes the room from its header, and unmutes it again: his alone.
    const bensPage = ben.page;
    const readsPath = `/workspaces/${ada.workspaceId}/channel-reads`;
    const mutedNow = async () => {
      const reads = await api<{ rooms: { muted: boolean }[] }>(bensPage, readsPath);
      return reads.rooms.some((room) => room.muted);
    };
    const muteButton = (label: string) =>
      `[...document.querySelectorAll('aside[aria-label="Chat"] header button')].find((b) => b.textContent.trim() === '${label}')`;
    await ben.page.eval(`${muteButton('Mute')}?.click()`);
    let mutedRoom = false;
    for (let tries = 0; tries < 20 && !mutedRoom; tries++) {
      mutedRoom = await mutedNow();
      if (!mutedRoom) await Bun.sleep(200);
    }
    const shownMuted = await waitUntil(ben.page, `!!${muteButton('Muted')}`);
    await ben.page.eval(`${muteButton('Muted')}?.click()`);
    let heardAgain = false;
    for (let tries = 0; tries < 20 && !heardAgain; tries++) {
      heardAgain = !(await mutedNow());
      if (!heardAgain) await Bun.sleep(200);
    }
    checks.check(
      'a room muted from its header is muted for that person, and unmuted again',
      mutedRoom && shownMuted && heardAgain,
      JSON.stringify({ mutedRoom, shownMuted, heardAgain }),
    );

    // Ben replies to Ada's message: Replying to shows over his box, and his reply
    // reaches Ada quoting hers.
    await ben.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(fixed)}));
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Reply')?.click();
    })()`);
    const replyBar = await waitUntil(
      ben.page,
      `document.querySelector('${composer}')?.closest('form')?.textContent.includes('Replying to') ?? false`,
    );
    const answer = `Half one suits me ${Date.now().toString(36)}`;
    await focus(ben.page, composer);
    await typeText(ben.page, answer);
    await press(ben.page, 'Enter');
    const quoted = await waitUntil(
      ada.page,
      `[...document.querySelectorAll('[id^="message-"]')].some((r) => r.innerText.includes(${JSON.stringify(answer)}) &&
        r.querySelector('button[title="Go to the message this answers"]')?.textContent.includes(${JSON.stringify(fixed.slice(0, 20))}))`,
    );
    const barGone = await waitUntil(
      ben.page,
      `!document.querySelector('${composer}')?.closest('form')?.textContent.includes('Replying to')`,
    );
    checks.check(
      'a reply shows Replying to while written, and reaches the other room quoting what it answers',
      replyBar && quoted && barGone,
      JSON.stringify({ replyBar, quoted, barGone }),
    );

    // Ada names Ben with @: the box suggests him, Tab puts his name in, and
    // once sent he has a mention in his inbox, leading to the message.
    await focus(ada.page, composer);
    await typeText(ada.page, `Over to @${ben.username.slice(0, 3)}`);
    const suggested = await waitUntil(
      ada.page,
      `document.querySelector('[role="listbox"][aria-label="People to mention"]')?.textContent.includes(${JSON.stringify(ben.username)}) ?? false`,
    );
    await press(ada.page, 'Tab');
    const named = await waitUntil(
      ada.page,
      `document.querySelector('${composer}')?.value.includes(${JSON.stringify(`@${ben.username}`)}) ?? false`,
    );
    await press(ada.page, 'Enter');
    let mentioned = false;
    for (let tries = 0; tries < 20 && !mentioned; tries++) {
      const inbox = await api<{
        notifications: { kind: string; payload: { channelId?: string } }[];
      }>(ben.page, '/notifications');
      mentioned = inbox.notifications.some(
        (item) => item.kind === 'mention' && !!item.payload.channelId,
      );
      if (!mentioned) await Bun.sleep(250);
    }
    // In Ben's open room the message is marked as naming him, his name a link to his profile.
    const markedForBen = await waitUntil(
      ben.page,
      `[...document.querySelectorAll('[data-message-row][data-mentions-me]')].some((row) =>
        row.textContent.includes('Over to') &&
        !!row.querySelector('a[href$="/people/${ben.userId}"]'))`,
    );
    checks.check(
      'an @name in chat is suggested as it is typed, and tells that person in their inbox',
      suggested && named && mentioned,
      JSON.stringify({ suggested, named, mentioned }),
    );
    checks.check(
      'a chat message naming you is marked, your name linked to your profile',
      markedForBen,
    );

    // Ben's inbox by keyboard: Down from the tabs reaches the mention, Delete dismisses it.
    await ben.page.clickText('button[aria-expanded]', 'Inbox');
    const tab = `[role="tab"][aria-selected="true"]`;
    await waitUntil(ben.page, `!!document.querySelector('${tab}')`);
    await ben.page.eval(`document.querySelector('${tab}')?.focus()`);
    const entries = `document.querySelectorAll('[data-entry-link]').length`;
    // Read afresh on opening: the mention shows once the list has come back.
    await waitUntil(ben.page, `${entries} > 0`);
    const before = await ben.page.eval<number>(entries);
    await press(ben.page, 'ArrowDown');
    const onEntry = await waitUntil(
      ben.page,
      `document.activeElement?.hasAttribute('data-entry-link') ?? false`,
    );
    // H opens the entry's snooze choices, focus on the first of them.
    await press(ben.page, 'H');
    const snoozing = await waitUntil(
      ben.page,
      `!!document.activeElement?.closest('[data-snooze-choices]')`,
    );
    // R answers the mention where it was said: the answer reaches Ada's open room.
    // The entry that can be answered: the one whose Reply button sits beside it.
    await ben.page.eval(`(() => {
      let entry = document.querySelector('button[title="Reply (R)"]');
      while (entry && !entry.querySelector('[data-entry-link]')) entry = entry.parentElement;
      entry?.querySelector('[data-entry-link]')?.focus();
    })()`);
    await press(ben.page, 'R');
    const replying = await waitUntil(
      ben.page,
      `!!document.activeElement?.closest('[data-inbox-reply]')`,
    );
    const fromInbox = `Taking it ${Date.now().toString(36)}`;
    await typeText(ben.page, fromInbox);
    await press(ben.page, 'Enter', CTRL);
    const sentShown = await waitUntil(ben.page, `document.body.innerText.includes('See it there')`);
    const answered = await waitUntil(
      ada.page,
      `document.body.innerText.includes(${JSON.stringify(fromInbox)})`,
    );
    checks.check(
      'R answers a mention from the inbox, and the answer reaches the room it was said in',
      replying && sentShown && answered,
      JSON.stringify({ replying, sentShown, answered }),
    );

    await ben.page.eval(`document.querySelector('[data-entry-link]')?.focus()`);
    await press(ben.page, 'Delete');
    const dismissed = await waitUntil(ben.page, `${entries} < ${before}`);
    await press(ben.page, 'Escape');
    checks.check(
      'the inbox by keyboard: Down from the tabs reaches an entry, H offers to snooze it, Delete dismisses it',
      before > 0 && onEntry && snoozing && dismissed,
      JSON.stringify({ before, onEntry, snoozing, dismissed }),
    );

    // Also send to: one message from #general reaches a second room too. Ben
    // opens the room, as a teammate would; Ada's list hears of it, and the
    // button shows once there is somewhere else to send to.
    const wsPath = `/workspaces/${ada.workspaceId}`;
    const { channel: launch } = await api<{ channel: { id: string } }>(
      ben.page,
      `${wsPath}/channels`,
      'POST',
      { name: `launch-${Date.now().toString(36)}` },
    );
    const alsoButton = 'button[title="Also send to other rooms"]';
    await waitUntil(ada.page, `!!document.querySelector('${alsoButton}')`);
    await ada.page.eval(`document.querySelector('${alsoButton}')?.click()`);
    const roomOffered = await waitUntil(
      ada.page,
      `[...document.querySelectorAll('[data-also-send-panel] label')].some((label) => label.textContent.includes('launch-'))`,
    );
    await ada.page.eval(`[...document.querySelectorAll('[data-also-send-panel] label')]
      .find((label) => label.textContent.includes('launch-'))?.querySelector('input')?.click()`);
    await ada.page.eval(`document.querySelector('${alsoButton}')?.click()`);
    const chipShown = await waitUntil(
      ada.page,
      `document.querySelector('[data-also-to]')?.textContent.includes('launch-') ?? false`,
    );
    const everywhere = `Release at four ${Date.now().toString(36)}`;
    await focus(ada.page, composer);
    await typeText(ada.page, everywhere);
    await press(ada.page, 'Enter');
    const sentLine = await waitUntil(
      ada.page,
      `document.body.innerText.includes('Sent to #general')`,
    );
    let inLaunch = false;
    for (let tries = 0; tries < 20 && !inLaunch; tries++) {
      const { messages } = await api<{ messages: { body: string }[] }>(
        ada.page,
        `${wsPath}/channels/${launch.id}/messages`,
      );
      inLaunch = messages.some((message) => message.body === everywhere);
      if (!inLaunch) await Bun.sleep(250);
    }
    const inGeneral = await waitUntil(
      ben.page,
      `document.body.innerText.includes(${JSON.stringify(everywhere)})`,
    );
    checks.check(
      'Also send to: one message from a room reaches another room as well',
      roomOffered && chipShown && sentLine && inLaunch && inGeneral,
      JSON.stringify({ roomOffered, chipShown, sentLine, inLaunch, inGeneral }),
    );

    checks.check(
      'a pinned message is marked, and the other open room counts and lists it, no reload',
      pinnedHere && counted && listed,
      JSON.stringify({ pinnedHere, counted, listed }),
    );

    // A long conversation scrolls back to its start and opens at its end: the
    // panel once pinned its column so the oldest messages sat out of reach.
    const ws = `/workspaces/${ada.workspaceId}`;
    const { channels } = await api<{ channels: { id: string }[] }>(ada.page, `${ws}/channels`);
    for (let n = 1; n <= 30; n++) {
      await api(ada.page, `${ws}/channels/${channels[0]!.id}/messages`, 'POST', {
        body: `Catching up, part ${n}: long enough to take a line or two in the panel.`,
      });
    }
    await ben.page.goto(home);
    await ben.page.waitFor(`document.body.innerText.includes('Catching up, part 30')`);
    // Settled at the end: what loads in after the messages are drawn may
    // still grow the column for a moment, and the panel keeps up with it.
    const list = `[...document.querySelectorAll('div')].find((el) =>
      getComputedStyle(el).overflowY === 'auto' && el.querySelector('[id^="message-"]'))`;
    const settled = await waitUntil(
      ben.page,
      `(() => { const l = ${list}; return !!l && l.scrollHeight - l.scrollTop - l.clientHeight < 4; })()`,
    );
    const scroll = await ben.page.eval<{
      room: number;
      atEnd: boolean;
      backToStart: boolean;
    }>(`(() => {
      const list = [...document.querySelectorAll('div')].find((el) =>
        getComputedStyle(el).overflowY === 'auto' && el.querySelector('[id^="message-"]'));
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 4;
      list.scrollTop = 0;
      return { room: list.scrollHeight - list.clientHeight, atEnd, backToStart: list.scrollTop === 0 };
    })()`);
    checks.check('a long conversation can be scrolled', scroll.room > 0, JSON.stringify(scroll));
    checks.check(
      'and opens at its newest message',
      settled && scroll.atEnd,
      await ben.page.eval<string>(`(() => {
        const l = ${list};
        const box = document.querySelector('textarea[aria-label^="Message #"]');
        const aside = document.querySelector('aside[aria-label="Chat"]'); const parts = aside ? [...aside.querySelectorAll(':scope > *, :scope > div > section > *')].map((el) => el.tagName.toLowerCase() + ':' + el.offsetHeight) : []; return JSON.stringify({ gap: l ? l.scrollHeight - l.scrollTop - l.clientHeight : null, client: l?.clientHeight, composer: box?.value ?? null, composerHeight: box?.offsetHeight ?? null, viewport: innerHeight, panels: document.querySelectorAll('aside[aria-label="Chat"]').length, lists: document.querySelectorAll('[id^="message-"]').length, parts });
      })()`),
    );
    checks.check('and scrolls back to its first', scroll.backToStart);

    // A reply to a message more than a page back: its quote finds the original,
    // loading older messages until it is there, and brings it into view.
    const room = `${ws}/channels/${channels[0]!.id}/messages`;
    const oldest = await api<{ message: { id: string } }>(ada.page, room, 'POST', {
      body: `Way back when ${Date.now().toString(36)}`,
    });
    for (let n = 1; n <= 55; n++) {
      await api(ada.page, room, 'POST', { body: `Filler ${n}` });
    }
    const farReply = `About that old one ${Date.now().toString(36)}`;
    await api(ada.page, room, 'POST', { body: farReply, replyToId: oldest.message.id });
    await ben.page.goto(home);
    await ben.page.waitFor(`document.body.innerText.includes(${JSON.stringify(farReply)})`);
    const original = `document.getElementById('message-${oldest.message.id}')`;
    const notYet = await ben.page.eval<boolean>(`!${original}`);
    await ben.page.eval(`(() => {
      const row = [...document.querySelectorAll('[id^="message-"]')].find((r) =>
        r.innerText.includes(${JSON.stringify(farReply)}));
      row?.querySelector('button[title="Go to the message this answers"]')?.click();
    })()`);
    // Focused and on screen: inside the scrolling list, not snapped back to its end.
    const found = await waitUntil(
      ben.page,
      `(() => {
        const row = ${original};
        const box = row?.closest('.overflow-y-auto')?.getBoundingClientRect();
        const at = row?.getBoundingClientRect();
        return !!row && document.activeElement === row && !!box && !!at &&
          at.bottom > box.top && at.top < box.bottom;
      })()`,
    );
    checks.check(
      'a quote of a message further back loads older messages and goes to it',
      notYet && found,
      JSON.stringify({ notYet, found }),
    );

    // A web address in a message is a link that opens in a new tab, without the
    // full stop after it; nothing else in the words becomes one.
    const linkWords = `Notes at https://example.com/notes?v=${Date.now().toString(36)}.`;
    await api(ada.page, room, 'POST', { body: linkWords });
    const linked = await waitUntil(
      ben.page,
      `(() => {
        const a = [...document.querySelectorAll('[id^="message-"] a[href^="https://example.com/notes"]')].pop();
        return !!a && a.target === '_blank' && a.rel.includes('noopener') && a.rel.includes('ugc') &&
          !a.textContent.endsWith('.') && a.closest('p')?.innerText.trim().endsWith('.');
      })()`,
    );
    checks.check(
      'a web address in a message is a link that opens in a new tab, its full stop left out',
      linked,
    );

    // Ben is up in the history (at the old message): the way back says a message came in.
    const jumpButton = `[...document.querySelectorAll('aside[aria-label="Chat"] button')].find((b) => /new message|Back to the latest/.test(b.textContent))`;
    const offered = await waitUntil(
      ben.page,
      `/1 new message/.test(${jumpButton}?.textContent ?? '')`,
    );
    await ben.page.eval(`${jumpButton}?.click()`);
    const atEnd = await waitUntil(
      ben.page,
      `(() => {
        const list = [...document.querySelectorAll('aside[aria-label="Chat"] .overflow-y-auto')].find((l) => l.querySelector('[id^="message-"]'));
        return !!list && list.scrollHeight - list.scrollTop - list.clientHeight < 160 && !(${jumpButton});
      })()`,
    );
    checks.check(
      'reading up in a room, a new message is counted on a way back, which goes to the latest',
      offered && atEnd,
      JSON.stringify({
        offered,
        atEnd,
        button: await ben.page.eval<string | null>(`${jumpButton}?.textContent ?? null`),
      }),
    );
  } finally {
    leave([ada, ben]);
  }
}
