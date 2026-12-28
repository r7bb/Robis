import {
  type AuditActor,
  automationRules,
  channels,
  cycles,
  type Database,
  documents,
  holdLock,
  issueBlocks,
  issueLabels,
  issues,
  issueTemplates,
  labels,
  meetings,
  projects,
  projectUpdates,
  recordAudit,
  recurringIssues,
  releases,
  type Tx,
  textSnapshot,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  addDays,
  canonicalZone,
  DEMO_ISSUE_LABELS,
  DEMO_MINE,
  DEMO_WORKSPACE,
  demoDueDays,
  demoMeetingStart,
  demoPastMeetingStart,
  nextRunAfter,
  wallOf,
} from '@robis/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { insertMeeting } from '../meetings/create.ts';
import { fileIssue } from '../routes/issues.ts';
import { insertProject } from '../routes/projects.ts';
import { insertWorkspace } from './create.ts';
import { addDemoDecisions, RELAUNCH_DECISIONS } from './demo-decisions.ts';
import { addDemoPastMeeting } from './demo-meeting.ts';
import { addDemoRetro } from './demo-retro.ts';
import { addDemoSpace } from './demo-space.ts';

/**
 * The demo workspace (C5): example work to look around, made in one
 * transaction as the person who asked, so every row is theirs and the
 * trail says so. Asking again returns the demo already owned rather than
 * a pile of them.
 */

type Owner = { id: string; kind: string };

/**
 * The demo this person made and still belongs to, with its first board if
 * one is left. Found by who made it rather than through its boards, so a
 * demo whose board was deleted is found too, and given a new board.
 */
async function existingDemo(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ workspace: workspaces, projectId: projects.id })
    .from(workspaces)
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, userId)),
    )
    .leftJoin(projects, eq(projects.workspaceId, workspaces.id))
    .where(and(eq(workspaces.demo, true), eq(workspaces.createdBy, userId)))
    .orderBy(asc(projects.createdAt))
    .limit(1);
  return row ?? null;
}

/** The demo's board and its example issues, with each issue's id by title. */
async function fillBoard(tx: Tx, actor: AuditActor, owner: Owner, workspaceId: string) {
  const project = await insertProject(tx, actor, {
    workspaceId,
    user: owner,
    input: { name: DEMO_WORKSPACE.project },
  });
  const ids = new Map<string, string>();
  // Last first, so the board reads them in order from the top.
  for (const issue of [...DEMO_WORKSPACE.issues].reverse()) {
    const filed = await fileIssue(tx, actor, {
      user: owner,
      workspaceId,
      projectId: project.id,
      input: {
        title: issue.title,
        priority: issue.priority,
        status: issue.status,
        description: 'description' in issue ? issue.description : undefined,
      },
    });
    ids.set(issue.title, filed.id);
  }
  return { projectId: project.id, ids };
}

const dayOf = (wall: { year: number; month: number; day: number }) =>
  `${wall.year}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`;

/** Days back from the maker's today to the middle of the cycle just ended. */
const PAST_CYCLE_MIDDLE_DAYS = 7;

/**
 * Two weeks from today on the maker's clock, with the work not yet done in
 * it; and the two weeks just ended, with the work already done, all of it
 * finished within them.
 */
async function planDemoCycle(
  tx: Tx,
  owner: Owner,
  workspaceId: string,
  board: Awaited<ReturnType<typeof fillBoard>>,
  zone: string,
  now: Date,
) {
  const today = wallOf(now, zone);
  const plan = (name: string, from: number, days: number) =>
    tx
      .insert(cycles)
      .values({
        workspaceId,
        projectId: board.projectId,
        name,
        startsOn: dayOf(addDays(today, from)),
        endsOn: dayOf(addDays(today, from + days - 1)),
        timeZone: zone,
        createdBy: owner.id,
      })
      .returning({ id: cycles.id })
      .then(([row]) => row!.id);
  const { previous } = DEMO_WORKSPACE.cycle;
  const past = await plan(previous.name, -previous.days, previous.days);
  const current = await plan(DEMO_WORKSPACE.cycle.name, 0, DEMO_WORKSPACE.cycle.days);
  const idsOf = (done: boolean) =>
    DEMO_WORKSPACE.issues
      .filter((issue) => (issue.status === 'DONE') === done)
      .flatMap((issue) => board.ids.get(issue.title) ?? []);
  const finished = idsOf(true);
  if (finished.length > 0) {
    const doneAt = new Date(now.getTime() - PAST_CYCLE_MIDDLE_DAYS * 86_400_000);
    await tx
      .update(issues)
      .set({ cycleId: past, completedAt: doneAt })
      .where(inArray(issues.id, finished));
  }
  const planned = idsOf(false);
  if (planned.length > 0) {
    await tx.update(issues).set({ cycleId: current }).where(inArray(issues.id, planned));
  }
  return { id: past, name: previous.name };
}

/** A release three weeks out on the maker's clock, carrying some of the board's work. */
async function planDemoRelease(
  tx: Tx,
  owner: Owner,
  workspaceId: string,
  board: Awaited<ReturnType<typeof fillBoard>>,
  zone: string,
  now: Date,
) {
  const aimed = addDays(wallOf(now, zone), DEMO_WORKSPACE.release.days);
  const [release] = await tx
    .insert(releases)
    .values({
      workspaceId,
      name: DEMO_WORKSPACE.release.name,
      timeZone: zone,
      targetOn: `${aimed.year}-${String(aimed.month).padStart(2, '0')}-${String(aimed.day).padStart(2, '0')}`,
      createdBy: owner.id,
    })
    .returning({ id: releases.id });
  const carried = DEMO_WORKSPACE.release.issues.flatMap((title) => board.ids.get(title) ?? []);
  if (carried.length > 0) {
    await tx.update(issues).set({ releaseId: release!.id }).where(inArray(issues.id, carried));
  }
}

/**
 * Triage on, with the owner watching this week, and suggestions waiting, as
 * if shared to the board: filed through the same path as any, so they wait
 * off the board and unplanned.
 */
async function fillDemoTriage(
  tx: Tx,
  actor: AuditActor,
  owner: Owner,
  workspaceId: string,
  projectId: string,
  /** The maker's today, on their own clock: the rota's first week is theirs. */
  today: string,
) {
  await tx
    .update(projects)
    .set({
      triageEnabled: true,
      triageRota: [owner.id],
      triageRotaFrom: today,
    })
    .where(eq(projects.id, projectId));
  for (const waiting of DEMO_WORKSPACE.triage.waiting) {
    await fileIssue(tx, actor, {
      user: owner,
      workspaceId,
      projectId,
      input: { ...waiting, status: 'TODO', priority: 'NONE' },
      toTriage: true,
    });
  }
}

/** The demo labels, each on the issues that name it. */
async function labelDemoIssues(
  tx: Tx,
  workspaceId: string,
  board: Awaited<ReturnType<typeof fillBoard>>,
) {
  const made = await tx
    .insert(labels)
    .values(DEMO_WORKSPACE.labels.map((label) => ({ workspaceId, ...label })))
    .returning({ id: labels.id, name: labels.name });
  const idOf = new Map(made.map((label) => [label.name, label.id]));
  const carried = DEMO_ISSUE_LABELS.flatMap(({ title, label }) => {
    const issueId = board.ids.get(title);
    const labelId = idOf.get(label);
    return issueId && labelId ? [{ issueId, labelId, workspaceId }] : [];
  });
  if (carried.length > 0) await tx.insert(issueLabels).values(carried);
}

/**
 * The board as a team would have it after a while: its own word on how it
 * is going, one issue waiting on another, and a weekly check filed for it.
 */
async function fillBoardExtras(
  tx: Tx,
  actor: AuditActor,
  owner: Owner,
  workspaceId: string,
  board: Awaited<ReturnType<typeof fillBoard>>,
  zone: string,
  now: Date,
) {
  const { update, blocks, repeat } = DEMO_WORKSPACE;
  await tx.insert(projectUpdates).values({
    workspaceId,
    projectId: board.projectId,
    authorId: owner.id,
    health: update.health,
    body: update.body,
  });
  for (const link of blocks) {
    const blockedId = board.ids.get(link.blocked);
    const blockerId = board.ids.get(link.blocker);
    if (!blockedId || !blockerId) continue;
    await tx.insert(issueBlocks).values({ blockedId, blockerId, workspaceId, createdBy: owner.id });
  }
  const schedule = {
    cadence: repeat.cadence,
    weekday: repeat.weekday,
    monthDay: null,
    hour: repeat.hour,
    timeZone: zone,
  };
  await tx.insert(recurringIssues).values({
    workspaceId,
    projectId: board.projectId,
    title: repeat.title,
    priority: repeat.priority,
    ...schedule,
    nextRunAt: nextRunAfter(schedule, now),
    createdBy: owner.id,
  });
  for (const [title, dueOn] of demoDueDays(now, zone)) {
    const id = board.ids.get(title);
    if (id) await tx.update(issues).set({ dueOn }).where(eq(issues.id, id));
  }
  await labelDemoIssues(tx, workspaceId, board);
  const mine = DEMO_MINE.flatMap((title) => board.ids.get(title) ?? []);
  if (mine.length > 0) {
    await tx.update(issues).set({ assigneeId: owner.id }).where(inArray(issues.id, mine));
  }
  const pastCycle = await planDemoCycle(tx, owner, workspaceId, board, zone, now);
  await planDemoRelease(tx, owner, workspaceId, board, zone, now);
  await fillDemoTriage(tx, actor, owner, workspaceId, board.projectId, dayOf(wallOf(now, zone)));
  await tx
    .insert(issueTemplates)
    .values({ workspaceId, ...DEMO_WORKSPACE.template, createdBy: owner.id });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'project',
    entityId: board.projectId,
    eventType: 'project.demo_filled',
    payload: {
      update: true,
      blocks: blocks.length,
      repeats: 1,
      cycles: 1,
      releases: 1,
      templates: 1,
      triage: DEMO_WORKSPACE.triage.waiting.length,
    },
  });
  return { pastCycle };
}

/** The demo's one automation rule, before any issue exists for it to meet. */
async function addDemoRule(tx: Tx, actor: AuditActor, owner: Owner, workspaceId: string) {
  const { rule } = DEMO_WORKSPACE;
  const [row] = await tx
    .insert(automationRules)
    .values({
      workspaceId,
      name: rule.name,
      trigger: rule.trigger,
      conditions: [...rule.conditions],
      action: rule.action,
      createdBy: owner.id,
    })
    .returning({ id: automationRules.id });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'automation',
    entityId: row!.id,
    eventType: 'automation.created',
    payload: { name: rule.name, trigger: rule.trigger, action: rule.action.kind },
  });
}

async function fillDemo(
  tx: Tx,
  actor: AuditActor,
  owner: Owner,
  workspaceId: string,
  zone: string,
  now: Date,
) {
  await addDemoRule(tx, actor, owner, workspaceId);
  const board = await fillBoard(tx, actor, owner, workspaceId);
  const { pastCycle } = await fillBoardExtras(tx, actor, owner, workspaceId, board, zone, now);

  const { title, body } = DEMO_WORKSPACE.document;
  const [document] = await tx
    .insert(documents)
    .values({
      workspaceId,
      title,
      snapshot: textSnapshot(body),
      searchText: body,
      createdBy: owner.id,
    })
    .returning({ id: documents.id });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'document',
    entityId: document!.id,
    eventType: 'document.created',
    payload: { title, projectId: null },
  });

  await addDemoSpace(tx, actor, owner, workspaceId);

  const [channel] = await tx
    .insert(channels)
    .values({ workspaceId, ...DEMO_WORKSPACE.channel, createdById: owner.id })
    .returning({ id: channels.id, name: channels.name });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'channel',
    entityId: channel!.id,
    eventType: 'channel.created',
    payload: { name: channel!.name },
  });

  const { meeting } = DEMO_WORKSPACE;
  const made = await insertMeeting(
    tx,
    { ...actor, id: owner.id },
    workspaceId,
    {
      title: meeting.title,
      agenda: meeting.agenda,
      startsAt: demoMeetingStart(now, zone),
      durationMinutes: meeting.durationMinutes,
      joinUrl: null,
      timeZone: zone,
      repeatCount: null,
    },
    [],
  );
  await tx
    .update(meetings)
    .set({ notes: meeting.notes, notesUpdatedAt: now, notesUpdatedBy: owner.id })
    .where(eq(meetings.id, made.id));

  await addDemoDecisions(
    tx,
    {
      workspaceId,
      projectId: board.projectId,
      channelId: channel!.id,
      decider: { id: owner.id, role: 'OWNER' },
      messageAuthorId: owner.id,
      today: dayOf(wallOf(now, zone)),
      requestId: actor.requestId ?? null,
    },
    RELAUNCH_DECISIONS,
  );
  await addPastMeetingAndRetro(tx, actor, owner, { workspaceId, board, pastCycle, zone, now });

  return board.projectId;
}

/**
 * Last week's kick-off, held, with a decision and an issue from its notes;
 * and a retrospective on the cycle just ended. After the decisions, so
 * theirs are the first numbers.
 */
async function addPastMeetingAndRetro(
  tx: Tx,
  actor: AuditActor,
  owner: Owner,
  at: {
    workspaceId: string;
    board: Awaited<ReturnType<typeof fillBoard>>;
    pastCycle: { id: string; name: string };
    zone: string;
    now: Date;
  },
) {
  const { workspaceId, board, zone, now } = at;
  const person = { id: owner.id, role: 'OWNER' as const };
  await addDemoPastMeeting(
    tx,
    {
      workspaceId,
      projectId: board.projectId,
      organizer: person,
      attendeeIds: [],
      startsAt: demoPastMeetingStart(now, zone),
      timeZone: zone,
      now,
      requestId: actor.requestId ?? null,
    },
    DEMO_WORKSPACE.pastMeeting,
  );
  await addDemoRetro(
    tx,
    {
      workspaceId,
      projectId: board.projectId,
      cycle: at.pastCycle,
      starter: person,
      people: new Map([['you', owner.id]]),
      requestId: actor.requestId ?? null,
    },
    DEMO_WORKSPACE.retro.cards,
  );
}

export async function createDemoWorkspace(
  db: Database,
  actor: AuditActor,
  owner: Owner,
  { timeZone, now = new Date() }: { timeZone?: string; now?: Date },
) {
  const zone = (timeZone && canonicalZone(timeZone)) || 'UTC';
  return db.transaction(async (tx) => {
    // One at a time per person, so a double click or a second tab waits
    // for the first and then finds its demo rather than making another.
    await holdLock(tx, `demo-workspace:${owner.id}`);
    const existing = await existingDemo(tx, owner.id);
    if (existing) {
      const projectId =
        existing.projectId ?? (await fillBoard(tx, actor, owner, existing.workspace.id)).projectId;
      return { workspace: existing.workspace, projectId };
    }
    const workspace = await insertWorkspace(tx, actor, owner.id, {
      name: DEMO_WORKSPACE.name,
      demo: true,
    });
    const projectId = await fillDemo(tx, actor, owner, workspace.id, zone, now);
    return { workspace, projectId };
  });
}
