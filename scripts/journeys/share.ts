/**
 * Sharing to Robis from another app (C8): the phone posts what was shared
 * to the manifest's share target, as a multipart form. Here the page posts
 * that same form itself, through the service worker that catches it; the
 * share page then makes an issue of it, with the picture and a PDF attached
 * and the link as its first comment.
 */

import { WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, leave, type Person, person, project } from './people.ts';

const TITLE = 'Broken sign by the lift';
const LINK = 'https://example.com/the-sign';
const PDF_NAME = 'Lift plan.pdf';
/** The smallest PDF the server reads: a catalog, a page tree and one page. */
const TINY_PDF = [
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
].join('\n');
/** Half-second looks for the upload to land: a minute in all. */
const SETTLE_TRIES = 120;

export async function shareJourney(checks: Checks, port: number) {
  process.stdout.write('Sharing to Robis\n');
  let someone: Person | undefined;
  try {
    someone = await person(port, 'sharer');
    const { page, workspaceId } = someone;
    const projectId = await project(someone, 'Building');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await page.goto(`${WEB}/workspaces`);
    await page.waitFor('!!navigator.serviceWorker?.controller', WAIT_MS);

    // What a phone's share sheet sends: a title, a link, a photo and a PDF.
    const landed = await page.eval<string>(`(async () => {
      const photo = await (await fetch('/icons/icon-192.png')).blob();
      const form = new FormData();
      form.append('title', ${JSON.stringify(TITLE)});
      form.append('url', ${JSON.stringify(LINK)});
      form.append('files', new File([photo], 'sign.png', { type: 'image/png' }));
      form.append(
        'files',
        new File([${JSON.stringify(TINY_PDF)}], ${JSON.stringify(PDF_NAME)}, { type: 'application/pdf' }),
      );
      const answer = await fetch('/share', { method: 'POST', body: form });
      return new URL(answer.url).pathname;
    })()`);
    checks.check('the service worker takes the share and sends it on', landed === '/share', landed);

    await page.goto(`${WEB}/share`);
    checks.check(
      'the share page shows the picture, the PDF by its name, and the link',
      await waitUntil(
        page,
        `!!document.querySelector('img[alt^="Shared"]') && document.body.textContent.includes(${JSON.stringify(LINK)}) && document.body.textContent.includes(${JSON.stringify(PDF_NAME)})`,
      ),
    );
    await page.waitFor(`!!document.querySelector('select option')`, WAIT_MS);
    await page.eval(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Make the issue').click()`,
    );
    checks.check(
      'making the issue opens its board',
      await waitUntil(
        page,
        `location.pathname.endsWith(${JSON.stringify(`/projects/${projectId}`)})`,
      ),
    );

    const settled = async () => {
      const { issues } = await api<{ issues: { id: string; title: string }[] }>(
        page,
        `/workspaces/${workspaceId}/projects/${projectId}/issues`,
      );
      const issue = issues.find((i) => i.title === TITLE);
      if (!issue) return null;
      const [{ attachments }, { comments }] = await Promise.all([
        api<{ attachments: { name: string | null }[] }>(
          page,
          `/workspaces/${workspaceId}/issues/${issue.id}/attachments`,
        ),
        api<{ comments: { body: string }[] }>(
          page,
          `/workspaces/${workspaceId}/issues/${issue.id}/comments`,
        ),
      ]);
      return {
        attachments: attachments.length,
        pdf: attachments.some((a) => a.name === PDF_NAME),
        link: comments.some((c) => c.body.includes(LINK)),
      };
    };
    let result = await settled();
    // The photo is queued, uploaded and resized after the board opens; a busy
    // CI runner has taken longer than 15 s, so this allows a minute.
    const done = () => result?.attachments === 2 && result.pdf && result.link;
    for (let i = 0; i < SETTLE_TRIES && !done(); i++) {
      await Bun.sleep(500);
      result = await settled();
    }
    checks.check(
      'the server has the issue, its picture, the PDF under its name, and the link',
      done() === true,
      JSON.stringify(result),
    );
    checks.check(
      'and the share is gone from the device',
      await page.eval<boolean>(`caches.has('robis-share').then((has) => !has)`),
    );
  } finally {
    leave([someone]);
  }
}
