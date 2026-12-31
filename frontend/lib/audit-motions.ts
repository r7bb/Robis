/**
 * Plain-language phrasing for the trail of motions and votes (O4), of
 * attendance, quorum and the attendance expectation, and of minutes (O5),
 * beside `audit-events.ts`, which takes these in.
 * A secret ballot's entry says that a seat voted and never how: its
 * payload carries no choice to read.
 */

import { MOTION_METHODS, type MotionMethod, motionMethodWords } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate, translatePlural, type Vars } from './i18n/translate.ts';

type Payload = Record<string, unknown>;
type Phrase = (payload: Payload, locale: Locale) => string;

const say = (locale: Locale, key: MessageKey, vars?: Vars) => translate(locale, key, vars);

const text = (payload: Payload, key: string): string | undefined =>
  typeof payload[key] === 'string' ? (payload[key] as string) : undefined;

const methodOf = (payload: Payload): MotionMethod | undefined => {
  const method = text(payload, 'method');
  return (MOTION_METHODS as readonly string[]).includes(method ?? '')
    ? (method as MotionMethod)
    : undefined;
};

/** The seat by name, or "a seat" when the entry does not say. */
const seatOf = (payload: Payload, locale: Locale) =>
  text(payload, 'seat') ?? say(locale, 'audit.motion.aSeat');

/** A phrase about a motion, followed by its opening words when the entry has them. */
const motion =
  (key: MessageKey): Phrase =>
  (p, l) => {
    const words = text(p, 'excerpt');
    const line = say(l, key, { seat: seatOf(p, l) });
    return words ? `${line} · ${words}` : line;
  };

/**
 * A vote cast: a roll call names the vote; a secret ballot only that the
 * seat voted. A vote a proxy cast says so.
 */
const voteCast: Phrase = (p, l) => {
  const seat = seatOf(p, l);
  const method = methodOf(p);
  const vote = text(p, 'vote');
  const known = vote === 'yes' || vote === 'no' || vote === 'abstain';
  if (p.byProxy === true) {
    if (method === 'roll_call' && known) {
      return say(l, `audit.motion.rollCallByProxy.${vote}`, { seat });
    }
    if (method === 'secret') return say(l, 'audit.motion.secretBallotByProxy', { seat });
    return say(l, 'audit.motion.votedByProxy', { seat });
  }
  if (method === 'roll_call' && known) {
    return say(l, `audit.motion.rollCall.${vote}`, { seat });
  }
  if (method === 'secret') return say(l, 'audit.motion.secretBallot', { seat });
  return say(l, 'audit.motion.voted', { seat });
};

const voteOpened: Phrase = (p, l) => {
  const method = methodOf(p);
  return method
    ? say(l, 'audit.motion.voteOpenedBy', { method: motionMethodWords(method, l) })
    : say(l, 'audit.motion.voteOpened');
};

const attendance: Phrase = (p, l) => {
  const username = text(p, 'username');
  const who = username ? `@${username}` : say(l, 'audit.aMember');
  const title = text(p, 'title') ?? say(l, 'audit.motion.aMeeting');
  return say(l, p.present === false ? 'audit.meeting.absent' : 'audit.meeting.present', {
    who,
    title,
  });
};

const quorumRule: Phrase = (p, l) => {
  const value = typeof p.value === 'number' ? p.value : null;
  if (p.kind === 'count' && value !== null) return say(l, 'audit.quorum.count', { count: value });
  if (p.kind === 'share' && value !== null) return say(l, 'audit.quorum.share', { share: value });
  return say(l, 'audit.quorum.majority');
};

/** The attendance expectation set to a share, cleared, or (an entry without one) changed. */
const attendanceExpectation: Phrase = (p, l) => {
  if (typeof p.percent === 'number') {
    return say(l, 'audit.attendanceExpectation.set', { percent: p.percent });
  }
  return say(
    l,
    p.percent === null
      ? 'audit.attendanceExpectation.cleared'
      : 'audit.attendanceExpectation.changed',
  );
};

/** A proxy named, changed or revoked: the seat, the proxy and the meeting; never the instructions. */
const proxyStep =
  (key: MessageKey): Phrase =>
  (p, l) => {
    const username = text(p, 'username');
    return say(l, key, {
      who: username ? `@${username}` : say(l, 'audit.aMember'),
      seat: seatOf(p, l),
      title: text(p, 'title') ?? say(l, 'audit.motion.aMeeting'),
    });
  };

/** Proxies allowed, or no longer allowed. */
const proxiesSet: Phrase = (p, l) => {
  if (p.allow === true) return say(l, 'audit.proxies.allowed');
  return say(l, p.allow === false ? 'audit.proxies.stopped' : 'audit.proxies.changed');
};

/** Days of notice for meetings asked for, no longer asked for, or changed. */
const meetingNoticeSet: Phrase = (p, l) => {
  if (typeof p.days === 'number') return translatePlural(l, 'audit.meetingNotice.set', p.days);
  return say(l, p.days === null ? 'audit.meetingNotice.cleared' : 'audit.meetingNotice.changed');
};

/** A step in a meeting's minutes or check-in, naming the meeting. */
const aboutMeeting =
  (key: MessageKey): Phrase =>
  (p, l) =>
    say(l, key, { title: text(p, 'title') ?? say(l, 'audit.motion.aMeeting') });

export const MOTION_PHRASES: Record<string, Phrase> = {
  'motion.moved': motion('audit.motion.moved'),
  'motion.seconded': motion('audit.motion.seconded'),
  'motion.debate_opened': motion('audit.motion.debateOpened'),
  'motion.vote_opened': voteOpened,
  'motion.vote_cast': voteCast,
  'motion.amended': motion('audit.motion.amended'),
  'motion.adopted': motion('audit.motion.adopted'),
  'motion.failed': motion('audit.motion.failed'),
  'motion.withdrawn': motion('audit.motion.withdrawn'),
  'motion.vote_voided': motion('audit.motion.voteVoided'),
  'motion.interest_declared': motion('audit.motion.interestDeclared'),
  'meeting.attendance_set': attendance,
  'meeting.check_in_opened': aboutMeeting('audit.meeting.checkInOpened'),
  'meeting.check_in_closed': aboutMeeting('audit.meeting.checkInClosed'),
  'meeting.checked_in': aboutMeeting('audit.meeting.checkedIn'),
  'meeting.proxy_appointed': proxyStep('audit.meeting.proxyAppointed'),
  'meeting.proxy_changed': proxyStep('audit.meeting.proxyChanged'),
  'meeting.proxy_revoked': proxyStep('audit.meeting.proxyRevoked'),
  'workspace.proxies_set': proxiesSet,
  'workspace.meeting_notice_set': meetingNoticeSet,
  'workspace.quorum_rule_set': quorumRule,
  'workspace.attendance_expectation_set': attendanceExpectation,
  'minutes.drafted': aboutMeeting('audit.minutes.drafted'),
  'minutes.submitted': aboutMeeting('audit.minutes.submitted'),
  'minutes.approved': aboutMeeting('audit.minutes.approved'),
  'minutes.corrected': aboutMeeting('audit.minutes.corrected'),
  'minutes.withdrawn': aboutMeeting('audit.minutes.withdrawn'),
};
