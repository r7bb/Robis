import type { Locale } from './locales.ts';
import type { AgendaPurpose } from './meeting-agenda.ts';
import type { ShortNotice } from './meeting-notice-period.ts';
import {
  type MotionMethod,
  type MotionState,
  type MotionTotals,
  type MotionVote,
  motionMethodWords,
  showsBreakdown,
} from './motions.ts';
import type { ResolutionRule } from './resolutions.ts';

/**
 * Minutes of a meeting (organization mode, O5), without a database or
 * React: their states, the motions that approve and correct them, the
 * Markdown Robis drafts from the meeting's record, and the statement a
 * signature covers.
 *
 * The rules, written down here:
 * - The meeting's chair (its organiser, or an admin) drafts the minutes:
 *   a text document Robis writes from the record, which the chair edits as
 *   any document and then submits. Submitted, the text is hashed and the
 *   document is read only; the chair may take them back to draft.
 * - At a later meeting a motion approves them; Robis writes its words,
 *   naming the submitted text's hash. Adopted, that text is fixed: signed
 *   with the server's proof key when one is set, kept as version 1, and
 *   the document stays read only.
 * - Approved minutes change only by a correcting motion at a later
 *   meeting, which carries the corrected text whole, shown to everyone
 *   who reads the meeting, with its hash. Adopted, it becomes the next
 *   version, hashed and signed again; every earlier version is kept as it
 *   was approved.
 * - The draft never holds what a secret ballot keeps apart (who chose
 *   what), and with fewer than three votes it shows the outcome alone.
 */

export const MINUTES_STATES = ['draft', 'submitted', 'approved'] as const;
export type MinutesState = (typeof MINUTES_STATES)[number];

/** What a motion about minutes does when adopted. */
export const MINUTES_ACTIONS = ['approve', 'correct'] as const;
export type MinutesAction = (typeof MINUTES_ACTIONS)[number];

/** The longest a correction's text may be: a long meeting's minutes, whole. */
export const MINUTES_TEXT_MAX = 100_000;
/** A document's title, as documents hold it. */
const TITLE_MAX = 200;

/** The code a refused write to approved minutes answers with (409). */
export const MINUTES_LOCKED_CODE = 'minutes_approved';
/** The code a refused write to submitted minutes answers with (409). */
export const MINUTES_SUBMITTED_CODE = 'minutes_submitted';

/** Whether minutes' words are read only: submitted, or approved. */
export function minutesReadOnly(state: MinutesState | null | undefined): boolean {
  return state === 'submitted' || state === 'approved';
}

/** How many of a hash's hex characters a motion's words and the page show. */
export const MINUTES_HASH_SHOWN = 16;

/** A seat as the record names it: the seat, and who held it when it acted. */
type Acted = { seatName: string | null; name: string | null };

/** One motion as the minutes record it. */
export type MinutesMotion = {
  text: string;
  /** Its words as first moved; differs from `text` once an amendment was adopted. */
  originalText: string;
  /** An amendment of the motion just before it in the list. */
  amendment: boolean;
  movedBy: Acted;
  secondedBy: Acted | null;
  state: MotionState;
  method: MotionMethod | null;
  /** Adopted or failed, with totals only where they may be shown. */
  result: { adopted: boolean; totals: MotionTotals | null } | null;
  /** A roll call's votes by seat; null for any other method. */
  rollCall: readonly { seatName: string; vote: MotionVote }[] | null;
  /** Seats that declared an interest on it, by name, and so did not vote. */
  declared: readonly string[];
};

/**
 * One item of the meeting's agenda as the minutes list it: never its
 * document, which may be private, as the minutes are read by everyone who
 * may read the meeting and may later be public word for word.
 */
export type MinutesAgendaItem = {
  title: string;
  purpose: AgendaPurpose;
  /** The minutes planned for it; null when none were. */
  minutes: number | null;
  /** Who brought it, by name; null for nobody. */
  presenter: string | null;
  /** The whole minutes it took when the chair ran it; null or absent when it never ran to an end. */
  tookMinutes?: number | null;
  /** On the consent agenda: `listed` while it stayed on, `pulled` once taken out; absent or null when not. */
  consent?: 'listed' | 'pulled' | null;
  /** Discussed in closed session: counted apart, never listed; absent or false when not. */
  closed?: boolean | null;
};

/**
 * A written resolution decided since the last meeting, as the minutes
 * note it: what was decided, how and when, and how many answered which
 * way. Never its note, nor which seats declared an interest or why: only
 * how many did.
 */
export type MinutesResolution = {
  text: string;
  state: 'passed' | 'failed' | 'lapsed';
  /** When it closed, as an ISO instant: its closing time for one settled after it. */
  closedAt: string;
  rule: ResolutionRule;
  counts: { agree: number; disagree: number; abstain: number; declared: number; seats: number };
};

/** The most written resolutions one meeting's minutes list. */
export const MINUTES_RESOLUTIONS_MAX = 50;

/** What Robis drafts minutes from: the meeting's record. */
export type MinutesRecord = {
  title: string;
  /** When the meeting started, as an ISO instant. */
  startsAt: string;
  /** The organiser's IANA zone, for the date as the meeting read it. */
  timeZone: string;
  agenda: string | null;
  /** The structured agenda, in order; empty when it has none. */
  agendaItems: readonly MinutesAgendaItem[];
  notes: string;
  /** Who was marked present, by name. */
  present: readonly string[];
  /**
   * Who sent apologies, by name: members who said before the meeting began
   * that they would not come, and were not marked present.
   */
  apologies: readonly string[];
  /**
   * Who held a voting seat on the meeting's day and neither came nor sent
   * apologies, by name; empty when no voting seat is held.
   */
  absent: readonly string[];
  /**
   * The seats that voted by proxy, their holder not present: the seat and
   * the proxy, by name. Never the instructions. Absent or empty when none.
   */
  proxies?: readonly { seatName: string; proxyName: string }[];
  quorum: { votingSeats: number; present: number; needed: number; met: boolean };
  motions: readonly MinutesMotion[];
  /** Decisions taken in the meeting, by key. */
  decisions: readonly { key: string; title: string }[];
  /**
   * Written resolutions that closed (passed, failed or lapsed) after the
   * last meeting began and by this one's start, oldest first; empty when none did.
   */
  resolutions: readonly MinutesResolution[];
  /** The board committee it was a meeting of, by name; absent or null for none. */
  committee?: string | null;
  /**
   * Fewer days of notice given than the workspace's rules ask for
   * (organization mode); absent or null when enough was given or none asked.
   */
  shortNotice?: ShortNotice | null;
};

type Words = {
  title: (meeting: string) => string;
  committee: (name: string) => string;
  date: string;
  attendance: string;
  present: (names: string) => string;
  nobodyPresent: string;
  apologies: (names: string) => string;
  absent: (names: string) => string;
  proxy: (seat: string, proxy: string) => string;
  quorum: (q: MinutesRecord['quorum']) => string;
  shortNotice: (notice: ShortNotice) => string;
  noVotingSeats: string;
  agenda: string;
  noAgenda: string;
  allClosed: string;
  closedSession: string;
  closedDiscussed: (count: number) => string;
  purpose: Record<AgendaPurpose, string>;
  consent: Record<'listed' | 'pulled', string>;
  itemMinutes: (count: number) => string;
  presentedBy: (name: string) => string;
  took: (minutes: number) => string;
  notes: string;
  noNotes: string;
  motions: string;
  noMotions: string;
  amendmentOf: (n: number) => string;
  moved: (mover: string) => string;
  movedSeconded: (mover: string, seconder: string) => string;
  firstMoved: (text: string) => string;
  result: (how: string, adopted: boolean) => string;
  totals: (t: MotionTotals) => string;
  tooFew: string;
  vote: Record<MotionVote, string>;
  declared: (seats: string) => string;
  open: string;
  withdrawn: string;
  aSeat: string;
  decisions: string;
  noDecisions: string;
  resolutions: string;
  resolutionEnded: Record<
    MinutesResolution['state'],
    (date: string, rule: ResolutionRule) => string
  >;
  /** The count, part by part: agree always, the rest only when any. */
  resolutionCounts: (c: MinutesResolution['counts']) => string[];
  resolutionSeats: (seats: number) => string;
};

const WORDS: Record<Locale, Words> = {
  en: {
    title: (meeting) => `Minutes: ${meeting}`,
    committee: (name) => `Committee: ${name}`,
    date: 'Date',
    attendance: 'Attendance',
    present: (names) => `Present: ${names}.`,
    nobodyPresent: 'No one was marked present.',
    apologies: (names) => `Apologies: ${names}.`,
    absent: (names) => `Absent: ${names}.`,
    proxy: (seat, proxy) => `${seat}, by proxy (${proxy}).`,
    quorum: (q) =>
      `Quorum: ${q.present} of ${q.votingSeats} voting seats present, ${q.needed} needed. ${
        q.met ? 'Quorum was met.' : 'Quorum was not met.'
      }`,
    noVotingSeats: 'Quorum: no voting seats are held.',
    shortNotice: ({ givenDays, askedDays }) =>
      `Called at short notice: ${givenDays === 1 ? '1 day' : `${givenDays} days`} given, ${askedDays} asked.`,
    agenda: 'Agenda',
    noAgenda: 'No agenda was set.',
    allClosed: 'Every item was taken in closed session.',
    closedSession: 'Closed session',
    closedDiscussed: (count) =>
      count === 1
        ? '1 item was discussed in closed session.'
        : `${count} items were discussed in closed session.`,
    purpose: {
      decision: 'For decision',
      discussion: 'For discussion',
      information: 'For information',
    },
    consent: { listed: 'consent agenda', pulled: 'consent agenda, taken out for discussion' },
    itemMinutes: (count) => (count === 1 ? '1 minute' : `${count} minutes`),
    presentedBy: (name) => `presented by ${name}`,
    took: (minutes) =>
      minutes < 1
        ? 'took under a minute'
        : `took ${minutes === 1 ? '1 minute' : `${minutes} minutes`}`,
    notes: 'Notes and reports',
    noNotes: 'No notes were taken.',
    motions: 'Motions',
    noMotions: 'No motions were moved.',
    amendmentOf: (n) => `Amendment to motion ${n}`,
    moved: (mover) => `Moved by ${mover}; not seconded.`,
    movedSeconded: (mover, seconder) => `Moved by ${mover}; seconded by ${seconder}.`,
    firstMoved: (text) => `As amended; first moved as: ${text}`,
    result: (how, adopted) => `Voted on by ${how}: ${adopted ? 'adopted' : 'failed'}.`,
    totals: (t) => `${t.yes} yes, ${t.no} no, ${t.abstain} abstaining.`,
    tooFew: 'Too few votes to show a breakdown.',
    vote: { yes: 'yes', no: 'no', abstain: 'abstained' },
    declared: (seats) => `Declared an interest and did not vote: ${seats}.`,
    open: 'Not voted on.',
    withdrawn: 'Withdrawn.',
    aSeat: 'a seat',
    decisions: 'Decisions',
    noDecisions: 'No decisions were recorded.',
    resolutions: 'Written resolutions since the last meeting',
    resolutionEnded: {
      passed: (date, rule) =>
        `Passed ${rule === 'unanimous' ? 'unanimously' : 'by majority'} in writing on ${date}`,
      failed: (date, rule) =>
        `Failed in writing on ${date}, needing ${rule === 'unanimous' ? 'every seat' : 'a majority'}`,
      lapsed: (date) => `Lapsed on ${date} without the answers it needed`,
    },
    resolutionCounts: (c) => [
      `${c.agree} agree`,
      ...(c.disagree > 0 ? [`${c.disagree} disagree`] : []),
      ...(c.abstain > 0 ? [`${c.abstain} abstaining`] : []),
      ...(c.declared > 0 ? [`${c.declared} declared an interest and did not answer`] : []),
    ],
    resolutionSeats: (seats) => (seats === 1 ? '1 voting seat' : `${seats} voting seats`),
  },
  es: {
    title: (meeting) => `Actas: ${meeting}`,
    committee: (name) => `Comisión: ${name}`,
    date: 'Fecha',
    attendance: 'Asistencia',
    present: (names) => `Presentes: ${names}.`,
    nobodyPresent: 'No se marcó a nadie como presente.',
    apologies: (names) => `Excusaron su asistencia: ${names}.`,
    absent: (names) => `Ausentes: ${names}.`,
    proxy: (seat, proxy) => `${seat}, por poder (${proxy}).`,
    quorum: (q) =>
      `Quórum: ${q.present} de ${q.votingSeats} cargos con voto presentes, se necesitan ${q.needed}. ${
        q.met ? 'Hubo quórum.' : 'No hubo quórum.'
      }`,
    noVotingSeats: 'Quórum: no hay cargos con voto ocupados.',
    shortNotice: ({ givenDays, askedDays }) =>
      `Convocada con poca antelación: ${givenDays === 1 ? '1 día' : `${givenDays} días`} de aviso, se pedían ${askedDays}.`,
    agenda: 'Orden del día',
    noAgenda: 'No se fijó un orden del día.',
    allClosed: 'Todos los asuntos se trataron a puerta cerrada.',
    closedSession: 'Sesión a puerta cerrada',
    closedDiscussed: (count) =>
      count === 1
        ? 'Se trató 1 punto en sesión a puerta cerrada.'
        : `Se trataron ${count} puntos en sesión a puerta cerrada.`,
    purpose: {
      decision: 'Para decidir',
      discussion: 'Para debatir',
      information: 'Para informar',
    },
    consent: { listed: 'asunto de trámite', pulled: 'asunto de trámite, retirado para debate' },
    itemMinutes: (count) => (count === 1 ? '1 minuto' : `${count} minutos`),
    presentedBy: (name) => `lo presenta ${name}`,
    took: (minutes) =>
      minutes < 1
        ? 'duró menos de un minuto'
        : `duró ${minutes === 1 ? '1 minuto' : `${minutes} minutos`}`,
    notes: 'Notas e informes',
    noNotes: 'No se tomaron notas.',
    motions: 'Mociones',
    noMotions: 'No se presentaron mociones.',
    amendmentOf: (n) => `Enmienda a la moción ${n}`,
    moved: (mover) => `Presentada por ${mover}; sin apoyo.`,
    movedSeconded: (mover, seconder) => `Presentada por ${mover}; apoyada por ${seconder}.`,
    firstMoved: (text) => `Enmendada; presentada primero como: ${text}`,
    result: (how, adopted) => `Sometida a ${how}: ${adopted ? 'aprobada' : 'rechazada'}.`,
    totals: (t) => `${t.yes} a favor, ${t.no} en contra, ${t.abstain} abstenciones.`,
    tooFew: 'Muy pocos votos para mostrar el desglose.',
    vote: { yes: 'a favor', no: 'en contra', abstain: 'abstención' },
    declared: (seats) => `Declaración de interés, sin voto: ${seats}.`,
    open: 'No se votó.',
    withdrawn: 'Retirada.',
    aSeat: 'un cargo',
    decisions: 'Decisiones',
    noDecisions: 'No se registraron decisiones.',
    resolutions: 'Resoluciones escritas desde la última reunión',
    resolutionEnded: {
      passed: (date, rule) =>
        `Aprobada ${rule === 'unanimous' ? 'por unanimidad' : 'por mayoría'} por escrito el ${date}`,
      failed: (date, rule) =>
        `Rechazada por escrito el ${date}; necesitaba ${rule === 'unanimous' ? 'todos los cargos' : 'una mayoría'}`,
      lapsed: (date) => `Caducó el ${date} sin las respuestas que necesitaba`,
    },
    resolutionCounts: (c) => [
      `${c.agree} a favor`,
      ...(c.disagree > 0 ? [`${c.disagree} en contra`] : []),
      ...(c.abstain > 0 ? [`${c.abstain} ${c.abstain === 1 ? 'abstención' : 'abstenciones'}`] : []),
      ...(c.declared > 0 ? [`${c.declared} con interés declarado, sin responder`] : []),
    ],
    resolutionSeats: (seats) => (seats === 1 ? '1 cargo con voto' : `${seats} cargos con voto`),
  },
};

/** The minutes' title, cut to fit a document's title. */
export function minutesTitle(meetingTitle: string, locale: Locale): string {
  const title = WORDS[locale].title(meetingTitle.trim());
  return title.length <= TITLE_MAX ? title : `${title.slice(0, TITLE_MAX - 1).trimEnd()}…`;
}

/** An instant as it read in `timeZone`, or in UTC for a zone this runtime does not know. */
function formatIn(
  at: Date,
  timeZone: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
): string {
  const tag = locale === 'es' ? 'es' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(tag, { ...options, timeZone }).format(at);
  } catch {
    // A zone this runtime does not know: the instant in UTC, which is still right.
    return new Intl.DateTimeFormat(tag, { ...options, timeZone: 'UTC' }).format(at);
  }
}

/** The meeting's start, as it read where it was held. */
function dateOf(record: MinutesRecord, locale: Locale): string {
  return formatIn(new Date(record.startsAt), record.timeZone, locale, {
    dateStyle: 'long',
    timeStyle: 'short',
  });
}

/** A seat as it acted: "President (Ana Ruiz)", or the seat alone once the person has gone. */
function actedBy(acted: Acted, words: Words): string {
  const seat = acted.seatName ?? words.aSeat;
  return acted.name ? `${seat} (${acted.name})` : seat;
}

/** Text as a Markdown quote, every line of it. */
const quoted = (text: string) =>
  text
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');

/**
 * How a motion ended, in words. The totals show only where they may: a
 * roll call, or three votes or more, checked here again whatever the
 * record says. A secret ballot's record holds totals at most, never who
 * chose what, so nothing here can name a secret vote. Seats that
 * declared an interest are named after the result: they did not vote.
 */
function outcomeLines(motion: MinutesMotion, words: Words, locale: Locale): string[] {
  if (motion.state === 'withdrawn') return [words.withdrawn];
  if (!motion.result || !motion.method) return [words.open];
  const how = motionMethodWords(motion.method, locale);
  const head = words.result(how, motion.result.adopted);
  const totals = motion.result.totals;
  const shown = totals !== null && showsBreakdown(motion.method, totals);
  const lines = [shown ? `${head} ${words.totals(totals)}` : `${head} ${words.tooFew}`];
  if (motion.method === 'roll_call' && motion.rollCall && motion.rollCall.length > 0) {
    lines.push(
      `${motion.rollCall.map((one) => `${one.seatName}: ${words.vote[one.vote]}`).join('; ')}.`,
    );
  }
  if (motion.declared.length > 0) lines.push(words.declared(motion.declared.join(', ')));
  return lines;
}

/** Text on one line, however it was typed. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * An agenda item numbered: "1. Budget (For decision, 20 minutes, presented
 * by Ana Ruiz)", and once it was run, "; took 24 minutes" before the close.
 * A consent item says so after its purpose, and whether it was taken out.
 */
function agendaLine(item: MinutesAgendaItem, number: number, words: Words): string {
  const parts = [
    words.purpose[item.purpose],
    ...(item.consent ? [words.consent[item.consent]] : []),
    ...(item.minutes !== null ? [words.itemMinutes(item.minutes)] : []),
    ...(item.presenter ? [words.presentedBy(oneLine(item.presenter))] : []),
  ];
  const took = item.tookMinutes == null ? '' : `; ${words.took(item.tookMinutes)}`;
  return `${number}. ${oneLine(item.title)} (${parts.join(', ')}${took})`;
}

/**
 * The agenda section: the agenda as written, then the items not taken in
 * closed session, numbered, when there are any. With no items it reads
 * as it always has.
 */
function agendaSection(record: MinutesRecord, words: Words): string[] {
  const written = record.agenda?.trim() ?? '';
  const open = record.agendaItems.filter((item) => !item.closed);
  if (open.length === 0) {
    const none = record.agendaItems.length === 0 ? words.noAgenda : words.allClosed;
    return written ? [written] : [none];
  }
  const items = open.map((item, index) => agendaLine(item, index + 1, words));
  return written ? [written, '', ...items] : items;
}

/**
 * The closed session part, after the agenda: how many items were
 * discussed in closed session, and nothing of what they were: never a
 * title, notes, presenter or purpose, as minutes may be read by anyone who
 * may open them and may later be public word for word. Empty when no item
 * was closed.
 */
function closedSessionPart(record: MinutesRecord, words: Words): string[] {
  const closed = record.agendaItems.filter((item) => item.closed).length;
  if (closed === 0) return [];
  return [`## ${words.closedSession}`, '', words.closedDiscussed(closed), ''];
}

/** The motions section: each main motion numbered, its amendments after it. */
function motionsSection(record: MinutesRecord, words: Words, locale: Locale): string[] {
  if (record.motions.length === 0) return [words.noMotions];
  const out: string[] = [];
  let number = 0;
  for (const motion of record.motions) {
    if (!motion.amendment) number += 1;
    const heading = motion.amendment ? words.amendmentOf(number) : `${number}.`;
    const mover = actedBy(motion.movedBy, words);
    const lines = [
      motion.secondedBy
        ? words.movedSeconded(mover, actedBy(motion.secondedBy, words))
        : words.moved(mover),
      ...(motion.originalText !== motion.text ? [words.firstMoved(motion.originalText)] : []),
      ...outcomeLines(motion, words, locale),
    ];
    out.push(
      `### ${heading}`,
      '',
      quoted(motion.text),
      '',
      ...lines.map((line) => `- ${line}`),
      '',
    );
  }
  return out.slice(0, -1);
}

/**
 * The written resolutions part: each one's words quoted, numbered, then
 * how and when it ended, on its day where the meeting was held, and the
 * count. How many seats declared an interest, never which.
 */
function resolutionsSection(record: MinutesRecord, words: Words, locale: Locale): string[] {
  return record.resolutions.flatMap((one, index) => {
    const day = formatIn(new Date(one.closedAt), record.timeZone, locale, { dateStyle: 'long' });
    const ended = words.resolutionEnded[one.state](day, one.rule);
    const count = words.resolutionCounts(one.counts).join(', ');
    const line = `${ended}: ${count} (${words.resolutionSeats(one.counts.seats)}).`;
    return [`### ${index + 1}.`, '', quoted(one.text), '', `- ${line}`, ''];
  });
}

/**
 * The minutes Robis drafts from a meeting's record, as plain Markdown in
 * the drafter's language: its committee under the title when it has one,
 * date, attendance (present, then apologies,
 * absent and seats voting by proxy when any), quorum, and whether it was
 * called at short notice when it was, agenda (its items
 * numbered, never their documents), the closed session part when any
 * item was closed (a count alone), notes, motions with movers, seconders,
 * method and result, and decisions; then, only when there are any, the
 * written resolutions decided since the last meeting.
 */
export function draftMinutes(record: MinutesRecord, locale: Locale): string {
  const words = WORDS[locale];
  const attendance = [
    record.present.length > 0 ? words.present(record.present.join(', ')) : words.nobodyPresent,
    ...(record.apologies.length > 0 ? [words.apologies(record.apologies.join(', '))] : []),
    ...(record.absent.length > 0 ? [words.absent(record.absent.join(', '))] : []),
    ...(record.proxies ?? []).map((one) =>
      words.proxy(oneLine(one.seatName), oneLine(one.proxyName)),
    ),
    record.quorum.votingSeats > 0 ? words.quorum(record.quorum) : words.noVotingSeats,
    ...(record.shortNotice ? [words.shortNotice(record.shortNotice)] : []),
  ];
  const decisions =
    record.decisions.length > 0
      ? record.decisions.map((one) => `- ${one.key}: ${one.title}`)
      : [words.noDecisions];
  const notes = record.notes.trim() ? record.notes.trim() : words.noNotes;
  const committee = record.committee ? oneLine(record.committee) : '';
  return [
    `# ${words.title(record.title.trim())}`,
    '',
    ...(committee ? [words.committee(committee), ''] : []),
    `${words.date}: ${dateOf(record, locale)}`,
    '',
    `## ${words.attendance}`,
    '',
    ...attendance.flatMap((line) => [line, '']),
    `## ${words.agenda}`,
    '',
    ...agendaSection(record, words),
    '',
    ...closedSessionPart(record, words),
    `## ${words.notes}`,
    '',
    notes,
    '',
    `## ${words.motions}`,
    '',
    ...motionsSection(record, words, locale),
    '',
    `## ${words.decisions}`,
    '',
    ...decisions,
    '',
    ...(record.resolutions.length > 0
      ? [`## ${words.resolutions}`, '', ...resolutionsSection(record, words, locale)]
      : []),
  ].join('\n');
}

/** What a minutes signature covers, line by line. */
export type MinutesSigned = {
  minutesId: string;
  version: number;
  /** SHA-256 of the approved text, in hex. */
  contentHash: string;
  /** When it was approved, as an ISO instant. */
  approvedAt: string;
};

/**
 * The exact statement a version of approved minutes is signed over: a
 * fixed first line, then the minutes, the version, the hash of the text
 * and when. Nothing that can later change (the motion is named in the
 * trail instead, as a meeting's motions go with the meeting). Anyone with
 * the text and the server's public key can rebuild it and check it.
 */
export function minutesStatement(signed: MinutesSigned): string {
  return [
    'robis-minutes-v1',
    signed.minutesId,
    String(signed.version),
    signed.contentHash,
    signed.approvedAt,
  ].join('\n');
}

const MOTION_WORDS: Record<
  Locale,
  Record<MinutesAction, (title: string, hash: string) => string>
> = {
  en: {
    approve: (title, hash) =>
      `That the minutes of ${title}, as submitted (SHA-256 ${hash}), be approved.`,
    correct: (title, hash) =>
      `That the minutes of ${title} be corrected to read as set out in this motion (SHA-256 ${hash}).`,
  },
  es: {
    approve: (title, hash) =>
      `Que se aprueben las actas de ${title}, tal como se presentaron (SHA-256 ${hash}).`,
    correct: (title, hash) =>
      `Que se corrijan las actas de ${title} para que digan lo expuesto en esta moción (SHA-256 ${hash}).`,
  },
};

/**
 * The words of a motion about minutes, which Robis writes and nobody
 * chooses: what it does, whose minutes, and the start of the hash of the
 * text it approves or puts in their place.
 */
export function minutesMotionText(
  action: MinutesAction,
  meetingTitle: string,
  contentHash: string,
  locale: Locale,
): string {
  return MOTION_WORDS[locale][action](meetingTitle, contentHash.slice(0, MINUTES_HASH_SHOWN));
}

/** One line of a line diff: kept, taken out or put in. */
export type DiffLine = { kind: 'same' | 'removed' | 'added'; line: string };

/** Past this many line pairs to compare, the middle is shown as replaced whole. */
const DIFF_CELLS_MAX = 4_000_000;

/**
 * The lines `before` and `after` share and where they differ, in order:
 * the common start and end kept, the middle compared line by line (the
 * longest common run of lines kept), so a correction reads as what it
 * takes out and puts in.
 */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) {
    end++;
  }
  const midA = a.slice(start, a.length - end);
  const midB = b.slice(start, b.length - end);
  const same = (line: string): DiffLine => ({ kind: 'same', line });
  return [
    ...a.slice(0, start).map(same),
    ...middleDiff(midA, midB),
    ...a.slice(a.length - end).map(same),
  ];
}

function middleDiff(a: readonly string[], b: readonly string[]): DiffLine[] {
  const removed = (line: string): DiffLine => ({ kind: 'removed', line });
  const added = (line: string): DiffLine => ({ kind: 'added', line });
  if (a.length * b.length > DIFF_CELLS_MAX) return [...a.map(removed), ...b.map(added)];
  // Longest common subsequence, from the end, so the walk below goes forwards.
  const width = b.length + 1;
  const runs = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      runs[i * width + j] =
        a[i] === b[j]
          ? runs[(i + 1) * width + j + 1]! + 1
          : Math.max(runs[(i + 1) * width + j]!, runs[i * width + j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', line: a[i]! });
      i++;
      j++;
    } else if (runs[(i + 1) * width + j]! >= runs[i * width + j + 1]!) {
      out.push(removed(a[i++]!));
    } else {
      out.push(added(b[j++]!));
    }
  }
  return [...out, ...a.slice(i).map(removed), ...b.slice(j).map(added)];
}
