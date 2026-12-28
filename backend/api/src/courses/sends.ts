import { createHmac } from 'node:crypto';
import {
  type AuditKeyring,
  auditKeyring,
  courseInviteSends,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  type Tx,
  users,
} from '@robis/database';
import {
  COURSE_INVITE_MAILS_PER_ADDRESS_WEEK,
  COURSE_INVITES_PER_DAY,
  COURSE_INVITES_PER_DAY_NEW,
  COURSE_MADE_TEAMS_MAX,
  COURSE_NEW_ACCOUNT_DAYS,
  COURSE_TEAMS_MIN_ACCOUNT_HOURS,
} from '@robis/shared';
import { and, count, eq, gt, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * The limits on "Form teams", which emails many people who never asked
 * for it: so it cannot be used to send mail in bulk. Per account, a daily
 * budget of course invitations (smaller while the account is new), no
 * team making in its first three days, one run a day per course and a cap
 * on the teams made; per address, two course invitation mails a week from
 * everyone together; and across Robis, a daily budget of course invitation
 * mail, the rest going on later days. Each invitation is a row in
 * `course_invite_sends`, its address only as a fingerprint.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** Tags the derived key, so these fingerprints match no other keyed hash. */
const RECIPIENT_PURPOSE = 'robis-course-invite-recipient-v1';
const GMAIL = new Set(['gmail.com', 'googlemail.com']);

/**
 * An address as the mailbox it reaches, so one person counts once under
 * the weekly limit: trimmed and lowercased, without a +tag, and for Gmail
 * without dots, its two domains one.
 */
export function courseRecipient(address: string): string {
  const lower = address.trim().toLowerCase();
  const at = lower.lastIndexOf('@');
  if (at <= 0) return lower;
  const domain = lower.slice(at + 1);
  const local = lower.slice(0, at).split('+')[0]!;
  if (GMAIL.has(domain)) return `${local.replaceAll('.', '')}@gmail.com`;
  return `${local}@${domain}`;
}

const purposeKeys = new WeakMap<Buffer, Buffer>();

/** The key for these fingerprints, made from one of the audit keys for this purpose alone. */
function purposeKeyOf(secret: Buffer): Buffer {
  let key = purposeKeys.get(secret);
  if (!key) {
    key = createHmac('sha256', secret).update(RECIPIENT_PURPOSE, 'utf8').digest();
    purposeKeys.set(secret, key);
  }
  return key;
}

/**
 * The fingerprint an address is kept as here, never the address itself:
 * an HMAC-SHA256 of its mailbox under a key from the audit keys, which are
 * held outside the database. Written under the current key and looked up
 * under every key held, so rotating keys forgets nothing within the week.
 */
export function courseRecipientKeys(
  address: string,
  keyring: AuditKeyring = auditKeyring(),
): { current: string; all: string[] } {
  const mailbox = courseRecipient(address);
  const hash = (secret: Buffer) =>
    createHmac('sha256', purposeKeyOf(secret)).update(mailbox, 'utf8').digest('hex');
  const currentSecret = keyring.keys.get(keyring.currentId);
  if (!currentSecret) throw new Error(`audit key "${keyring.currentId}" is not configured`);
  const current = hash(currentSecret);
  const others = [...keyring.keys]
    .filter(([id]) => id !== keyring.currentId)
    .map(([, secret]) => hash(secret));
  return { current, all: [current, ...others] };
}

/** A moment as people read it in a refusal: day and minute, in UTC. */
const when = (at: Date) => `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

const tooMany = (message: string, code: string) => new ApiError(429, code, message);

/**
 * Whether this account may make teams with this many invitations now: old
 * enough, the course not run today, under the cap on teams made and
 * within its daily budget. Held under the account's own lock, in the
 * transaction that sends them, so two runs at once cannot both fit.
 */
export async function assertMayMakeTeams(
  tx: Tx,
  asked: { userId: string; courseId: string; people: number; teams: number; now: Date },
) {
  const { userId, courseId, people, teams, now } = asked;
  await holdLock(tx, `course-invites-of:${userId}`);
  const [account] = await tx
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!account) throw ApiError.notFound('Account not found');
  const oldEnough = new Date(
    account.createdAt.getTime() + COURSE_TEAMS_MIN_ACCOUNT_HOURS * HOUR_MS,
  );
  if (oldEnough > now) {
    throw new ApiError(
      403,
      'account_too_new',
      `An account makes teams once it is ${COURSE_TEAMS_MIN_ACCOUNT_HOURS / 24} days old; yours can from ${when(oldEnough)}`,
    );
  }
  const [course] = await tx
    .select({ madeAt: courses.teamsMadeAt })
    .from(courses)
    .where(eq(courses.id, courseId));
  if (course?.madeAt && now.getTime() - course.madeAt.getTime() < DAY_MS) {
    const next = new Date(course.madeAt.getTime() + DAY_MS);
    throw tooMany(
      `Teams are made once a day for a course; this one can again from ${when(next)}`,
      'teams_today',
    );
  }
  await assertTeamRoom(tx, userId, teams);
  await assertInviteBudget(tx, { userId, createdAt: account.createdAt, people, now });
}

/** Teams made through courses that are still there, by this account, under the cap. */
async function assertTeamRoom(tx: Tx, userId: string, teams: number) {
  const [made] = await tx
    .select({ n: count() })
    .from(courseTeams)
    .where(and(eq(courseTeams.requestedBy, userId), eq(courseTeams.made, true)));
  if ((made?.n ?? 0) + teams > COURSE_MADE_TEAMS_MAX) {
    throw ApiError.conflict(
      `You have made ${COURSE_MADE_TEAMS_MAX} teams through courses at most; delete some first`,
      'too_many_made_teams',
    );
  }
}

/** The account's course invitations in the last day, within its budget. */
async function assertInviteBudget(
  tx: Tx,
  asked: { userId: string; createdAt: Date; people: number; now: Date },
) {
  const { userId, createdAt, people, now } = asked;
  const isNew = now.getTime() - createdAt.getTime() < COURSE_NEW_ACCOUNT_DAYS * DAY_MS;
  const budget = isNew ? COURSE_INVITES_PER_DAY_NEW : COURSE_INVITES_PER_DAY;
  const [used] = await tx
    .select({ n: count() })
    .from(courseInviteSends)
    .where(
      and(
        eq(courseInviteSends.senderId, userId),
        gt(courseInviteSends.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  const left = Math.max(0, budget - (used?.n ?? 0));
  if (people > left) {
    throw tooMany(
      `You can send ${left} more course invitations today (${budget} a day); this roster needs ${people}`,
      'invite_budget',
    );
  }
}

const dayOf = (at: Date) => at.toISOString().slice(0, 10);
const nextDay = (day: string) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS));

/**
 * When each address's invitation mail goes, recorded: today while the
 * day's budget across Robis lasts, then the first later day with room;
 * never, for an address that had its course invitation mails this week
 * (the invitation still waits for them in Robis). Under one lock for all
 * of Robis, so two runs share the budget.
 */
export async function planMail(
  tx: Tx,
  asked: { courseId: string; senderId: string; emails: readonly string[]; perDay: number },
  now: Date,
): Promise<Map<string, Date | null>> {
  const { courseId, senderId, emails, perDay } = asked;
  await holdLock(tx, 'course-invite-mail');
  const today = dayOf(now);
  const keys = emails.map((email) => courseRecipientKeys(email));
  const [booked, recent] = await Promise.all([
    tx
      .select({ day: courseInviteSends.mailOn, n: count() })
      .from(courseInviteSends)
      .where(gte(courseInviteSends.mailOn, today))
      .groupBy(courseInviteSends.mailOn),
    tx
      .select({ recipient: courseInviteSends.recipient, n: count() })
      .from(courseInviteSends)
      .where(
        and(
          inArray(
            courseInviteSends.recipient,
            keys.flatMap((key) => key.all),
          ),
          isNotNull(courseInviteSends.mailOn),
          gt(courseInviteSends.createdAt, new Date(now.getTime() - WEEK_MS)),
        ),
      )
      .groupBy(courseInviteSends.recipient),
  ]);
  const perDayBooked = new Map(booked.map((row) => [row.day ?? '', row.n]));
  const byHash = new Map(recent.map((row) => [row.recipient, row.n]));
  // Counted per mailbox, under every key held; this run's own sends added as they go.
  const mailed = new Map(
    keys.map((key) => [
      key.current,
      key.all.reduce((sum, hash) => sum + (byHash.get(hash) ?? 0), 0),
    ]),
  );
  const plan = new Map<string, Date | null>();
  const rows: (typeof courseInviteSends.$inferInsert)[] = [];
  let day = today;
  for (const [at, email] of emails.entries()) {
    const recipient = keys[at]!.current;
    const already = mailed.get(recipient) ?? 0;
    if (already >= COURSE_INVITE_MAILS_PER_ADDRESS_WEEK) {
      plan.set(email, null);
      rows.push({ courseId, senderId, recipient, mailOn: null });
      continue;
    }
    while ((perDayBooked.get(day) ?? 0) >= perDay) day = nextDay(day);
    perDayBooked.set(day, (perDayBooked.get(day) ?? 0) + 1);
    mailed.set(recipient, already + 1);
    plan.set(email, day === today ? now : new Date(`${day}T00:00:00Z`));
    rows.push({ courseId, senderId, recipient, mailOn: day });
  }
  if (rows.length > 0) await tx.insert(courseInviteSends).values(rows);
  return plan;
}

/** A course's team invitation mails in the last week: sent, waiting for a later day, and held. */
export async function mailCounts(db: Executor, courseId: string, now = new Date()) {
  const today = dayOf(now);
  const [row] = await db
    .select({
      sent: sql<number>`count(*) filter (where ${courseInviteSends.mailOn} <= ${today})::int`,
      waiting: sql<number>`count(*) filter (where ${courseInviteSends.mailOn} > ${today})::int`,
      held: sql<number>`count(*) filter (where ${courseInviteSends.mailOn} is null)::int`,
    })
    .from(courseInviteSends)
    .where(eq(courseInviteSends.courseId, courseId));
  return { sent: row?.sent ?? 0, waiting: row?.waiting ?? 0, held: row?.held ?? 0 };
}
