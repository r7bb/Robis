import type { Mail } from './mailer.ts';
import { dateTag, type MailLocale, type WordKey, type Words, wordsFor } from './words.ts';

/**
 * The messages Robis sends.
 *
 * Bodies live here rather than inline in the route handlers so there is one
 * place that assembles a link, and so the wording can be asserted. Plain text
 * only: an HTML mail needs a text alternative anyway, and the text version is
 * the one that always renders.
 */

/**
 * A link the recipient can click, from the configured web origin.
 *
 * Never from a request's `Host` header: trusting it would let an attacker who
 * can reach the API request a reset for someone else and have the link point
 * at a host they control.
 */
export function linkFor(webOrigin: string, path: string, token: string): string {
  return `${webOrigin}${path}?token=${encodeURIComponent(token)}`;
}

/** "30 minutes" or "24 hours", whichever reads naturally for the duration. */
function humanDuration(minutes: number, w: Words): string {
  if (minutes < 60) return w.plural('duration.minutes', minutes);

  const hours = minutes / 60;
  if (!Number.isInteger(hours)) return w.plural('duration.minutes', minutes);
  // Two days or more, in whole days, reads as days: "7 days", not "168 hours".
  if (hours >= 48 && hours % 24 === 0) return w.plural('duration.days', hours / 24);

  return w.plural('duration.hours', hours);
}

const BROWSERS: readonly [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: readonly [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

/** "Chrome on macOS", from what the browser said of itself, as far as it can be read. */
export function describeBrowser(userAgent: string | null, locale: MailLocale = 'en'): string {
  const { t } = wordsFor(locale);
  if (!userAgent) return t('browser.unknown');
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return t('browser.on', { browser, system });
  return browser ?? (system ? t('browser.someOn', { system }) : t('browser.unknown'));
}

/** "19 November 2026 at 04:50 UTC": one zone for everyone, said plainly. */
function whenInUtc(at: Date, locale: MailLocale): string {
  const day = at.toLocaleDateString(dateTag(locale), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = at.toLocaleTimeString(dateTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return wordsFor(locale).t('when.utc', { day, time });
}

/**
 * A sign-in from a browser the account had not used (C4), with a link that
 * signs out everywhere if it was not them. The link leads to a page that
 * asks first, so a mail scanner opening it changes nothing.
 */
export function newDeviceMail(
  to: string,
  sign: { browser: string | null; at: Date },
  notMeLink: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('newDevice.subject'),
    text: [
      w.t('newDevice.intro'),
      '',
      `  ${describeBrowser(sign.browser, locale)}, ${whenInUtc(sign.at, locale)}`,
      '',
      w.t('mail.wasYou'),
      '',
      w.t('newDevice.notYou'),
      notMeLink,
      '',
      w.t('newDevice.after', { duration: humanDuration(expiresInMinutes, w) }),
    ].join('\n'),
  };
}

/** What changed, as each account-change mail says it, by the trail's word for it. */
type AccountChangeWords = {
  subject: WordKey;
  said: WordKey;
  /** The same with the name it was given, when it has one. */
  named?: WordKey;
  /** What else to do after resetting the password. */
  after?: WordKey;
};

const ACCOUNT_CHANGES: Readonly<Record<string, AccountChangeWords>> = {
  'auth.password_changed': {
    subject: 'change.passwordChanged.subject',
    said: 'change.passwordChanged.said',
  },
  'auth.password_reset': {
    subject: 'change.passwordReset.subject',
    said: 'change.passwordReset.said',
  },
  'auth.two_factor_enabled': {
    subject: 'change.twoFactorOn.subject',
    said: 'change.twoFactorOn.said',
  },
  'auth.two_factor_disabled': {
    subject: 'change.twoFactorOff.subject',
    said: 'change.twoFactorOff.said',
    after: 'change.twoFactorOff.after',
  },
  'auth.recovery_codes_replaced': {
    subject: 'change.recoveryCodes.subject',
    said: 'change.recoveryCodes.said',
  },
  'auth.passkey_added': {
    subject: 'change.passkeyAdded.subject',
    said: 'change.passkeyAdded.said',
    named: 'change.passkeyAdded.named',
  },
  'auth.token_created': {
    subject: 'change.tokenCreated.subject',
    said: 'change.tokenCreated.said',
    named: 'change.tokenCreated.named',
  },
  'auth.sign_in_linked': {
    subject: 'change.signInLinked.subject',
    said: 'change.signInLinked.said',
    named: 'change.signInLinked.named',
  },
  'auth.sign_in_unlinked': {
    subject: 'change.signInUnlinked.subject',
    said: 'change.signInUnlinked.said',
    named: 'change.signInUnlinked.named',
  },
};

/** Whether there is a mail for this change. */
export function isMailedAccountChange(change: string): boolean {
  return Object.hasOwn(ACCOUNT_CHANGES, change);
}

/**
 * How an account signs in just changed. If it was not its owner, the link
 * signs out everywhere, revokes every API token, removes every passkey and
 * unlinks every other sign-in;
 * like the new-browser mail's, it leads to a page that asks first.
 */
export function accountChangeMail(
  to: string,
  change: { change: string; at: Date; name: string | null },
  notMeLink: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const words = Object.hasOwn(ACCOUNT_CHANGES, change.change)
    ? ACCOUNT_CHANGES[change.change]
    : undefined;
  if (!words) throw new Error(`No account-change mail for ${change.change}`);
  const w = wordsFor(locale);
  const said =
    words.named && change.name ? w.t(words.named, { name: oneLine(change.name) }) : w.t(words.said);
  return {
    to,
    subject: w.t(words.subject),
    text: [
      w.t('change.when', { said, when: whenInUtc(change.at, locale) }),
      '',
      w.t('mail.wasYou'),
      '',
      w.t('change.notYou'),
      notMeLink,
      '',
      w.t('mail.onceThenReset', {
        duration: humanDuration(expiresInMinutes, w),
        after: words.after ? w.t(words.after) : '',
      }),
    ].join('\n'),
  };
}

/**
 * An address shown only in part, "n***@example.com": the warning to an old
 * address says where the account is moving without handing a full address
 * to whoever else may read the old mailbox (a former employer's, say).
 */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@');
  if (at < 1) return '***';
  return `${address[0]}***${address.slice(at)}`;
}

/**
 * The link that moves an account to this address. It may reach someone who
 * never asked (anyone can type any address), so it says plainly that
 * nothing changes unless the link is opened, and names no account.
 */
export function emailChangeLinkMail(
  to: string,
  link: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('emailLink.subject'),
    text: [
      w.t('emailLink.intro'),
      '',
      w.t('emailLink.open'),
      link,
      '',
      w.t('mail.expiresIn', { duration: humanDuration(expiresInMinutes, w) }),
      '',
      w.t('emailLink.notYou'),
    ].join('\n'),
  };
}

/**
 * Asked for an address that already has an account: the same request
 * answered the same way, so the asker learns nothing, and this note in place
 * of a link, so its owner does.
 */
export function emailChangeTakenMail(
  to: string,
  signInLink: string,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('emailTaken.subject'),
    text: [
      w.t('emailTaken.intro'),
      '',
      w.t('emailTaken.signIn'),
      signInLink,
      '',
      w.t('emailTaken.notYou'),
    ].join('\n'),
  };
}

/**
 * Warn the address an account is moving away from. It stays the sign-in
 * address until the link sent to the new one is opened; this link stops the
 * move, or puts this address back if it has gone through, and undoes every
 * other way in as the other warnings' links do.
 */
export function emailChangeWarningMail(
  to: string,
  change: { newAddress: string; at: Date },
  notMeLink: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('emailWarning.subject'),
    text: [
      w.t('emailWarning.intro', {
        when: whenInUtc(change.at, locale),
        address: maskAddress(change.newAddress),
      }),
      '',
      w.t('mail.wasYou'),
      '',
      w.t('emailWarning.notYou'),
      notMeLink,
      '',
      w.t('mail.onceThenReset', { duration: humanDuration(expiresInMinutes, w), after: '' }),
    ].join('\n'),
  };
}

/** A day as the mail says it, in UTC: "Tuesday 29 December 2026". */
function dayInUtc(at: Date, locale: MailLocale): string {
  return new Intl.DateTimeFormat(dateTag(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(at);
}

/**
 * A personal access token stops soon. Its name is the owner's own words,
 * kept to one line; the token itself is never in the mail.
 */
export function tokenExpiryMail(
  to: string,
  token: { name: string; expiresAt: Date },
  accountLink: string,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('tokenExpiry.subject'),
    text: [
      w.t('tokenExpiry.intro', {
        name: oneLine(token.name),
        day: dayInUtc(token.expiresAt, locale),
      }),
      '',
      w.t('tokenExpiry.replace'),
      accountLink,
      '',
      w.t('tokenExpiry.nothing'),
    ].join('\n'),
  };
}

/**
 * A reset link.
 *
 * This message goes to an address that may not have asked for it -- anyone can
 * type someone else's address into the form -- so it has to say plainly that
 * nothing has changed and that ignoring it is safe. It must never state
 * whether the address has an account either, though the mail only arrives if
 * it does.
 */
export function passwordResetMail(
  to: string,
  link: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('reset.subject'),
    text: [
      w.t('reset.intro'),
      '',
      w.t('reset.open'),
      link,
      '',
      w.t('mail.expiresIn', { duration: humanDuration(expiresInMinutes, w) }),
      '',
      w.t('reset.notYou'),
    ].join('\n'),
  };
}

/** A confirmation link for an address that has just been registered. */
export function verifyEmailMail(
  to: string,
  link: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('verify.subject'),
    text: [
      w.t('verify.intro'),
      '',
      link,
      '',
      w.t('mail.expiresIn', { duration: humanDuration(expiresInMinutes, w) }),
      '',
      w.t('verify.why'),
    ].join('\n'),
  };
}

/**
 * An invitation to a workspace, sent to an address.
 *
 * The same words whether or not the address has an account, and it never
 * says which: the link goes to the sign-in page, which offers both. The
 * workspace name is written by whoever made it, so it is quoted as a name
 * and the only link is to this site.
 */
export function workspaceInvitationMail(
  to: string,
  details: { workspaceName: string; invitedBy: string | null; link: string },
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  const who = details.invitedBy ? `@${details.invitedBy}` : w.t('invitation.someone');
  return {
    to,
    subject: w.t('invitation.subject'),
    text: [
      w.t('invitation.intro', { who, workspace: oneLine(details.workspaceName) }),
      '',
      w.t('invitation.open'),
      details.link,
      '',
      w.t('invitation.ignore'),
    ].join('\n'),
  };
}

/**
 * The link that finishes signing up. Opening it is what proves the
 * address, so the account it makes starts with the address confirmed.
 */
export function signupMail(
  to: string,
  link: string,
  expiresInMinutes: number,
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('signup.subject'),
    text: [
      w.t('signup.intro'),
      '',
      w.t('signup.open'),
      link,
      '',
      w.t('mail.expiresIn', { duration: humanDuration(expiresInMinutes, w) }),
      '',
      w.t('signup.notYou'),
    ].join('\n'),
  };
}

/**
 * For an address that already has an account, in place of a sign-up
 * link: the form said "check your inbox" either way, so only the owner of
 * the inbox learns which it was.
 */
export function signupExistingMail(
  to: string,
  links: { signIn: string; reset: string },
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('signupExisting.subject'),
    text: [
      w.t('signupExisting.intro'),
      '',
      w.t('signupExisting.signIn'),
      links.signIn,
      '',
      w.t('signupExisting.reset'),
      links.reset,
      '',
      w.t('signupExisting.notYou'),
    ].join('\n'),
  };
}

/**
 * A notification as one line of plain text (C3): who did what to which
 * thing. Every field is text someone typed in Robis, passed through as text.
 */
export type NotificationLine = {
  kind: string;
  actor: string | null;
  issueKey?: string | null;
  issueTitle?: string | null;
  excerpt?: string;
  title?: string;
  body?: string;
  change?: string;
  /** A sign-up shift's times ("HH:MM") and its sheet's place, for the reminder the day before. */
  shiftFrom?: string;
  shiftTo?: string;
  place?: string;
  /** How many of a meeting's papers, just sent, its reader may open. */
  papers?: string;
  link: string;
};

/** What was done to a meeting, by the word the notification keeps for it. */
const MEETING_DID: Readonly<Record<string, WordKey>> = {
  moved: 'line.meeting.moved',
  changed: 'line.meeting.changed',
  canceled: 'line.meeting.canceled',
  poll: 'line.meeting.poll',
  scheduled: 'line.meeting.scheduled',
  resolution_open: 'line.meeting.resolutionOpen',
  resolution_closing: 'line.resolution.closing',
  resolution_passed: 'line.resolution.passed',
  resolution_failed: 'line.resolution.failed',
  resolution_lapsed: 'line.resolution.lapsed',
};

/** Control characters, zero-width ones and the marks that reverse text: never shown as meant. */
function isInvisible(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * Text someone typed, made one plain line for an email (C3): every run of
 * whitespace one space, invisible and direction-changing characters gone.
 * A comment cannot then start a line of its own and pose as the email's
 * own text (a forged unsubscribe link, say), nor hide what it says.
 */
export function oneLine(text: string | null | undefined): string {
  const spaced = (text ?? '').replace(/\s+/g, ' ');
  const visible = [...spaced].filter((char) => !isInvisible(char.codePointAt(0) ?? 0)).join('');
  return visible.replace(/ {2,}/g, ' ').trim();
}

/** Every typed field of a line, made one plain line. */
function cleaned(item: Omit<NotificationLine, 'kind' | 'link'>, w: Words) {
  return {
    actor: oneLine(item.actor) || w.t('line.someone'),
    issueKey: oneLine(item.issueKey) || null,
    issueTitle: oneLine(item.issueTitle),
    excerpt: oneLine(item.excerpt),
    title: oneLine(item.title),
    body: oneLine(item.body),
    change: oneLine(item.change),
    shiftFrom: oneLine(item.shiftFrom),
    shiftTo: oneLine(item.shiftTo),
    place: oneLine(item.place),
    papers: oneLine(item.papers),
  };
}

/** A line's typed fields, cleaned, with the issue as named and the words to say it in. */
type LineParts = { c: ReturnType<typeof cleaned>; w: Words; issue: string };

/** What someone said, after a colon, when they said anything. */
const said = (text: string) => (text ? `: ${text}` : '');

/** A line's words, filled with who did it, the issue and the rest. */
const say = ({ c, w, issue }: LineParts, key: WordKey, values: Record<string, string> = {}) =>
  w.t(key, { actor: c.actor, issue, ...values });

/** The place a line names, or the words for one when it has no name. */
const titled = ({ c, w }: LineParts, fallback: WordKey) => c.title || w.t(fallback);

/** A meeting's notice about one paper, by its change: the body names the item or the paper. */
const PAPER_LINES: Readonly<Record<string, WordKey>> = {
  paper_due: 'line.meeting.paperDue',
  paper_added: 'line.meeting.paperAdded',
  paper_changed: 'line.meeting.paperChanged',
};

/** What was done to a meeting, said as the line says it; anything else is a change. */
function meetingLine(p: LineParts): string {
  // A presenter's paper due tomorrow, one added for the organiser to know,
  // or one changed since the papers were sent: the meeting, then the item
  // or the paper (the body), none for a closed item.
  const paperKey = PAPER_LINES[p.c.change];
  if (paperKey) {
    return say(p, paperKey, { title: titled(p, 'line.aMeeting'), said: said(p.c.body) });
  }
  if (p.c.change === 'papers_sent') {
    const title = titled(p, 'line.aMeeting');
    return p.c.papers
      ? say(p, 'line.meeting.papersSent', { title, count: p.c.papers })
      : say(p, 'line.meeting.papersSentNoCount', { title });
  }
  const did = Object.hasOwn(MEETING_DID, p.c.change) ? MEETING_DID[p.c.change] : undefined;
  return say(p, did ?? 'line.meeting.changed', { title: titled(p, 'line.aMeeting') });
}

/** Where a question marked as asked before was first asked, when known. */
function duplicateLine(p: LineParts): string {
  const first = p.c.body ? p.w.t('line.firstAsked', { title: p.c.body }) : '';
  return say(p, 'line.spaceDuplicate', { title: titled(p, 'line.yourQuestion'), first });
}

/**
 * What triage decided about an issue someone filed, said as the other lines
 * are, the key then the detail: its title, or a decline's reason.
 */
function triageLine(p: LineParts): string {
  const { c, w } = p;
  if (c.change === 'accepted') return say(p, 'line.triageAccepted', { said: said(c.issueTitle) });
  if (c.change === 'duplicate') {
    return say(p, 'line.triageDuplicate', {
      other: c.excerpt || w.t('line.anotherIssue'),
      said: said(c.issueTitle),
    });
  }
  return say(p, 'line.triageDeclined', { said: said(c.body || c.issueTitle) });
}

/**
 * A reimbursement request (organization mode): waiting for its reader as
 * a seat (the body names it), approved and the reader's to pay as a seat
 * (the body names it), or the requester told it was approved, sent back
 * (the body is the reason) or recorded paid. Its purpose is the title.
 */
/**
 * A sign-up sheet's notice: the shift is the body, the sheet the title.
 * The day before the shift it says when and where; otherwise the reader
 * moved up from the waitlist.
 */
function signupLine(p: LineParts): string {
  const { c, w } = p;
  const shift = c.body || w.t('line.aShift');
  if (c.change !== 'tomorrow') return say(p, 'line.signupMovedUp', { shift, said: said(c.title) });
  const times =
    c.shiftFrom && c.shiftTo ? w.t('line.signupTimes', { from: c.shiftFrom, to: c.shiftTo }) : '';
  const detail = [times, c.place]
    .filter(Boolean)
    .map((part) => `, ${part}`)
    .join('');
  return say(p, 'line.signupTomorrow', {
    shift,
    title: titled(p, 'line.aSignupSheet'),
    detail,
  });
}

function reimbursementLine(p: LineParts): string {
  const { c, w } = p;
  if (c.change === 'approved') return say(p, 'line.reimbursementApproved', { said: said(c.title) });
  if (c.change === 'to_pay') {
    return say(p, 'line.reimbursementToPay', {
      seat: c.body || w.t('line.aSeat'),
      said: said(c.title),
    });
  }
  if (c.change === 'sent_back') {
    return say(p, 'line.reimbursementSentBack', { said: said(c.body || c.title) });
  }
  if (c.change === 'paid') return say(p, 'line.reimbursementPaid', { said: said(c.title) });
  return say(p, 'line.reimbursementWaiting', {
    seat: c.body || w.t('line.aSeat'),
    said: said(c.title),
  });
}

/** A mention: on the feed it names its place ("a post"); in a comment, its issue. */
const mentionLine = (p: LineParts) =>
  say(p, 'line.mention', {
    place: p.c.issueKey ?? (p.c.title || p.issue),
    said: said(p.c.excerpt),
  });

/** Each kind's line, by kind; any other is a mention. */
const LINES: Readonly<Record<string, (p: LineParts) => string>> = {
  assignment: (p) => say(p, 'line.assignment', { said: said(p.c.issueTitle) }),
  issue_comment: (p) => say(p, 'line.comment', { said: said(p.c.excerpt) }),
  meeting: meetingLine,
  // A heads-up, never mailed (UNMAILED_KINDS): said in the past, as any
  // line about it would be read after its time.
  meeting_soon: (p) => say(p, 'line.meetingSoon', { title: titled(p, 'line.aMeetingStart') }),
  nudge: ({ c }) => [c.title, c.body].filter(Boolean).join(': '),
  space_reply: (p) =>
    say(p, 'line.spaceReply', { title: titled(p, 'line.aThread'), said: said(p.c.excerpt) }),
  space_answer: (p) => say(p, 'line.spaceAnswer', { title: titled(p, 'line.aQuestion') }),
  space_duplicate: duplicateLine,
  ask: (p) => say(p, 'line.ask', { title: titled(p, 'line.chat'), said: said(p.c.excerpt) }),
  story_reply: (p) => say(p, 'line.storyReply'),
  // Never what was said: the words stay in the conversation.
  direct_message: (p) => say(p, 'line.directMessage'),
  // A reminder its reader asked for. A room by its name; a direct
  // conversation, which has none here, never by who is in it.
  no_answer: (p) => say(p, 'line.noAnswer', { room: titled(p, 'line.aDirectConversation') }),
  cycle_ending: (p) =>
    say(p, 'line.cycleEnding', { title: titled(p, 'line.aCycle'), said: said(p.c.body) }),
  issue_due: (p) => say(p, 'line.issueDue', { said: said(p.c.issueTitle) }),
  issue_target: (p) => say(p, 'line.issueTarget', { said: said(p.c.issueTitle) }),
  issue_blocked: (p) => say(p, 'line.issueBlocked', { said: said(p.c.issueTitle) }),
  board_issue: (p) =>
    say(p, 'line.boardIssue', {
      title: titled(p, 'line.aWatchedBoard'),
      said: said(p.c.issueTitle),
    }),
  document_comment: (p) =>
    say(p, 'line.documentComment', {
      title: titled(p, 'line.aFollowedDocument'),
      said: said(p.c.excerpt),
    }),
  issue_unblocked: (p) => say(p, 'line.issueUnblocked', { said: said(p.c.issueTitle) }),
  release_due: (p) =>
    say(p, 'line.releaseDue', { title: titled(p, 'line.aRelease'), said: said(p.c.body) }),
  triage_outcome: triageLine,
  triage_arrival: (p) => say(p, 'line.triageArrival', { said: said(p.c.issueTitle) }),
  proposal: (p) => say(p, 'line.proposal', { said: said(p.c.body) }),
  review_chase: (p) => say(p, 'line.reviewChase', { said: said(p.c.body) }),
  approval_asked: (p) => say(p, 'line.approvalAsked', { said: said(p.c.issueTitle) }),
  update_draft: (p) =>
    say(p, 'line.updateDraft', { title: titled(p, 'line.aBoard'), said: said(p.c.body) }),
  decision_revisit: (p) => say(p, 'line.decisionRevisit', { title: titled(p, 'line.aDecision') }),
  charter: (p) =>
    say(p, p.c.change === 'changed' ? 'line.charterChanged' : 'line.charterChosen', {
      title: titled(p, 'line.theCharter'),
    }),
  decision_replaced: (p) =>
    say(p, p.c.change === 'reversed' ? 'line.decisionReversed' : 'line.decisionSuperseded', {
      title: titled(p, 'line.aDecision'),
    }),
  checkin_open: (p) => say(p, 'line.checkinOpen'),
  reimbursement: reimbursementLine,
  signup_sheet: signupLine,
  // Asked to confirm a document is read, or reminded by whoever may manage the round.
  document_confirm: (p) =>
    say(p, p.c.change === 'confirm_reminder' ? 'line.confirmReminder' : 'line.confirmAsked', {
      title: titled(p, 'line.aDocument'),
    }),
  // Made the owner of a risk in the register by someone else.
  risk: (p) => say(p, 'line.riskOwner', { title: titled(p, 'line.aRisk') }),
  // Asked to answer a survey, or reminded by an owner or admin.
  survey: (p) =>
    say(p, p.c.change === 'survey_reminder' ? 'line.surveyReminder' : 'line.surveyOpen', {
      title: titled(p, 'line.aSurvey'),
    }),
  // A delegation of authority made to them, or to the seat they hold, by someone else.
  delegation: (p) => say(p, 'line.delegationToYou', { title: titled(p, 'line.aDelegation') }),
};

export function notificationLine(item: NotificationLine, locale: MailLocale = 'en'): string {
  const w = wordsFor(locale);
  const c = cleaned(item, w);
  const parts: LineParts = { c, w, issue: c.issueKey ?? w.t('line.anIssue') };
  const line = Object.hasOwn(LINES, item.kind) ? LINES[item.kind] : undefined;
  return (line ?? mentionLine)(parts);
}

/** Why the email came: the setting that, turned off, stops it. */
type FooterReason = 'mentions' | 'digest' | 'weekly';

/** The end of every notification email: how to stop it, and where to choose. */
export function footer(
  links: { unsubscribe: string; settings: string },
  what: FooterReason,
  locale: MailLocale = 'en',
): string[] {
  const { t } = wordsFor(locale);
  return [
    '',
    '',
    t(`footer.${what}`),
    t('footer.stop', { link: links.unsubscribe }),
    t('footer.choose', { link: links.settings }),
    t('footer.password'),
  ];
}

/** The header that lets a mail client offer its own unsubscribe button. */
export function unsubscribeHeaders(link: string): Record<string, string> {
  return { 'List-Unsubscribe': `<${link}>` };
}

/** A mention, sent as it happens. */
export function mentionMail(
  to: string,
  item: Omit<NotificationLine, 'kind'>,
  links: { unsubscribe: string; settings: string },
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  const c = cleaned(item, w);
  const place = c.issueKey || c.title;
  const on = place ? w.t('mention.on', { place }) : '';
  return {
    to,
    subject: w.t('mention.subject', { actor: c.actor, on }),
    text: [
      w.t('mention.head', {
        actor: c.actor,
        on,
        title: c.issueTitle ? `, ${c.issueTitle}` : '',
      }),
      '',
      `  ${c.excerpt}`,
      '',
      w.t('mention.open', { link: item.link }),
      ...footer(links, 'mentions', locale),
    ].join('\n'),
    headers: unsubscribeHeaders(links.unsubscribe),
  };
}

/** The day's summary: everything else, one line and link each. */
export function digestMail(
  to: string,
  items: readonly NotificationLine[],
  links: { unsubscribe: string; settings: string },
  locale: MailLocale = 'en',
): Mail {
  const w = wordsFor(locale);
  return {
    to,
    subject: w.t('digest.subject', { count: w.plural('digest.updates', items.length) }),
    text: [
      w.t('digest.since'),
      '',
      ...items.flatMap((item) => [notificationLine(item, locale), `  ${item.link}`, '']),
      ...footer(links, 'digest', locale).slice(1),
    ].join('\n'),
    headers: unsubscribeHeaders(links.unsubscribe),
  };
}
