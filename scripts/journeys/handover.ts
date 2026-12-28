/**
 * Handover: a member who holds an issue leaves from the People page. The
 * dialog lists what they hold, hands it all to the owner in one choice,
 * takes a note and leaves. The owner then holds the issue, reads the note
 * on Catch up, and the board's Report page opens.
 */

import { WAIT_MS, waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, join, leave, type Person, person, project } from './people.ts';

const NOTE = 'The pricing copy is half done; the draft is in the docs.';
const ISSUE = 'Write copy for the pricing page';
const DIALOG = 'dialog[open]';

const hasText = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const dialogHas = (text: string) =>
  `!!document.querySelector(${JSON.stringify(DIALOG)})?.innerText.includes(${JSON.stringify(text)})`;

/** A button whose words are exactly `label`, inside `scope`, pressed. */
const press = (label: string, scope = 'body') =>
  `(() => {
    const root = document.querySelector(${JSON.stringify(scope)});
    const el = root && [...root.querySelectorAll('button')].find((n) => n.textContent.trim() === ${JSON.stringify(label)});
    if (!el) return false;
    el.click();
    return true;
  })()`;

/** Choose `value` in the select labelled `label`, as React hears it. */
const choose = (label: string, value: string) =>
  `(() => {
    const el = document.querySelector('${DIALOG} select[aria-label=${JSON.stringify(label)}]');
    if (!el) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`;

/** The member leaves through the dialog, giving everything to `to`. */
async function leaveWithHandover(checks: Checks, member: Person, ws: string, to: string) {
  const { page } = member;
  await page.goto(`${ws}/people`);
  await waitUntil(page, hasText('Leave workspace'));
  await page.eval(press('Leave workspace'));
  checks.check(
    'Leave workspace opens the handover, listing the issue they hold',
    await waitUntil(page, `${dialogHas('Leave this workspace?')} && ${dialogHas(ISSUE)}`),
  );
  checks.check(
    'one choice gives everything to a teammate',
    await page.eval<boolean>(choose('Give everything to', to)),
  );
  await page.fill(`${DIALOG} textarea`, NOTE);
  checks.check(
    'with something handed on, the button says so',
    await waitUntil(page, `${press('Hand over and leave', DIALOG)}`),
  );
  checks.check(
    'leaving takes them back to their workspaces',
    await waitUntil(page, `location.pathname === '/workspaces'`, WAIT_MS * 2),
  );
}

export async function handoverJourney(checks: Checks, ports: readonly [number, number]) {
  process.stdout.write('Handover: leave with a note, the owner catches up\n');
  let owner: Person | undefined;
  let member: Person | undefined;
  try {
    owner = await person(ports[0], 'handowner');
    member = await person(ports[1], 'handmember');
    await join(owner, member, 'MEMBER');
    const ws = `${WEB}/workspaces/${owner.workspaceId}`;
    const projectId = await project(owner, 'Relaunch');
    const { issue } = await api<{ issue: { id: string } }>(
      owner.page,
      `/workspaces/${owner.workspaceId}/projects/${projectId}/issues`,
      'POST',
      { title: ISSUE },
    );
    await api(owner.page, `/workspaces/${owner.workspaceId}/issues/${issue.id}`, 'PATCH', {
      assigneeId: member.userId,
    });

    await leaveWithHandover(checks, member, ws, owner.userId);

    const { issue: after } = await api<{ issue: { assigneeId: string | null } }>(
      owner.page,
      `/workspaces/${owner.workspaceId}/issues/${issue.id}`,
    );
    checks.check(
      'the issue now belongs to the owner',
      after.assigneeId === owner.userId,
      String(after.assigneeId),
    );

    await owner.page.goto(`${ws}/catch-up`);
    checks.check(
      'Catch up shows the handover note',
      await waitUntil(owner.page, `${hasText('Handover notes')} && ${hasText(NOTE)}`, WAIT_MS * 2),
    );

    await owner.page.goto(`${ws}/projects/${projectId}/report`);
    checks.check(
      'the board report opens and lists the open issue',
      await waitUntil(owner.page, `${hasText('Report: Relaunch')} && ${hasText(ISSUE)}`),
    );
  } finally {
    leave([owner, member]);
  }
}
