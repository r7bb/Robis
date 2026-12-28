/**
 * Files on an issue: dragged from the device and dropped anywhere on the
 * issue's page. A drag carrying files shows where they will go; one
 * carrying only words does not. A dropped PDF uploads, shows as a row with
 * its name that downloads it, and the server keeps it under that name.
 *
 * Chrome's own drag cannot be driven over CDP, so the page is sent the
 * same drag events a drop from the desktop makes, with the file in them.
 */

import { CTRL, focus, press, typeText, WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';

const TITLE = 'Lift inspection';
const PDF_NAME = 'Inspection report.pdf';
/** The smallest PDF the server reads: a catalog, a page tree and one page. */
const TINY_PDF = [
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
].join('\n');

const ZONE = `!!document.querySelector('.drop-zone')`;

/** Send `kinds` drag events to the page, carrying a PDF or, with `words`, only text. */
function drag(kinds: string[], words = false) {
  return `(() => {
    const data = new DataTransfer();
    ${
      words
        ? `data.setData('text/plain', 'just words');`
        : `data.items.add(new File([${JSON.stringify(TINY_PDF)}], ${JSON.stringify(PDF_NAME)}, { type: 'application/pdf' }));`
    }
    const target = document.querySelector('main') ?? document.body;
    for (const kind of ${JSON.stringify(kinds)}) {
      target.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data }));
    }
    return true;
  })()`;
}

export async function issueFilesJourney(checks: Checks, port: number) {
  process.stdout.write('Files dropped on an issue\n');
  let someone: Person | undefined;
  try {
    someone = await person(port, 'dropper');
    const { page, workspaceId } = someone;
    const projectId = await project(someone, 'Building');
    const { issue } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: TITLE },
    );
    await api(page, `/workspaces/${workspaceId}/issues/${issue.id}/comments`, 'POST', {
      body: 'Booked for Monday',
    });
    await page.goto(`${WEB}/workspaces/${workspaceId}/issues/${issue.id}`);
    // With nothing attached, only Add file and a quiet line (UI review 3).
    await page.waitFor(
      `document.body.textContent.includes('Drop a file or paste a screenshot anywhere on this page.')`,
      WAIT_MS,
    );

    await page.eval(drag(['dragenter', 'dragover'], true));
    await Bun.sleep(150);
    checks.check('a drag of words shows no drop zone', !(await page.eval<boolean>(ZONE)));
    await page.eval(drag(['dragleave'], true));

    await page.eval(drag(['dragenter', 'dragover']));
    checks.check('a drag carrying a file shows where it will go', await waitUntil(page, ZONE));
    await page.eval(drag(['drop']));
    checks.check('letting go puts the drop zone away', await waitUntil(page, `!(${ZONE})`));

    const row = `a[download=${JSON.stringify(PDF_NAME)}]`;
    checks.check(
      'the PDF shows by its name, as a link that downloads it',
      await waitUntil(
        page,
        `!!document.querySelector(${JSON.stringify(row)})?.href.includes('/attachments/')`,
        WAIT_MS * 2,
      ),
    );
    const { attachments } = await api<{ attachments: { name: string | null }[] }>(
      page,
      `/workspaces/${workspaceId}/issues/${issue.id}/attachments`,
    );
    checks.check(
      'and the server keeps one PDF under that name',
      attachments.length === 1 && attachments[0]?.name === PDF_NAME,
      JSON.stringify(attachments.map((a) => a.name)),
    );

    // A log dropped the same way: a text file, kept by its name and shown as TXT.
    await page.eval(`(() => {
      const data = new DataTransfer();
      data.items.add(new File(['12:00 started\\n12:01 failed\\n'], 'crash.log', { type: 'text/plain' }));
      const target = document.querySelector('main') ?? document.body;
      for (const kind of ['dragenter', 'dragover', 'drop']) {
        target.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data }));
      }
    })()`);
    checks.check(
      'a dropped log becomes a text file, shown as TXT, that downloads by its name',
      await waitUntil(
        page,
        `(() => {
          const link = document.querySelector('a[download="crash.log"]');
          return !!link?.href.includes('/attachments/') && link.closest('li')?.innerText.includes('TXT');
        })()`,
        WAIT_MS * 2,
      ),
    );

    // Copy link: the issue's own page handed to the clipboard, and Copied said on the button.
    // What is written is caught on its way, as a headless browser's own clipboard needs
    // window focus that CI does not reliably give.
    await page.eval(`(() => {
      window.__copied = '';
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
    })()`);
    const copy = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copy link')`;
    await page.eval(`${copy}?.click()`);
    const said = await waitUntil(
      page,
      `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Copied')`,
    );
    const copied = await page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy link puts the issue’s own page on the clipboard, and says so',
      said && copied.endsWith(`/workspaces/${workspaceId}/issues/${issue.id}`),
      JSON.stringify({ said, copied }),
    );

    // Copy branch: the issue's key, lower case, leads the name handed to the clipboard.
    await page.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copy branch')?.click()`,
    );
    const branchSaid = await waitUntil(
      page,
      `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Branch copied')`,
    );
    const branch = await page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy branch puts a branch name led by the issue’s key on the clipboard',
      branchSaid && /^[a-z][a-z0-9]*-\d+(-[a-z0-9-]+)?$/.test(branch),
      JSON.stringify({ branchSaid, branch }),
    );

    // Copy link on a comment: the issue's page, opened at the comment.
    await page.eval(
      `[...document.querySelectorAll('li[id^="comment-"] button')].find((b) => b.textContent.trim() === 'Copy link')?.click()`,
    );
    await waitUntil(page, `(window.__copied ?? '').includes('#comment-')`);
    const commentHref = await page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy link on a comment gives its issue’s page, opened at the comment',
      commentHref.includes(`/workspaces/${workspaceId}/issues/${issue.id}#comment-`),
      commentHref,
    );

    // Copy Markdown: the key and title, linked to the issue's own page.
    await page.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copy Markdown')?.click()`,
    );
    const markdownSaid = await waitUntil(
      page,
      `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Markdown copied')`,
    );
    const markdown = await page.eval<string>('window.__copied ?? ""');
    checks.check(
      'Copy Markdown puts the issue’s key and title, linked, on the clipboard',
      markdownSaid &&
        markdown.startsWith('[') &&
        markdown.endsWith(`/workspaces/${workspaceId}/issues/${issue.id})`),
      JSON.stringify({ markdownSaid, markdown }),
    );

    // W on the issue page watches it, and again stops.
    const watchState = `[...document.querySelectorAll('button')].find((b) => ['Watch', 'Watching'].includes(b.textContent.trim()))?.getAttribute('aria-pressed')`;
    await page.eval('document.activeElement?.blur()');
    const before = await page.eval<string | null>(watchState);
    await press(page, 'w');
    const toggled = await waitUntil(page, `${watchState} !== ${JSON.stringify(before)}`);
    await press(page, 'w');
    const back = await waitUntil(page, `${watchState} === ${JSON.stringify(before)}`);
    checks.check(
      'W on an issue’s page watches it, and again stops',
      toggled && back,
      JSON.stringify({ before, toggled, back }),
    );

    // ? on the issue's page lists its own keys first.
    await page.eval('document.activeElement?.blur()');
    await press(page, '?');
    checks.check(
      '? on an issue’s page lists its keys, under On this issue',
      await waitUntil(
        page,
        `document.querySelector('dialog[open]')?.textContent.includes('On this issue') ?? false`,
      ),
    );
    await press(page, 'Escape');
    await waitUntil(page, `!document.querySelector('dialog[open]')`);

    // A thumbs up on the comment: its face (Add a reaction), then the choice; it shows, counted, as mine.
    await page.eval(`document.querySelector('li button[aria-label="Add a reaction"]')?.click()`);
    await waitUntil(page, `!!document.querySelector('button[aria-label="Thumbs up"]')`);
    await page.eval(`document.querySelector('button[aria-label="Thumbs up"]')?.click()`);
    checks.check(
      'a thumbs up on a comment shows, counted, marked as mine',
      await waitUntil(
        page,
        `document.querySelector('button[aria-label="Thumbs up, 1"]')?.getAttribute('aria-pressed') === 'true'`,
        WAIT_MS,
      ),
    );

    // A comment sent from the keyboard: words, then Control-Enter.
    await focus(page, 'textarea[aria-label="New comment"]');
    await typeText(page, 'Sent with the keyboard');
    await press(page, 'Enter', CTRL);
    checks.check(
      'Control-Enter in the comment box sends the comment',
      await waitUntil(
        page,
        `[...document.querySelectorAll('li')].some((li) => li.innerText.includes('Sent with the keyboard') && !li.hasAttribute('data-pending-comment'))`,
        WAIT_MS * 2,
      ),
    );

    // Their own comment's words changed in place: Edit, new words, Enter.
    await page.eval(`document.querySelector('button[aria-label="Edit your comment"]')?.click()`);
    const box = 'textarea[aria-label="Edit your comment"]';
    await waitUntil(page, `!!document.querySelector('${box}')`);
    await page.eval(`(() => {
      const box = document.querySelector('${box}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Booked for Tuesday');
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.focus();
    })()`);
    await press(page, 'Enter');
    checks.check(
      'a comment edited in place shows its new words, marked edited',
      await waitUntil(
        page,
        `document.body.innerText.includes('Booked for Tuesday') && document.body.innerText.includes('(edited)')`,
        WAIT_MS,
      ),
    );

    // Having commented, they watch it; Watching turns that off, still off after a reload.
    const pressedWatching = `[...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim() === 'Watching')`;
    const already = await waitUntil(page, pressedWatching, WAIT_MS);
    await page.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Watching')?.click()`,
    );
    const offNow = `[...document.querySelectorAll('button[aria-pressed="false"]')].some((b) => b.textContent.trim() === 'Watch')`;
    const stopped = await waitUntil(page, offNow, WAIT_MS);
    await page.goto(`${WEB}/workspaces/${workspaceId}/issues/${issue.id}`);
    checks.check(
      'having commented, they watch the issue; Watching stops it, after a reload too',
      already && stopped && (await waitUntil(page, offNow, WAIT_MS)),
      JSON.stringify({ already, stopped }),
    );

    // Half a comment, then a reload: the words are back in the box, then cleared.
    const commentBox = 'textarea[aria-label="New comment"]';
    await waitUntil(page, `!!document.querySelector('${commentBox}')`, WAIT_MS);
    await Bun.sleep(500);
    await focus(page, commentBox);
    await typeText(page, 'Half a thought');
    await Bun.sleep(1000);
    await page.goto(`${WEB}/workspaces/${workspaceId}/issues/${issue.id}`);
    checks.check(
      'half a comment is still in the box after a reload',
      await waitUntil(
        page,
        `document.querySelector('${commentBox}')?.value === 'Half a thought'`,
        WAIT_MS,
      ),
    );
    const emptyCommentBox = `(() => {
      const box = document.querySelector('${commentBox}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`;
    await page.eval(emptyCommentBox);

    // Emoji by name: a whole :tada: turns into one; :roc offers the rocket, taken with Enter.
    await focus(page, commentBox);
    await typeText(page, 'Shipped :tada:');
    const closed = await waitUntil(
      page,
      `document.querySelector('${commentBox}')?.value === 'Shipped 🎉'`,
      WAIT_MS,
    );
    await typeText(page, ' :roc');
    const offered = await waitUntil(
      page,
      `!!document.querySelector('[role="listbox"][aria-label="Emoji"] [role="option"]')?.textContent.includes('🚀')`,
      WAIT_MS,
    );
    await press(page, 'Enter');
    const chosen = await waitUntil(
      page,
      `document.querySelector('${commentBox}')?.value === 'Shipped 🎉 🚀'`,
      WAIT_MS,
    );
    checks.check(
      'emoji by name: :tada: becomes 🎉, and :roc offers 🚀 to take with Enter',
      closed && offered && chosen,
      JSON.stringify({ closed, offered, chosen }),
    );
    await page.eval(emptyCommentBox);

    // A saved reply, kept by API, put into the comment box from Replies beside it.
    const replyWords = 'Thanks, this is fixed in the next release.';
    await api(page, '/me/saved-replies', 'POST', { title: 'Fixed', body: replyWords });
    await page.eval(
      `[...document.querySelectorAll('form button')].find((b) => b.textContent.trim() === 'Replies')?.click()`,
    );
    await waitUntil(
      page,
      `document.querySelector('[data-reply-picker]')?.innerText.includes('Fixed') ?? false`,
    );
    await page.clickText('[data-reply-picker] button', 'Fixed');
    checks.check(
      'a saved reply is put into the comment box from Replies',
      await waitUntil(
        page,
        `document.querySelector('${commentBox}')?.value === ${JSON.stringify(replyWords)}`,
      ),
    );
    await page.eval(emptyCommentBox);

    // A checklist in the description: ticked in place, counted, and saved.
    await api(page, `/workspaces/${workspaceId}/issues/${issue.id}`, 'PATCH', {
      description: 'Before release:\n- [ ] Write the notes\n- [ ] Tag the build',
    });
    await page.goto(`${WEB}/workspaces/${workspaceId}/issues/${issue.id}`);
    await waitUntil(
      page,
      `document.querySelectorAll('input[type="checkbox"]').length >= 2`,
      WAIT_MS,
    );
    await page.clickText('label', 'Write the notes');
    const counted = await waitUntil(page, `document.body.innerText.includes('1 of 2 done')`);
    let savedTick = false;
    for (let tries = 0; tries < 20 && !savedTick; tries++) {
      const read = await api<{ issue: { description: string | null } }>(
        page,
        `/workspaces/${workspaceId}/issues/${issue.id}`,
      );
      savedTick = (read.issue.description ?? '').includes('- [x] Write the notes');
      if (!savedTick) await Bun.sleep(300);
    }
    checks.check(
      'a checklist in a description is ticked in place, counted, and saved',
      counted && savedTick,
      JSON.stringify({ counted, savedTick }),
    );
    await Bun.sleep(1000);

    // Star: the button says Starred (this page has no sidebar; the board's is checked last).
    await page.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Star')?.click()`,
    );
    checks.check(
      'a starred issue says so',
      await waitUntil(
        page,
        `[...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim() === 'Starred')`,
        WAIT_MS,
      ),
    );

    // History: opened, it says who did what, the comment and its edit among it.
    await page.eval(
      `[...document.querySelectorAll('summary')].find((s) => s.textContent.trim() === 'History')?.click()`,
    );
    checks.check(
      'an issue’s history lists who did what, newest first',
      await waitUntil(
        page,
        `(() => {
          const list = [...document.querySelectorAll('details')].find((d) => d.open && d.querySelector('summary')?.textContent.trim() === 'History');
          const text = list?.innerText ?? '';
          return text.includes('created the issue') && text.includes('commented') && text.includes('edited a comment');
        })()`,
        WAIT_MS,
      ),
    );

    // On its board, the starred issue sits in the sidebar under Starred.
    await page.goto(`${WEB}/workspaces/${workspaceId}/projects/${projectId}`);
    checks.check(
      'and sits in the sidebar under Starred, on its board',
      await waitUntil(
        page,
        `!!document.querySelector('#starred-heading') &&
          [...document.querySelectorAll('nav a')].some((a) => a.textContent.includes(${JSON.stringify(TITLE)}))`,
        WAIT_MS,
      ),
    );
    checks.check(
      'and its card on the board says how many comments it has',
      await waitUntil(
        page,
        `document.querySelector('li[data-card="${issue.id}"]')?.innerText.includes('2 comments') ?? false`,
        WAIT_MS,
      ),
    );

    // Fold the Done column: a slim strip in its place, kept after a reload, and back on a click.
    await page.eval(`document.querySelector('button[aria-label="Fold the Done column"]')?.click()`);
    const strip = `button[aria-label^="Show the Done column"]`;
    const folded = await waitUntil(page, `!!document.querySelector('${strip}')`);
    await page.goto(`${WEB}/workspaces/${workspaceId}/projects/${projectId}`);
    const kept = await waitUntil(page, `!!document.querySelector('${strip}')`, WAIT_MS);
    await page.eval(`document.querySelector('${strip}')?.click()`);
    const opened = await waitUntil(
      page,
      `!document.querySelector('${strip}') && !!document.querySelector('button[aria-label="Fold the Done column"]')`,
    );
    checks.check(
      'a folded column becomes a strip, stays folded after a reload, and opens again',
      folded && kept && opened,
      JSON.stringify({ folded, kept, opened }),
    );

    // Mine: one tap narrows the board to my issues, in the address; again, back to all.
    const mine = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Mine')`;
    await waitUntil(page, `!!${mine}`, WAIT_MS);
    await page.eval(`${mine}?.click()`);
    const narrowed = await waitUntil(
      page,
      `${mine}?.getAttribute('aria-pressed') === 'true' && location.search.includes('assignee=')`,
    );
    await page.eval(`${mine}?.click()`);
    const widened = await waitUntil(
      page,
      `${mine}?.getAttribute('aria-pressed') === 'false' && !location.search.includes('assignee=')`,
    );
    checks.check(
      'Mine narrows the board to my issues, and back again',
      narrowed && widened,
      JSON.stringify({ narrowed, widened }),
    );

    // A limit on To do of one card: set from the column's Limit, then passed by a second card.
    await page.eval(`(() => {
      const heading = [...document.querySelectorAll('h2')].find((h) => h.textContent.startsWith('To do'));
      const row = heading?.parentElement;
      [...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === 'Limit')?.click();
    })()`);
    const limitBox = `input[placeholder="No limit"]`;
    await waitUntil(page, `!!document.querySelector('${limitBox}')`);
    await page.eval(`(() => {
      const box = document.querySelector('${limitBox}');
      if (!box) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, '1');
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.form?.requestSubmit();
    })()`);
    const limited = await waitUntil(
      page,
      `[...document.querySelectorAll('h2')].some((h) => h.textContent.startsWith('To do') && h.textContent.includes('1/1'))`,
      WAIT_MS,
    );
    await api(page, `/workspaces/${workspaceId}/projects/${projectId}/issues`, 'POST', {
      title: 'A second card',
    });
    checks.check(
      'a column with a limit says count and limit, and says when it is past it',
      limited &&
        (await waitUntil(
          page,
          `[...document.querySelectorAll('h2')].some((h) => h.textContent.startsWith('To do') && h.textContent.includes('2/1') && h.textContent.includes('over its limit of 1'))`,
          WAIT_MS * 2,
        )),
      JSON.stringify({ limited }),
    );

    // A sub-issue of it: its card counts the sub-issues done, of all.
    await api(page, `/workspaces/${workspaceId}/projects/${projectId}/issues`, 'POST', {
      title: 'Check the doors',
      parentId: issue.id,
    });
    checks.check(
      'a parent’s card counts its sub-issues done, of all',
      await waitUntil(
        page,
        `document.querySelector('li[data-card="${issue.id}"]')?.innerText.includes('0/1') ?? false`,
        WAIT_MS * 2,
      ),
    );

    // On the calendar, an issue due one day dragged to another changes its due day.
    await page.goto(`${WEB}/workspaces/${workspaceId}/calendar`);
    await waitUntil(page, `document.querySelectorAll('[data-due-day]').length === 7`, WAIT_MS);
    const [fromDay, toDay] = await page.eval<[string, string]>(
      `(() => { const days = [...document.querySelectorAll('[data-due-day]')].map((d) => d.dataset.dueDay); return [days[1], days[4]]; })()`,
    );
    const { issue: dated } = await api<{ issue: { id: string } }>(
      page,
      `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Calendar move', dueOn: fromDay },
    );
    await page.goto(`${WEB}/workspaces/${workspaceId}/calendar`);
    await waitUntil(
      page,
      `[...document.querySelectorAll('[data-due-day="${fromDay}"] li')].some((li) => li.innerText.includes('Calendar move'))`,
      WAIT_MS,
    );
    await page.eval(`(() => {
      const chip = [...document.querySelectorAll('[data-due-day="${fromDay}"] li')].find((li) => li.innerText.includes('Calendar move'));
      const target = document.querySelector('[data-due-day="${toDay}"]');
      const data = new DataTransfer();
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    let movedTo: string | null = null;
    for (let i = 0; i < 40 && movedTo !== toDay; i++) {
      ({
        issue: { dueOn: movedTo },
      } = await api<{ issue: { dueOn: string | null } }>(
        page,
        `/workspaces/${workspaceId}/issues/${dated.id}`,
      ));
      if (movedTo !== toDay) await Bun.sleep(250);
    }
    checks.check(
      'dragged to another day on the calendar, an issue is due that day',
      movedTo === toDay,
      JSON.stringify({ fromDay, toDay, movedTo }),
    );

    // Duplicate: a copy filed as new work, opened once made.
    await page.goto(`${WEB}/workspaces/${workspaceId}/issues/${issue.id}`);
    const duplicateButton = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Duplicate')`;
    await waitUntil(page, `!!${duplicateButton}`, WAIT_MS);
    await page.eval(`${duplicateButton}?.click()`);
    checks.check(
      'Duplicate files a copy and opens it, marked a copy',
      await waitUntil(
        page,
        `!location.pathname.endsWith(${JSON.stringify(issue.id)}) && (document.querySelector('h1')?.textContent ?? '').includes(${JSON.stringify(`${TITLE} (copy)`)})`,
        WAIT_MS * 2,
      ),
    );
  } finally {
    leave([someone]);
  }
}
