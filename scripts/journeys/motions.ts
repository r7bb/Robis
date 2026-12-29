/**
 * Motions on a meeting card (O4): with two voting seats held, the chair
 * moves a motion, the other holder seconds it from the card, votes in a
 * roll call there, and sees it adopted as a decision without a reload; the
 * section stays inside a phone's width.
 */

import { waitUntil } from '../smoke/browser-input.ts';
import { WEB } from '../smoke/browser-session.ts';
import type { Checks } from './checks.ts';
import { api, type Person } from './people.ts';

const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };

/** A voting seat, held from today by `holder`. */
async function votingSeat(owner: Person, name: string, holder: Person): Promise<string> {
  const { seat } = await api<{ seat: { id: string } }>(
    owner.page,
    `/workspaces/${owner.workspaceId}/seats`,
    'POST',
    { name, voting: true },
  );
  await api(owner.page, `/workspaces/${owner.workspaceId}/seats/${seat.id}/terms`, 'POST', {
    userId: holder.userId,
  });
  return seat.id;
}

/** The meeting's card, found by its title. */
const card = (title: string) => `[...document.querySelectorAll('article')]
  .find((one) => one.textContent.includes(${JSON.stringify(title)}))`;

/** The motion inside the card, found by its words. */
const motionIn = (
  title: string,
  words: string,
) => `[...(${card(title)}?.querySelectorAll('article article') ?? [])]
  .find((one) => one.textContent.includes(${JSON.stringify(words)}))`;

/** A button by its words inside `scope`, an expression for an element. */
const button = (
  scope: string,
  label: string,
) => `[...((${scope})?.querySelectorAll('button') ?? [])]
  .find((one) => one.textContent.trim() === ${JSON.stringify(label)} && !one.disabled)`;

export async function motionsOnTheCard(
  checks: Checks,
  chair: Person,
  member: Person,
  meetingId: string,
  title: string,
) {
  const ws = chair.workspaceId;
  // Motions are organization mode's (O8): the chair, an admin, turns it on.
  await api(chair.page, `/workspaces/${ws}/organization`, 'PUT', { on: true });
  await votingSeat(chair, 'President', chair);
  await votingSeat(chair, 'Treasurer', member);
  for (const one of [chair, member]) {
    await api(chair.page, `/workspaces/${ws}/meetings/${meetingId}/attendance`, 'PUT', {
      userId: one.userId,
      present: true,
    });
  }
  const words = `Adopt the budget ${Date.now().toString(36)}`;
  const { motions } = await api<{ motions: { id: string; text: string }[] }>(
    chair.page,
    `/workspaces/${ws}/meetings/${meetingId}/motions`,
    'POST',
    { text: words },
  );
  const motionId = motions.find((one) => one.text === words)?.id ?? '';

  const page = member.page;
  await page.goto(`${WEB}/workspaces/${ws}/meetings`);
  const toggle = button(card(title), 'Motions');
  if (!checks.check('the meeting card offers Motions', await waitUntil(page, `!!(${toggle})`))) {
    return;
  }
  await page.eval(`(${toggle}).click()`);
  const second = button(motionIn(title, words), 'Second');
  if (
    !checks.check(
      'the other voting seat holder sees the motion and may second it',
      await waitUntil(page, `!!(${second})`),
    )
  ) {
    return;
  }
  await page.eval(`(${second}).click()`);
  checks.check(
    'seconding shows on the card',
    await waitUntil(page, `(${motionIn(title, words)})?.textContent.includes('seconded by')`),
  );

  await api(chair.page, `/workspaces/${ws}/motions/${motionId}/debate`, 'POST', {});
  await api(chair.page, `/workspaces/${ws}/motions/${motionId}/vote`, 'POST', {
    method: 'roll_call',
  });
  const yes = button(motionIn(title, words), 'Yes');
  if (!checks.check('the called vote reaches the open card', await waitUntil(page, `!!(${yes})`))) {
    return;
  }
  checks.check(
    'a roll call says, before the vote, that every seat’s vote will be read',
    await page.eval<boolean>(
      `(${motionIn(title, words)})?.textContent.includes('will see how each seat voted') ?? false`,
    ),
  );
  await page.eval(`(${yes}).click()`);
  await waitUntil(page, `!(${yes})`);
  await api(chair.page, `/workspaces/${ws}/motions/${motionId}/votes`, 'POST', { vote: 'yes' });
  await api(chair.page, `/workspaces/${ws}/motions/${motionId}/close`, 'POST', {});
  checks.check(
    'adopted, with the roll call and its decision, no reload',
    await waitUntil(
      page,
      `(() => { const text = (${motionIn(title, words)})?.textContent ?? '';
        return text.includes('Treasurer: Yes') && /DEC-\\d+/.test(text); })()`,
    ),
  );

  await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  try {
    const overflow = await page.eval<number | null>(`(() => {
      const section = (${motionIn(title, words)})?.closest('section');
      return section ? Math.round(section.getBoundingClientRect().right - window.innerWidth) : null;
    })()`);
    checks.check(
      'at a phone’s width the section stays inside the screen',
      overflow !== null && overflow <= 0,
      `${overflow}px`,
    );
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride', {});
  }
}
