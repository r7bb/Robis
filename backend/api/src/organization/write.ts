import {
  type AuditActor,
  type Executor,
  holdLock,
  orgDates,
  publishEvent,
  quorumRules,
  recordAudit,
  seats,
  type Tx,
  workspaces,
} from '@robis/database';
import {
  type Locale,
  type OrganizationTemplate,
  organizationTemplate,
  type QuorumRule,
  type TemplateApplied,
  type TemplateDate,
  type TemplateSeat,
} from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { checkinsLock } from '../course/write.ts';
import { ApiError } from '../errors.ts';
import { setQuorumRule } from '../motions/write.ts';
import { createOrgDate } from '../org-dates/write.ts';
import { createSeat } from '../seats/write.ts';
import { quietSocialExtras } from '../workspaces/social-extras.ts';

/**
 * Organization mode's writes (O8): the admin's switch, and a template
 * applied, each inside the caller's transaction with its audit events.
 * Every query is held to the one workspace.
 */

type Actor = AuditActor & { id: string };

/**
 * Organization mode on or off. On is refused while course mode is on (a
 * workspace is one or the other), and turns the Social extras pack off
 * unless an owner already chose (X6). Off hides seats and all that hangs
 * on them and deletes nothing. Asked for the state it is already in, it
 * changes nothing and records nothing.
 */
async function setOrganizationMode(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  on: boolean,
) {
  // The lock course mode takes too, so the two never cross.
  await holdLock(tx, checkinsLock(workspaceId));
  const [before] = await tx
    .select({ on: workspaces.organizationMode, course: workspaces.courseMode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!before) throw ApiError.notFound('Workspace not found');
  if (before.on === on) return;
  if (on && before.course) {
    throw ApiError.conflict('This team is for a course; turn off course mode first', 'course_on');
  }
  await tx
    .update(workspaces)
    .set({ organizationMode: on, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const socialExtrasTurnedOff = on ? await quietSocialExtras(tx, workspaceId) : undefined;
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.organization_mode',
    payload: on ? { enabled: true, socialExtrasTurnedOff } : { enabled: false },
  });
}

const key = (name: string) => name.trim().toLowerCase();

/** The seats in use here, by name in any case. */
async function seatsInUse(tx: Tx, workspaceId: string) {
  const rows = await tx
    .select({ id: seats.id, name: seats.name })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)));
  return new Map(rows.map((row) => [key(row.name), row.id]));
}

/** The yearly dates in use here, by name in any case. */
async function datesInUse(tx: Tx, workspaceId: string) {
  const rows = await tx
    .select({ name: orgDates.name })
    .from(orgDates)
    .where(and(eq(orgDates.workspaceId, workspaceId), isNull(orgDates.archivedAt)));
  return new Set(rows.map((row) => key(row.name)));
}

type Maker = { actor: Actor; workspaceId: string; user: { id: string; kind: string } };

/** The template's seats not yet here, each with its binder; the new binders' ids. */
async function addSeats(maker: Maker, tx: Tx, locale: Locale, planned: readonly TemplateSeat[]) {
  const { actor, workspaceId, user } = maker;
  const have = await seatsInUse(tx, workspaceId);
  const binderIds: string[] = [];
  for (const seat of planned) {
    if (have.has(key(seat.name))) continue;
    const made = await createSeat(tx, actor, {
      workspaceId,
      user,
      locale,
      input: { name: seat.name, description: seat.description, voting: seat.voting },
    });
    binderIds.push(made.binderId);
  }
  return binderIds;
}

/** The template's dates not yet here, each on its seat as now in use; how many. */
async function addDates(maker: Maker, tx: Tx, planned: readonly TemplateDate[]) {
  const { actor, workspaceId } = maker;
  const [seatIds, have] = await Promise.all([
    seatsInUse(tx, workspaceId),
    datesInUse(tx, workspaceId),
  ]);
  let added = 0;
  for (const date of planned) {
    if (have.has(key(date.name))) continue;
    await createOrgDate(tx, actor, {
      workspaceId,
      input: {
        name: date.name,
        rule: date.rule,
        leadDays: date.leadDays,
        notes: date.notes,
        seatId: date.seatName === null ? null : (seatIds.get(key(date.seatName)) ?? null),
      },
    });
    added += 1;
  }
  return added;
}

/**
 * Start from a template, in organization mode only: its seats, each with
 * its binder, its yearly dates on those seats and its quorum, adding only
 * what is not here yet (seats and dates in use, matched by name in any
 * case; a quorum only where none was set). One
 * `workspace.organization_template` event when it added anything, beside
 * each seat's and date's own. Returns what it added, and the binders made,
 * for the caller to tell open pages of once committed.
 */
async function applyOrganizationTemplate(
  tx: Tx,
  maker: Maker,
  asked: { template: OrganizationTemplate; locale: Locale },
): Promise<TemplateApplied & { binderIds: string[] }> {
  const { actor, workspaceId } = maker;
  // One at a time, and never across the switch: two at once add each seat once.
  await holdLock(tx, checkinsLock(workspaceId));
  const [row] = await tx
    .select({ on: workspaces.organizationMode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!row?.on) throw ApiError.conflict('Turn on organization mode first', 'organization_off');
  const plan = organizationTemplate(asked.template, asked.locale);
  const binderIds = await addSeats(maker, tx, asked.locale, plan.seats);
  const datesAdded = await addDates(maker, tx, plan.dates);
  const quorumSet = plan.quorum ? await quorumIfNone(tx, maker, plan.quorum) : false;
  const applied = {
    template: asked.template,
    seatsAdded: binderIds.length,
    datesAdded,
    quorumSet,
  };
  if (applied.seatsAdded > 0 || datesAdded > 0 || quorumSet) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'workspace',
      entityId: workspaceId,
      eventType: 'workspace.organization_template',
      payload: applied,
    });
  }
  return { ...applied, binderIds };
}

/**
 * The switch as Settings, Features and a new workspace use it: on or off,
 * then the template if one was asked for (on only), inside the caller's
 * transaction, so a template that fails leaves the switch, or the new
 * workspace, as it was. What the template added, or null without one.
 */
export async function switchOrganization(
  tx: Tx,
  maker: Maker,
  asked: { on: boolean; template?: OrganizationTemplate | undefined; locale: Locale },
) {
  await setOrganizationMode(tx, maker.actor, maker.workspaceId, asked.on);
  const { template, locale } = asked;
  return template ? applyOrganizationTemplate(tx, maker, { template, locale }) : null;
}

/** Open pages told of the binders a template made, once its transaction committed. */
export async function tellBindersMade(
  db: Executor,
  where: { workspaceId: string; actorId: string },
  binderIds: readonly string[],
) {
  for (const documentId of binderIds) {
    await publishEvent(db, {
      type: 'document.created',
      workspaceId: where.workspaceId,
      documentId,
      actorId: where.actorId,
    });
  }
}

/** The template's quorum, only where nobody set one; whether it was set. */
async function quorumIfNone(tx: Tx, { actor, workspaceId }: Maker, rule: QuorumRule) {
  const [set] = await tx
    .select({ kind: quorumRules.kind })
    .from(quorumRules)
    .where(eq(quorumRules.workspaceId, workspaceId));
  if (set) return false;
  await setQuorumRule(tx, actor, { workspaceId, rule });
  return true;
}
