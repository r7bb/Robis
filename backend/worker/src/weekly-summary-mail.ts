import {
  claimWeeklySummary,
  type Executor,
  issueUnsubscribeToken,
  MAIL_WEEKLY_SUMMARY_JOB,
  markWeeklySummarySent,
  users,
  type WeeklySummaryMailPayload,
  type WeeklyWorkspace,
  weekOf,
} from '@robis/database';
import {
  linkFor,
  type Mailer,
  type MailLocale,
  mailLocaleOf,
  type WeeklySection,
  weeklySummaryMail,
} from '@robis/mailer';
import { durationText } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { Handlers } from './runner.ts';

/**
 * The Monday summary. Its wish is read again when it is sent, so turning it
 * off after the scan still stops it, and it goes only to a confirmed
 * address. Marked after sending, as the digest is: a lost reply means a
 * second copy rather than none.
 */

/** The address to mail and its language, if the person still wants the summary and confirmed it. */
async function wantedAt(
  db: Executor,
  userId: string,
): Promise<{ email: string; locale: MailLocale } | null> {
  const [user] = await db
    .select({
      email: users.email,
      verifiedAt: users.emailVerifiedAt,
      wanted: users.weeklySummary,
      deletedAt: users.deletedAt,
      locale: users.locale,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.wanted || !user.verifiedAt || user.deletedAt) return null;
  return { email: user.email, locale: mailLocaleOf(user.locale) };
}

function sectionOf(webOrigin: string, workspace: WeeklyWorkspace): WeeklySection {
  const base = `${webOrigin}/workspaces/${workspace.id}`;
  const lines = (list: WeeklyWorkspace['finished']) => ({
    count: list.count,
    issues: list.issues.map((issue) => ({ ...issue, link: `${base}/issues/${issue.id}` })),
  });
  return {
    name: workspace.name,
    link: `${base}/feed`,
    finished: lines(workspace.finished),
    due: lines(workspace.due),
    triage: workspace.triage.map((board) => ({
      project: board.project,
      waiting: board.waiting,
      link: `${base}/projects/${board.projectId}/triage`,
    })),
    logged: workspace.loggedMinutes > 0 ? durationText(workspace.loggedMinutes) : null,
  };
}

export function weeklySummaryHandlers(deps: { mailer: Mailer; webOrigin: string }): Handlers {
  const { mailer, webOrigin } = deps;
  return {
    [MAIL_WEEKLY_SUMMARY_JOB]: async (payload, { db }) => {
      const { userId, week } = payload as WeeklySummaryMailPayload;
      // Sent already: a retry after the send, or a second job for the week.
      if (!(await claimWeeklySummary(db, userId, week))) return;
      const to = await wantedAt(db, userId);
      const now = new Date();
      const sections = to ? await weekOf(db, userId, now) : [];
      // Nothing to say, or no longer wanted: no email, and none again this week.
      if (!to || sections.length === 0) return markWeeklySummarySent(db, userId, week);

      const token = await issueUnsubscribeToken(db, userId, ['weekly_summary']);
      await mailer.send(
        weeklySummaryMail(
          to.email,
          { week, today: now.toISOString().slice(0, 10) },
          sections.map((workspace) => sectionOf(webOrigin, workspace)),
          {
            unsubscribe: linkFor(webOrigin, '/unsubscribe', token),
            settings: `${webOrigin}/account#weekly-summary`,
          },
          to.locale,
        ),
      );
      await markWeeklySummarySent(db, userId, week);
    },
  };
}
