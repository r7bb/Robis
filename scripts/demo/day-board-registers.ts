/**
 * The board's standing registers in demo:day (day-board.ts), each kept
 * once and left as it is on later runs: every person's own register of
 * interests (John's waiting to be confirmed), the risk register with the
 * security risk reduced by an issue, the skills matrix with everyone's
 * own ratings, the register of delegated authority, the committees with
 * their terms of reference, and a dues period with some marked paid.
 */

import {
  COMMITTEES,
  CONFIRMS,
  DELEGATIONS,
  type DelegationPlan,
  DUES_MARKS,
  DUES_PERIOD,
  INTERESTS,
  PEN_TEST_ISSUE,
  RISKS,
  type RiskPlan,
  SKILL_RATINGS,
  SKILLS,
} from './day-board-content.ts';
import type { Cast } from './day-board-plan.ts';
import { type BoardRoom, base, boardStep, documentId, idOf, seatId } from './day-board-room.ts';
import { localDay } from './day-dates.ts';

const CAST: readonly Cast[] = ['owner', 'alex', 'john', 'mia'];
const day = (offset: number) => localDay(new Date(), offset);

/** Each person's own entries, when their register is empty, and their confirmation. */
async function interests(room: BoardRoom): Promise<number> {
  const { people } = await room.people.owner.call<{
    people: { userId: string; entries: unknown[]; confirmedAt: string | null }[];
  }>('GET', `${base(room)}/interests`);
  let added = 0;
  for (const who of CAST) {
    const theirs = people.find((p) => p.userId === idOf(room, who));
    if (theirs && (theirs.entries.length > 0 || theirs.confirmedAt)) continue;
    const person = room.people[who];
    for (const entry of INTERESTS[who]) {
      await person.call('POST', `${base(room)}/interests`, entry);
      added += 1;
    }
    if (CONFIRMS.includes(who)) await person.call('POST', `${base(room)}/interests/confirm`);
  }
  return added;
}

/** The issue the security risk is reduced by, filed by Alex. */
async function penTest(room: BoardRoom, projectId: string): Promise<string> {
  const { issue } = await room.people.alex.call<{ issue: { id: string } }>(
    'POST',
    `${base(room)}/projects/${projectId}/issues`,
    {
      title: PEN_TEST_ISSUE.title,
      assigneeId: idOf(room, PEN_TEST_ISSUE.assignee),
      status: PEN_TEST_ISSUE.status,
      priority: 'HIGH',
      dueOn: day(PEN_TEST_ISSUE.dueInDays),
    },
  );
  return issue.id;
}

async function addRisk(room: BoardRoom, risk: RiskPlan, projectId: string | null) {
  const { risk: made } = await room.people.owner.call<{ risk: { id: string } }>(
    'POST',
    `${base(room)}/risks`,
    {
      title: risk.title,
      description: risk.description,
      likelihood: risk.likelihood,
      impact: risk.impact,
      ownerId: idOf(room, risk.owner),
      mitigation: risk.mitigation,
      status: risk.status,
      reviewOn: day(risk.reviewInDays),
    },
  );
  if (!risk.linked || !projectId) return;
  const issueId = await penTest(room, projectId);
  await room.people.alex.call('POST', `${base(room)}/risks/${made.id}/issues`, { issueId });
}

/** The risk register, each risk added once by title. */
async function risks(room: BoardRoom, projectId: string | null): Promise<number> {
  const { risks: kept } = await room.people.owner.call<{ risks: { title: string }[] }>(
    'GET',
    `${base(room)}/risks`,
  );
  let added = 0;
  for (const risk of RISKS) {
    if (kept.some((k) => k.title === risk.title)) continue;
    const ok = await boardStep(
      room,
      `the risk ${risk.title}`,
      async () => {
        await addRisk(room, risk, projectId);
        return true;
      },
      false,
    );
    if (ok) added += 1;
  }
  return added;
}

/** The skills, added together, and each person's own rating of each they have not rated. */
async function skills(room: BoardRoom): Promise<number> {
  const path = `${base(room)}/skills`;
  await room.people.owner.call('POST', `${path}/batch`, { skills: SKILLS });
  const listed = await room.people.owner.call<{
    skills: { id: string; name: string }[];
    people: { userId: string; ratings: { skillId: string }[] }[];
  }>('GET', path);
  let rated = 0;
  for (const who of CAST) {
    const mine = listed.people.find((p) => p.userId === idOf(room, who))?.ratings ?? [];
    for (const [i, skill] of SKILLS.entries()) {
      const id = listed.skills.find((s) => s.name === skill.name)?.id;
      if (!id || mine.some((r) => r.skillId === id)) continue;
      await room.people[who].call('PUT', `${path}/${id}/rating`, { level: SKILL_RATINGS[who][i] });
      rated += 1;
    }
  }
  return rated;
}

const delegatedTo = (room: BoardRoom, plan: DelegationPlan) => {
  if ('person' in plan.to) return { kind: 'person', userId: idOf(room, plan.to.person) };
  const id = seatId(room, plan.to.seat);
  if (!id) throw new Error(`no seat named ${plan.to.seat}`);
  return { kind: 'seat', seatId: id };
};

/** The register of delegated authority, each added once by what it delegates. */
async function delegations(room: BoardRoom): Promise<number> {
  const path = `${base(room)}/delegations`;
  const { delegations: kept } = await room.people.owner.call<{
    delegations: { what: string; endedOn: string | null }[];
  }>('GET', path);
  let added = 0;
  for (const plan of DELEGATIONS) {
    if (kept.some((k) => k.what === plan.what && !k.endedOn)) continue;
    await room.people.owner.call('POST', path, {
      what: plan.what,
      limit: plan.limit,
      to: delegatedTo(room, plan),
      sourceText: plan.sourceText,
      startsOn: day(-plan.startedDaysAgo),
      reviewOn: day(plan.reviewInDays),
    });
    added += 1;
  }
  return added;
}

/** The board's committees, each added once by name, with its terms of reference. */
async function committees(room: BoardRoom): Promise<number> {
  const path = `${base(room)}/committees`;
  const { committees: kept } = await room.people.owner.call<{ committees: { name: string }[] }>(
    'GET',
    path,
  );
  let added = 0;
  for (const plan of COMMITTEES) {
    if (kept.some((k) => k.name === plan.name)) continue;
    await room.people.owner.call('POST', path, {
      name: plan.name,
      purpose: plan.purpose,
      chairId: idOf(room, plan.chair),
      memberIds: plan.members.map((who) => idOf(room, who)),
      termsDocumentId: documentId(room, plan.terms),
      termsReviewOn: day(plan.reviewInDays),
    });
    added += 1;
  }
  return added;
}

/** The away day's dues period, once, with the owner and Alex paid and Mia let off. */
async function dues(room: BoardRoom): Promise<number> {
  const path = `${base(room)}/dues`;
  const { periods } = await room.people.owner.call<{ periods: { name: string }[] }>('GET', path);
  if (periods.some((p) => p.name === DUES_PERIOD.name)) return 0;
  const { period } = await room.people.owner.call<{ period: { id: string } }>('POST', path, {
    name: DUES_PERIOD.name,
    amountMinor: DUES_PERIOD.amountMinor,
    currency: DUES_PERIOD.currency,
    dueOn: day(DUES_PERIOD.dueInDays),
  });
  for (const mark of DUES_MARKS) {
    await room.people.owner.call('PUT', `${path}/${period.id}/marks/${idOf(room, mark.who)}`, {
      status: mark.status,
      note: mark.note,
    });
  }
  return 1;
}

/** Every register, each on its own: how many of each were added. */
export async function keepRegisters(room: BoardRoom, projectId: string | null) {
  return {
    interests: await boardStep(room, 'the register of interests', () => interests(room), 0),
    risks: await boardStep(room, 'the risk register', () => risks(room, projectId), 0),
    skillRatings: await boardStep(room, 'the skills matrix', () => skills(room), 0),
    delegations: await boardStep(room, 'the delegations', () => delegations(room), 0),
    committees: await boardStep(room, 'the committees', () => committees(room), 0),
    duesPeriods: await boardStep(room, 'the dues', () => dues(room), 0),
  };
}
