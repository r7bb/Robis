import { describe, expect, test } from 'bun:test';
import {
  chairCountCap,
  contracts,
  draftMinutes,
  type MinutesRecord,
  meetingOver,
  PROXY_INSTRUCTIONS_MAX,
  proxyDay,
} from '@robis/shared';
import {
  ownVoteIn,
  proxyLineKey,
  proxyVoteState,
  seatsToAppointFor,
} from '@robis/web/features/meetings/motions/motion-model.ts';
import type { Board, Motion } from '@robis/web/features/meetings/motions/use-motions.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * Proxies at meetings, without a database: the day seats are counted on,
 * when a meeting is over, the chair's count, the minutes' lines, the
 * trail's words, the contract's instructions, and where a proxy stands on
 * a motion on the Motions area.
 */

const PRESIDENT = '00000000-0000-4000-8000-000000000001';
const TREASURER = '00000000-0000-4000-8000-000000000002';
const SECRETARY = '00000000-0000-4000-8000-000000000003';

describe('the day a proxy is counted on', () => {
  test('is the meeting’s own day while it is ahead, and today once it has begun', () => {
    const now = new Date('2027-01-10T12:00:00.000Z');
    expect(proxyDay(new Date('2027-01-14T18:00:00.000Z'), now)).toBe('2027-01-14');
    expect(proxyDay(new Date('2027-01-03T18:00:00.000Z'), now)).toBe('2027-01-10');
    expect(proxyDay(new Date('2027-01-10T08:00:00.000Z'), now)).toBe('2027-01-10');
  });

  test('a meeting is over once its last occurrence has run its length', () => {
    const now = new Date('2027-01-10T12:00:00.000Z');
    const at = (iso: string, durationMinutes: number) => ({
      lastStartsAt: new Date(iso),
      durationMinutes,
    });
    expect(meetingOver(at('2027-01-10T11:00:00.000Z', 30), now)).toBe(true);
    expect(meetingOver(at('2027-01-10T11:00:00.000Z', 60), now)).toBe(true);
    expect(meetingOver(at('2027-01-10T11:00:00.000Z', 90), now)).toBe(false);
    expect(meetingOver(at('2027-01-11T11:00:00.000Z', 30), now)).toBe(false);
  });
});

describe('the chair’s count', () => {
  test('holds one vote per seat present or voting by proxy, less those that declared', () => {
    expect(chairCountCap({ present: 2, byProxy: 1, declared: 0 })).toBe(3);
    expect(chairCountCap({ present: 2, byProxy: 1, declared: 1 })).toBe(2);
    expect(chairCountCap({ present: 0, byProxy: 0, declared: 0 })).toBe(0);
    expect(chairCountCap({ present: 1, byProxy: 0, declared: 2 })).toBe(0);
  });
});

const record = (over: Partial<MinutesRecord> = {}): MinutesRecord => ({
  title: 'Board, 14 January',
  startsAt: '2027-01-14T18:00:00.000Z',
  timeZone: 'Europe/London',
  agenda: null,
  agendaItems: [],
  notes: '',
  present: ['Ana Ruiz', 'Cy Park'],
  apologies: [],
  absent: ['Ben Ito'],
  quorum: { votingSeats: 3, present: 2, needed: 2, met: true },
  motions: [],
  decisions: [],
  resolutions: [],
  ...over,
});

const attendanceOf = (text: string, heading: string, next: string) =>
  text.slice(
    text.indexOf(`## ${heading}\n\n`) + heading.length + 5,
    text.indexOf(`\n\n## ${next}`),
  );

describe('drafted minutes', () => {
  test('list each seat voting by proxy after the absent, in English and Spanish', () => {
    const proxies = [{ seatName: 'Treasurer', proxyName: 'Cy Park' }];
    expect(attendanceOf(draftMinutes(record({ proxies }), 'en'), 'Attendance', 'Agenda')).toBe(
      'Present: Ana Ruiz, Cy Park.\n\nAbsent: Ben Ito.\n\nTreasurer, by proxy (Cy Park).\n\nQuorum: 2 of 3 voting seats present, 2 needed. Quorum was met.',
    );
    expect(
      attendanceOf(
        draftMinutes(record({ proxies: [{ seatName: 'Tesorería', proxyName: 'Cy Park' }] }), 'es'),
        'Asistencia',
        'Orden del día',
      ),
    ).toContain('Tesorería, por poder (Cy Park).');
  });

  test('without proxies the text is as it was, and a name is kept to one line', () => {
    const plain = draftMinutes(record(), 'en');
    expect(draftMinutes(record({ proxies: [] }), 'en')).toBe(plain);
    expect(plain).not.toContain('by proxy');
    const folded = draftMinutes(
      record({ proxies: [{ seatName: 'Treasurer\n# Heading', proxyName: 'Cy\nPark' }] }),
      'en',
    );
    expect(folded).toContain('Treasurer # Heading, by proxy (Cy Park).');
  });
});

describe('the trail', () => {
  test('names the seat, the proxy and the meeting, never instructions', () => {
    const at = { seat: 'Treasurer', title: 'Board, 14 January', username: 'cy' };
    expect(describeEvent('meeting.proxy_appointed', at)).toBe(
      'named @cy proxy for Treasurer at Board, 14 January',
    );
    expect(describeEvent('meeting.proxy_changed', at)).toBe(
      'made @cy the proxy for Treasurer at Board, 14 January',
    );
    expect(describeEvent('meeting.proxy_revoked', at)).toBe(
      'revoked the proxy for Treasurer at Board, 14 January',
    );
    expect(describeEvent('meeting.proxy_appointed', {})).toBe(
      'named a member proxy for a seat at a meeting',
    );
    expect(describeEvent('meeting.proxy_appointed', at, 'es')).toBe(
      'nombró a @cy apoderado de Treasurer en Board, 14 January',
    );
  });

  test('says when a vote was cast by proxy, and for a secret ballot never how', () => {
    const seat = { seat: 'Treasurer', byProxy: true };
    expect(describeEvent('motion.vote_cast', { ...seat, method: 'roll_call', vote: 'no' })).toBe(
      'voted no for Treasurer by proxy in a roll call',
    );
    expect(describeEvent('motion.vote_cast', { ...seat, method: 'secret' })).toBe(
      'voted for Treasurer by proxy in a secret ballot',
    );
    expect(describeEvent('motion.vote_cast', { seat: 'Treasurer', method: 'secret' })).toBe(
      'voted in a secret ballot as Treasurer',
    );
  });

  test('says whether proxies were allowed or stopped', () => {
    expect(describeEvent('workspace.proxies_set', { allow: true })).toBe(
      'allowed proxies at meetings',
    );
    expect(describeEvent('workspace.proxies_set', { allow: false })).toBe(
      'stopped allowing proxies at meetings',
    );
    expect(describeEvent('workspace.proxies_set', {})).toBe(
      'changed whether proxies are allowed at meetings',
    );
  });
});

describe('instructions in the contract', () => {
  const body = contracts['motions.proxyAppoint'].body!;
  const person = '00000000-0000-4000-8000-0000000000cc';

  test('are trimmed, blank is none, and hidden marks go', () => {
    expect(body.parse({ proxyUserId: person, instructions: '  Vote yes.  ' })).toMatchObject({
      instructions: 'Vote yes.',
    });
    expect(body.parse({ proxyUserId: person, instructions: '   ' }).instructions).toBeNull();
    expect(body.parse({ proxyUserId: person, instructions: 'Vote\u200B yes.' }).instructions).toBe(
      'Vote yes.',
    );
  });

  test('refuse control characters and more than the most allowed', () => {
    expect(body.safeParse({ proxyUserId: person, instructions: 'Vote\u0000 yes' }).success).toBe(
      false,
    );
    expect(
      body.safeParse({ proxyUserId: person, instructions: 'x'.repeat(PROXY_INSTRUCTIONS_MAX + 1) })
        .success,
    ).toBe(false);
    expect(
      body.safeParse({ proxyUserId: person, instructions: 'Line one\nLine two' }).success,
    ).toBe(true);
  });
});

const motion = (over: Partial<Motion> = {}): Motion => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  parentMotionId: null,
  text: 'Sell the old boathouse.',
  originalText: 'Sell the old boathouse.',
  state: 'voting',
  method: 'roll_call',
  movedBy: { seatId: PRESIDENT, seatName: 'President', name: 'Ana' },
  secondedBy: null,
  result: null,
  rollCall: [],
  votedCount: 0,
  yourSeatsVoted: [],
  interests: [],
  yourInterestHints: [],
  decision: null,
  minutes: null,
  consentAgenda: false,
  openedAt: null,
  closedAt: null,
  createdAt: '2027-01-14T18:00:00.000Z',
  ...over,
});

const treasurerByProxy = { seatId: TREASURER, seatName: 'Treasurer', inUse: true };

const board = (over: Partial<Board['proxies']> = {}, present = true): Board => ({
  motions: [],
  present: [],
  quorum: { rule: { kind: 'majority' }, votingSeats: 3, present: 2, needed: 2, met: true },
  checkIn: { open: false, expiresAt: null },
  proxies: {
    allowed: true,
    open: true,
    seats: [],
    appointable: [],
    choices: [],
    voteFor: [treasurerByProxy],
    ...over,
  },
  you: { chair: false, seats: [{ id: SECRETARY, name: 'Secretary' }], present },
});

describe('a proxy on the Motions area', () => {
  test('votes for the seat only in a roll call or ballot, while allowed and present', () => {
    expect(proxyVoteState(motion(), board(), treasurerByProxy)).toBe('vote');
    expect(proxyVoteState(motion({ method: 'secret' }), board(), treasurerByProxy)).toBe('vote');
    expect(proxyVoteState(motion({ method: 'hands' }), board(), treasurerByProxy)).toBeNull();
    expect(proxyVoteState(motion({ state: 'debating' }), board(), treasurerByProxy)).toBeNull();
    expect(proxyVoteState(motion(), board({ allowed: false }), treasurerByProxy)).toBe('off');
    expect(proxyVoteState(motion(), board({}, false), treasurerByProxy)).toBe('notPresent');
    expect(proxyVoteState(motion(), board(), { ...treasurerByProxy, inUse: false })).toBe(
      'holderHere',
    );
  });

  test('is told when the seat declared or has voted; their own seat’s vote is apart', () => {
    const declared = motion({
      interests: [
        {
          seatId: TREASURER,
          seatName: 'Treasurer',
          note: null,
          declaredAt: '2027-01-14T18:05:00Z',
        },
      ],
    });
    expect(proxyVoteState(declared, board(), treasurerByProxy)).toBe('declared');
    // The proxy's own seat declared: the seat they vote for still votes.
    const ownDeclared = motion({
      interests: [
        {
          seatId: SECRETARY,
          seatName: 'Secretary',
          note: null,
          declaredAt: '2027-01-14T18:05:00Z',
        },
      ],
    });
    expect(proxyVoteState(ownDeclared, board(), treasurerByProxy)).toBe('vote');
    const proxied = motion({ yourSeatsVoted: [TREASURER] });
    expect(proxyVoteState(proxied, board(), treasurerByProxy)).toBe('voted');
    expect(ownVoteIn(proxied, board())).toBe(false);
    expect(ownVoteIn(motion({ yourSeatsVoted: [SECRETARY] }), board())).toBe(true);
  });

  test('offers to appoint only for seats without one, while proxies are open', () => {
    const president = { id: PRESIDENT, name: 'President' };
    const seats = [president, { id: TREASURER, name: 'Treasurer' }];
    const named = {
      seatId: TREASURER,
      seatName: 'Treasurer',
      proxy: { userId: SECRETARY, name: 'Cy' },
      inUse: true,
      locked: false,
      yours: true,
      instructions: null,
    };
    expect(seatsToAppointFor(board({ appointable: seats, seats: [named] }))).toEqual([president]);
    expect(seatsToAppointFor(board({ appointable: seats, open: false }))).toEqual([]);
    expect(proxyLineKey(named)).toBe('motion.proxy.line');
    expect(proxyLineKey({ ...named, inUse: false })).toBe('motion.proxy.lineHolderHere');
  });

  test('every control’s name begins with the words it shows', () => {
    for (const locale of ['en', 'es'] as const) {
      const seat = { seat: 'Treasurer' };
      const pairs: [string, string][] = [
        [
          translate(locale, 'motion.proxy.appoint'),
          translate(locale, 'motion.proxy.appointFor', seat),
        ],
        [
          translate(locale, 'motion.proxy.change'),
          translate(locale, 'motion.proxy.changeFor', seat),
        ],
        [
          translate(locale, 'motion.proxy.revoke'),
          translate(locale, 'motion.proxy.revokeFor', seat),
        ],
        [
          translate(locale, 'motion.vote.yes'),
          translate(locale, 'motion.proxy.voteLabel', {
            vote: translate(locale, 'motion.vote.yes'),
            seat: 'Treasurer',
          }),
        ],
      ];
      for (const [shown, named] of pairs) expect(named.startsWith(shown)).toBe(true);
    }
  });
});
