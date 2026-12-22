/**
 * Days away, as a teammate sees them: Ben says he is away today, and Ada,
 * in her own Chrome, is told so where it matters. On an issue due today
 * and given to him, under its due day and in its assignee list; in the
 * people suggested for an @mention; and above the box of a conversation
 * with him.
 */

import { focus, typeText, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person, project } from './people.ts';

/** Today on the page's own clock, as the app reads it. */
const LOCAL_TODAY = `(() => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
})()`;

const says = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;

export async function awayJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('Days away, seen by a teammate\n');
  let ada: Person | undefined;
  let ben: Person | undefined;
  try {
    ada = await person(ports[0], 'awayada');
    ben = await person(ports[1], 'awayben');
    await join(ada, ben, 'MEMBER');
    const today = await ben.page.eval<string>(LOCAL_TODAY);
    await api(ben.page, '/me/time-off', 'PUT', { days: [today] });

    const projectId = await project(ada, 'Away');
    const { issue } = await api<{ issue: { id: string } }>(
      ada.page,
      `/workspaces/${ada.workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: 'Due on a day away' },
    );
    await api(ada.page, `/workspaces/${ada.workspaceId}/issues/${issue.id}`, 'PATCH', {
      assigneeId: ben.userId,
      dueOn: today,
    });
    await ada.page.goto(`${WEB}/workspaces/${ada.workspaceId}/issues/${issue.id}`);
    checks.check(
      'the issue says its assignee is away on the day it is due',
      await waitUntil(ada.page, says('is away on the day it is due.')),
    );
    checks.check(
      'the assignee list marks him away today',
      await waitUntil(
        ada.page,
        `[...document.querySelectorAll('select[aria-label="Assignee"] option')].some((o) => o.textContent.includes('(away today, back'))`,
      ),
    );

    await focus(ada.page, 'textarea[aria-label="New comment"]');
    await typeText(ada.page, `@${ben.username}`);
    checks.check(
      'the @mention suggestion says he is away',
      await waitUntil(
        ada.page,
        `document.querySelector('[aria-label="People to mention"]')?.innerText.includes('Away today')`,
      ),
    );

    await api(ada.page, `/workspaces/${ada.workspaceId}/direct-messages-enabled`, 'PUT', {
      enabled: true,
    });
    const { conversation } = await api<{ conversation: { id: string } }>(
      ada.page,
      `/workspaces/${ada.workspaceId}/direct`,
      'POST',
      { userIds: [ben.userId] },
    );
    await ada.page.goto(`${WEB}/workspaces/${ada.workspaceId}/direct?c=${conversation.id}`);
    checks.check(
      'a conversation with him says he is away',
      await waitUntil(
        ada.page,
        `document.querySelector('[data-direct-box]')?.innerText.includes('is away today, back')`,
      ),
    );
  } finally {
    leave([ada, ben]);
  }
}
