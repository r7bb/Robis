import { z } from 'zod';
import { ANSWER_REMINDER_PLACES } from '../answer-reminders.ts';
import { CHAT_PROVIDERS } from '../chat-bridge.ts';
import { CHECKIN_ANSWERS } from '../checkins.ts';
import { dashboardWidgetSchema } from '../dashboards.ts';
import { DUES_MARKS } from '../dues.ts';
import { INTEREST_KINDS } from '../interest-register.ts';
import { MAIL_STOP_REASONS } from '../mail-stops.ts';
import { ROLES } from '../rbac.ts';
import { REIMBURSEMENT_CURRENCIES, REIMBURSEMENT_STATES } from '../reimbursements.ts';
import { RISK_STATUSES } from '../risks.ts';
import { uuid } from '../schemas.ts';
import { SERVICE_HOURS_STATUSES } from '../service-hours.ts';
import { SKILL_LEVEL_WORDS } from '../skills-matrix.ts';
import { SURVEY_COPY_NOTE, SURVEY_STATES } from '../surveys.ts';
import { TIME_POLL_ANSWERS } from '../time-polls.ts';
import { contract, timestamp } from './contract.ts';
import { FAVOURITE_KINDS } from './favourites.ts';

const when = timestamp.nullable();

/**
 * The details Robis keeps on your account itself, as one file: never a password,
 * a hash, a sealed secret or a key, only what each is called and when it was
 * used. What you wrote in a workspace (issues, comments, messages) belongs
 * to the workspace and leaves in its own export.
 */
const accountCopy = z.object({
  format: z.literal('robis-account'),
  version: z.literal(1),
  exportedAt: timestamp,
  account: z.object({
    id: uuid,
    email: z.string(),
    emailConfirmedAt: when,
    /** A new address asked for and not yet confirmed. */
    pendingEmail: z.string().nullable(),
    /** The address before the last change, kept so a "not me" link can put it back. */
    previousEmail: z.string().nullable(),
    /**
     * Whether Robis stopped mailing the address because the provider said
     * mail to it bounced for good or was marked as spam, and since when.
     */
    mailStopped: z.object({ reason: z.enum(MAIL_STOP_REASONS), since: timestamp }).nullable(),
    name: z.string(),
    username: z.string(),
    createdAt: timestamp,
    localTimeZone: z.string().nullable(),
    status: z
      .object({ emoji: z.string().nullable(), text: z.string().nullable(), until: when })
      .nullable(),
    quietHours: z
      .object({ from: z.number(), until: z.number(), zone: z.string().nullable() })
      .nullable(),
    pushPausedUntil: when,
    weeklySummary: z.boolean(),
    /** The language chosen for Robis; null to follow the browser. */
    locale: z.string().nullable(),
    timeOff: z.array(z.string()),
    ageConfirmedAt: when,
    termsVersion: z.string().nullable(),
    termsAcceptedAt: when,
  }),
  workspaces: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      role: z.enum(ROLES),
      joinedAt: timestamp,
      profile: z.object({
        title: z.string().nullable(),
        workingOn: z.string().nullable(),
        bio: z.string().nullable(),
        pronouns: z.string().nullable(),
        company: z.string().nullable(),
        school: z.string().nullable(),
        location: z.string().nullable(),
        website: z.string().nullable(),
        links: z.array(z.string()),
        intro: z.string().nullable(),
      }),
    }),
  ),
  sessions: z.array(
    z.object({
      createdAt: timestamp,
      lastUsedAt: timestamp,
      expiresAt: timestamp,
      userAgent: z.string().nullable(),
    }),
  ),
  tokens: z.array(
    z.object({
      name: z.string(),
      scopes: z.array(z.string()),
      createdAt: timestamp,
      lastUsedAt: when,
      expiresAt: when,
      revokedAt: when,
      /** The workspaces it is kept to, by name; null for every one. */
      workspaces: z.array(z.string()).nullable(),
    }),
  ),
  passkeys: z.array(z.object({ name: z.string(), createdAt: timestamp, lastUsedAt: when })),
  twoFactor: z.object({ on: z.boolean(), since: when }),
  /**
   * Other providers linked for signing in (Google, GitHub, a company's own):
   * which, the provider's own id for you, and the address it gave.
   */
  signInLinks: z
    .array(
      z.object({
        provider: z.string(),
        subject: z.string(),
        email: z.string(),
        createdAt: timestamp,
        lastUsedAt: when,
      }),
    )
    .default([]),
  notificationSettings: z.array(
    z.object({ kind: z.string(), channel: z.string(), enabled: z.boolean() }),
  ),
  savedReplies: z.array(z.object({ title: z.string(), body: z.string(), createdAt: timestamp })),
  boardWatches: z.array(z.object({ workspace: z.string(), board: z.string() })),
  /** Boards you were added to (private boards are read only by theirs), and when. */
  boardSeats: z
    .array(
      z.object({
        workspace: z.string(),
        board: z.string(),
        private: z.boolean(),
        addedAt: timestamp,
      }),
    )
    .default([]),
  /** Documents you follow, to hear of their comments. */
  documentFollows: z.array(z.object({ workspace: z.string(), document: z.string() })),
  /** Decisions you follow, to hear when they are superseded or reversed. */
  decisionFollows: z.array(
    z.object({ workspace: z.string(), key: z.string(), decision: z.string() }),
  ),
  /**
   * Your agreements to a team charter: which document, the version of its
   * words you agreed to (a fingerprint of them), and when.
   */
  charterAgreements: z
    .array(
      z.object({
        workspace: z.string(),
        document: z.string(),
        version: z.string(),
        agreedAt: timestamp,
      }),
    )
    .default([]),
  /**
   * Reimbursement requests you filed (organization mode): what for, how
   * much in minor units, where each stands and how many receipts went with
   * it. The receipt images stay on the request's page.
   */
  reimbursementRequests: z
    .array(
      z.object({
        workspace: z.string(),
        purpose: z.string(),
        amountMinor: z.number().int(),
        currency: z.enum(REIMBURSEMENT_CURRENCIES),
        spentOn: z.string(),
        state: z.enum(REIMBURSEMENT_STATES),
        submittedAt: when,
        approvedAt: when,
        paidOn: z.string().nullable(),
        withdrawnAt: when,
        createdAt: timestamp,
        receipts: z.number().int(),
      }),
    )
    .default([]),
  /** Seats you were given (organization mode), with each term's first and last day. */
  seatTerms: z
    .array(
      z.object({
        workspace: z.string(),
        seat: z.string(),
        startsOn: z.string(),
        endsOn: z.string(),
      }),
    )
    .default([]),
  /**
   * Your own dues marks (organization mode): for each dues period, paid or
   * waived, when it was marked and any note left with it. No mark means not
   * marked yet. Robis moves no money; this is the group's record.
   */
  duesMarks: z
    .array(
      z.object({
        workspace: z.string(),
        period: z.string(),
        amountMinor: z.number().int(),
        currency: z.enum(REIMBURSEMENT_CURRENCIES),
        dueOn: z.string().nullable(),
        status: z.enum(DUES_MARKS),
        note: z.string().nullable(),
        markedAt: timestamp,
      }),
    )
    .default([]),
  /**
   * The service hours you logged (organization mode): the day, how many
   * hours, what you did and your note, whether it waits, was approved or
   * was declined, when, and any reason given for a decline.
   */
  serviceHours: z
    .array(
      z.object({
        workspace: z.string(),
        servedOn: z.string(),
        hours: z.number(),
        what: z.string(),
        note: z.string().nullable(),
        status: z.enum(SERVICE_HOURS_STATUSES),
        declineReason: z.string().nullable(),
        loggedAt: timestamp,
        decidedAt: timestamp.nullable(),
      }),
    )
    .default([]),
  /**
   * The shifts you signed up for on sign-up sheets (organization mode):
   * the sheet, its day, the shift, whether you had a place or waited for
   * one, when you signed up, and when your hours were credited, if they
   * were. Who else signed up is theirs, and stays out.
   */
  signups: z
    .array(
      z.object({
        workspace: z.string(),
        sheet: z.string(),
        heldOn: z.string(),
        shift: z.string(),
        status: z.enum(['taken', 'waiting']),
        signedUpAt: timestamp,
        creditedAt: timestamp.nullable(),
      }),
    )
    .default([]),
  /**
   * Your own register of interests (organization mode): what you declared,
   * since when, the name each entry watches for, and when you last
   * confirmed it complete. Other people's
   * entries are theirs, and stay out.
   */
  interests: z
    .array(
      z.object({
        workspace: z.string(),
        kind: z.enum(INTEREST_KINDS),
        description: z.string(),
        since: z.string().nullable(),
        watchFor: z.string().nullable(),
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    )
    .default([]),
  interestConfirmations: z
    .array(z.object({ workspace: z.string(), confirmedAt: timestamp }))
    .default([]),
  /**
   * Each time you were asked to read and confirm a document: when, by when,
   * whether and when you confirmed, and the start of the fingerprint of the
   * text you confirmed. The title only while you may still open it; who
   * asked, and who else was asked, stay out.
   */
  documentConfirmations: z
    .array(
      z.object({
        workspace: z.string(),
        document: z.string().nullable(),
        askedAt: timestamp,
        dueOn: z.string().nullable(),
        confirmedAt: timestamp.nullable(),
        version: z.string().nullable(),
      }),
    )
    .default([]),
  /**
   * The risks you own in the risk register, in workspaces you are in today:
   * each one's workspace, key, title and status.
   */
  risksOwned: z
    .array(
      z.object({
        workspace: z.string(),
        key: z.string(),
        title: z.string(),
        status: z.enum(RISK_STATUSES),
      }),
    )
    .default([]),
  /**
   * Each survey you were asked to answer: the workspace, the survey's title
   * (while you are in that workspace), its closing day, whether it is open,
   * and the day you answered, if you did. What you answered is not here:
   * answers are kept without a name, so nothing ties them to you, this copy
   * included. `note` says so in the copy itself.
   */
  surveysAsked: z
    .object({
      note: z.string(),
      surveys: z.array(
        z.object({
          workspace: z.string(),
          title: z.string().nullable(),
          closesOn: z.string(),
          state: z.enum(SURVEY_STATES),
          answeredOn: z.string().nullable(),
        }),
      ),
    })
    .default({ note: SURVEY_COPY_NOTE, surveys: [] }),
  /**
   * Your own ratings in skills matrices (organization mode): the workspace,
   * the skill and the level you gave yourself, and when. Other people's
   * ratings are theirs, and stay out.
   */
  skillRatings: z
    .array(
      z.object({
        workspace: z.string(),
        skill: z.string(),
        level: z.enum(SKILL_LEVEL_WORDS),
        updatedAt: timestamp,
      }),
    )
    .default([]),
  /**
   * Your own notes on meeting papers: the workspace, the meeting and when
   * it starts, the paper's title, what you wrote and when, and whether you
   * shared it with the others reading the paper. Only yours, and in nobody
   * else's copy or export. One on a paper whose document you may no longer
   * open stays here until you leave the workspace.
   */
  paperNotes: z
    .array(
      z.object({
        workspace: z.string(),
        meeting: z.string(),
        meetingStartsAt: timestamp,
        paper: z.string(),
        note: z.string(),
        updatedAt: timestamp,
        /** Whether you shared it with the others who may open the paper. */
        shared: z.boolean().default(false),
      }),
    )
    .default([]),
  /**
   * The delegations of authority made to you by name (organization mode),
   * in workspaces you are in today: the workspace, what is delegated, its
   * limit as written, whether you may pass it on, and its days. One made
   * to a seat is the seat's, in the workspace's export.
   */
  delegations: z
    .array(
      z.object({
        workspace: z.string(),
        what: z.string(),
        limit: z.string().nullable(),
        mayPassOn: z.boolean(),
        startsOn: z.string(),
        endsOn: z.string().nullable(),
        endedOn: z.string().nullable(),
      }),
    )
    .default([]),
  /**
   * The board committees you sit on (organization mode), in workspaces you
   * are in today: the workspace, the committee's name, and whether you
   * chair it or are a member.
   */
  committees: z
    .array(
      z.object({
        workspace: z.string(),
        name: z.string(),
        role: z.enum(['chair', 'member']),
      }),
    )
    .default([]),
  /**
   * Proxies at meetings (organization mode) you gave or hold, in
   * workspaces you are in today: the workspace, the meeting and when it
   * starts, the seat, who appointed and who is proxy, and the
   * instructions only where you gave them.
   */
  proxies: z
    .array(
      z.object({
        workspace: z.string(),
        meeting: z.string(),
        startsAt: timestamp,
        seat: z.string(),
        role: z.enum(['gave', 'hold']),
        appointedBy: z.string(),
        proxy: z.string(),
        instructions: z.string().nullable(),
      }),
    )
    .default([]),
  /**
   * Your drafts ("Only me" documents not yet published): yours alone, so
   * here and never in a workspace's export. Published documents belong to
   * their workspace and leave in its export.
   */
  drafts: z.array(
    z.object({
      workspace: z.string(),
      title: z.string(),
      text: z.string(),
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  ),
  /** Boards, documents and saved views you keep as favourites: where, which kind and id, and your order. */
  favourites: z.array(
    z.object({
      workspace: z.string(),
      kind: z.enum(FAVOURITE_KINDS),
      targetId: uuid,
      position: z.number().int(),
      createdAt: timestamp,
    }),
  ),
  /** Dashboards you made, yours alone or shared, with the views on each in order. */
  dashboards: z.array(
    z.object({
      workspace: z.string(),
      name: z.string(),
      shared: z.boolean(),
      widgets: z.array(dashboardWidgetSchema),
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  ),
  /** Remind me if no one answers, still waiting: where and when, never which message. */
  answerReminders: z.array(
    z.object({
      workspace: z.string(),
      place: z.enum(ANSWER_REMINDER_PLACES),
      dueAt: timestamp,
      createdAt: timestamp,
    }),
  ),
  calendarFeed: z
    .object({
      createdAt: timestamp,
      dueIssues: z.boolean(),
      plannedTime: z.boolean(),
      orgDates: z.boolean(),
    })
    .nullable(),
  /** Time you planned on issues (Plan my week): where, which issue, and when. */
  timeBlocks: z.array(
    z.object({
      workspace: z.string(),
      issue: z.string(),
      startsAt: timestamp,
      endsAt: timestamp,
      createdAt: timestamp,
    }),
  ),
  /**
   * How much you wrote in each document, day by day (UTC): the characters
   * you put in and took out, as kept for contribution records. Never the
   * words. The workspace's name and the document's title only where you are
   * still a member; otherwise null, with the ids and the counts.
   */
  documentWriting: z
    .array(
      z.object({
        workspaceId: uuid,
        documentId: uuid,
        workspace: z.string().nullable(),
        document: z.string().nullable(),
        day: z.string(),
        inserted: z.number().int(),
        removed: z.number().int(),
      }),
    )
    .default([]),
  /** Polls you started in chat rooms: where and when, never the question or its answers. */
  roomPolls: z.array(
    z.object({
      workspace: z.string(),
      room: z.string(),
      answers: z.number().int(),
      multiple: z.boolean(),
      createdAt: timestamp,
      closesAt: when,
      closedAt: when,
    }),
  ),
  /** Polls you voted in: where, how many answers you picked and when, never which. */
  roomPollVotes: z.array(
    z.object({
      workspace: z.string(),
      room: z.string(),
      picks: z.number().int(),
      votedAt: timestamp,
    }),
  ),
  /** Your Slack or Discord accounts linked to you in a workspace: which app, your id there, and since when. */
  chatLinks: z.array(
    z.object({
      workspace: z.string(),
      app: z.enum(CHAT_PROVIDERS),
      idThere: z.string(),
      linkedAt: timestamp,
    }),
  ),
  /**
   * Your answers to team check ins: what you did, what got in your way,
   * your answer about yourself, and the ratings you gave, with the
   * teammate each was about.
   */
  checkinAnswers: z
    .array(
      z.object({
        workspace: z.string(),
        opensOn: z.string(),
        did: z.string(),
        blockedBy: z.string(),
        /** Your answer about yourself; absent from a copy made before there was one. */
        selfAnswer: z.enum(CHECKIN_ANSWERS).nullable().optional(),
        submittedAt: timestamp,
        updatedAt: timestamp,
        ratingsGiven: z.array(
          z.object({
            teammate: z.string(),
            answer: z.enum(CHECKIN_ANSWERS),
            note: z.string().nullable(),
          }),
        ),
      }),
    )
    .default([]),
  /**
   * What teammates said about you in each round that is over, as the app
   * shows it: counts and notes from three ratings, never who gave which.
   */
  checkinResults: z
    .array(
      z.object({
        workspace: z.string(),
        opensOn: z.string(),
        result: z.discriminatedUnion('state', [
          z.object({ state: z.literal('none') }),
          z.object({ state: z.literal('few') }),
          z.object({
            state: z.literal('shown'),
            counts: z.object({
              yes: z.number().int(),
              partly: z.number().int(),
              no: z.number().int(),
            }),
            notes: z.array(z.object({ answer: z.enum(CHECKIN_ANSWERS), note: z.string() })),
          }),
        ]),
      }),
    )
    .default([]),
  /**
   * Proof of work pages you published: where, the address, the period, and
   * whether each is still up. Never the summary of one taken down, which is
   * deleted when it goes.
   */
  proofPages: z
    .array(
      z.object({
        workspace: z.string(),
        path: z.string(),
        from: z.string(),
        to: z.string(),
        publishedAt: timestamp,
        takenDownAt: when,
        live: z.boolean(),
      }),
    )
    .default([]),
  /**
   * Your answers to "find a time" polls: where, the time offered, what you
   * said of it and when; never the poll's title or note.
   */
  timePollAnswers: z
    .array(
      z.object({
        workspace: z.string(),
        startsAt: timestamp,
        answer: z.enum(TIME_POLL_ANSWERS),
        answeredAt: timestamp,
      }),
    )
    .default([]),
  trail: z.array(
    z.object({
      seq: z.number(),
      event: z.string(),
      at: timestamp,
      details: z.record(z.string(), z.unknown()),
    }),
  ),
  /** False when the trail was longer than a copy holds, and its oldest entries were left out. */
  trailComplete: z.boolean(),
});

export const accountExportContracts = {
  'account.export': contract({
    method: 'POST',
    path: '/me/export',
    summary:
      'A copy of your account details, settings, workspaces, sign-ins, tokens and trail, as JSON, after your password: never a password, hash or secret. Workspace content leaves in its workspace export.',
    // The password is empty when this session has just confirmed with a
    // linked provider instead; then, with two-factor on, a code is needed too.
    body: z
      .object({
        password: z.string().max(1024).default(''),
        code: z.string().trim().min(1).max(40).optional(),
      })
      .strict(),
    response: accountCopy,
  }),
} as const;
