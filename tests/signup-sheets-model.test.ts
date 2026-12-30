import { afterEach, describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  dayAfter,
  minutesOfTime,
  shiftsOverlap,
  signupTomorrowKey,
  timeOfMinutes,
} from '@robis/shared';
import { failureKey } from '@robis/web/features/signup-sheets/failure.ts';
import {
  sheetCsv,
  sheetCsvName,
  sheetCsvReady,
} from '@robis/web/features/signup-sheets/sheet-csv.ts';
import {
  copyDraft,
  creditIds,
  creditLines,
  creditOutcome,
  draftOf,
  emptyShift,
  isReady,
  mineWords,
  namesWords,
  nextWeekOn,
  type SheetDraft,
  type SheetFacts,
  type ShiftFacts,
  sheetBody,
  sheetProblems,
  shiftAction,
  takenWords,
  timeWords,
  turnoutWords,
} from '@robis/web/features/signup-sheets/signup-model.ts';
import { ApiError } from '@robis/web/lib/api.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { formatTimeOfDay, setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Sign-up sheets without React: times of day, which shifts overlap, a
 * shift's places and the reader's place in words, which button a shift
 * shows, what is wrong with a sheet being written and the body sent for
 * it, and which sign-ups a credit names.
 */

const TODAY = '2026-12-30';

const shift = (over: Partial<ShiftFacts> = {}): ShiftFacts => ({
  id: 's1',
  label: 'Sorting tins',
  startsAt: '09:00',
  endsAt: '12:00',
  spots: 2,
  hours: 3,
  taken: 0,
  waiting: 0,
  people: [],
  mine: null,
  ...over,
});

const sheet = (shifts: ShiftFacts[], over: Partial<SheetFacts> = {}): SheetFacts => ({
  id: 'sheet-1',
  title: 'Food bank morning',
  heldOn: '2027-01-09',
  place: null,
  note: null,
  open: true,
  held: false,
  shifts,
  ...over,
});

afterEach(() => setFormatLocale('en', []));
describe('times of day', () => {
  test('HH:MM becomes minutes after midnight and back', () => {
    expect(minutesOfTime('00:00')).toBe(0);
    expect(minutesOfTime('09:30')).toBe(570);
    expect(minutesOfTime('23:59')).toBe(1439);
    expect(timeOfMinutes(570)).toBe('09:30');
    expect(timeOfMinutes(0)).toBe('00:00');
  });

  test('anything else is refused', () => {
    for (const typed of ['', '9:30', '24:00', '12:60', '09:30:00', 'noon', '-1:00']) {
      expect({ typed, minutes: minutesOfTime(typed) }).toEqual({ typed, minutes: null });
    }
  });

  test('shifts overlap when one starts before the other ends; touching ends and no times do not', () => {
    const at = (startsMinute: number | null, endsMinute: number | null) => ({
      startsMinute,
      endsMinute,
    });
    expect(shiftsOverlap(at(540, 720), at(660, 780))).toBe(true);
    expect(shiftsOverlap(at(660, 780), at(540, 720))).toBe(true);
    expect(shiftsOverlap(at(540, 720), at(600, 660))).toBe(true);
    expect(shiftsOverlap(at(540, 720), at(720, 810))).toBe(false);
    expect(shiftsOverlap(at(540, 720), at(null, null))).toBe(false);
  });
});

describe('a shift in words', () => {
  test('places taken and the time, in each language', () => {
    expect(takenWords({ taken: 3, spots: 5 })).toBe('3 of 5 taken');
    expect(takenWords({ taken: 0, spots: 1 }, 'es')).toBe('0 de 1 ocupados');
    setFormatLocale('en', ['en-US']);
    expect(timeWords({ startsAt: '09:00', endsAt: '15:30' })).toBe('9:00 AM to 3:30 PM');
    setFormatLocale('en', ['en-GB']);
    // Engines differ on a leading zero for a twenty-four hour clock.
    expect(timeWords({ startsAt: '09:00', endsAt: '15:30' })).toMatch(/^0?9:00 to 15:30$/);
    setFormatLocale('es', ['es-ES']);
    expect(timeWords({ startsAt: '09:00', endsAt: '15:30' }, 'es')).toBe('de 9:00 a 15:30');
    expect(timeWords({ startsAt: null, endsAt: null })).toBeNull();
  });

  test('a time of day with no date reads by the reader’s clock, and anything else is kept', () => {
    setFormatLocale('en', ['en-US']);
    expect(formatTimeOfDay('00:05')).toBe('12:05 AM');
    expect(formatTimeOfDay('15:00')).toBe('3:00 PM');
    setFormatLocale('en', ['en-GB']);
    expect(formatTimeOfDay('15:00')).toBe('15:00');
    expect(formatTimeOfDay('soon')).toBe('soon');
  });

  test('your own place: a place, or where you are on the waitlist', () => {
    expect(mineWords(shift())).toBeNull();
    const taken = shift({ mine: { status: 'taken', place: null, credited: false } });
    expect(mineWords(taken)).toBe('You have a place.');
    const waiting = shift({ mine: { status: 'waiting', place: 2, credited: false } });
    expect(mineWords(waiting)).toBe('You are number 2 on the waitlist.');
    expect(mineWords(waiting, 'es')).toBe('Eres el número 2 de la lista de espera.');
    const credited = shift({ mine: { status: 'taken', place: null, credited: true } });
    expect(mineWords(credited)).toBe('You have a place, and your hours for it are credited.');
    expect(mineWords(credited, 'es')).toBe('Tienes un puesto y tus horas ya están acreditadas.');
  });

  test('names as a short list, the rest counted', () => {
    const people = ['Ada', 'Eli', 'Sam', 'Mia', 'Leo', 'Gus'].map((name) => ({ name }));
    expect(namesWords([])).toBe('');
    expect(namesWords(people.slice(0, 1))).toBe('Ada');
    expect(namesWords(people.slice(0, 3))).toBe('Ada, Eli and Sam');
    expect(namesWords(people)).toBe('Ada, Eli, Sam, Mia and 2 more');
    expect(namesWords(people.slice(0, 2), 'es')).toBe('Ada y Eli');
  });
});

describe('the button a shift shows', () => {
  test('sign up while there is a place, join the waitlist once it is full', () => {
    const open = shift({ taken: 1 });
    expect(shiftAction(sheet([open]), open)).toBe('signUp');
    const full = shift({ taken: 2, waiting: 1 });
    expect(shiftAction(sheet([full]), full)).toBe('joinWaitlist');
  });

  test('leave a place or the waitlist you are on', () => {
    const placed = shift({ taken: 1, mine: { status: 'taken', place: null, credited: false } });
    expect(shiftAction(sheet([placed]), placed)).toBe('leave');
    const waiting = shift({ taken: 2, mine: { status: 'waiting', place: 1, credited: false } });
    expect(shiftAction(sheet([waiting]), waiting)).toBe('leaveWaitlist');
  });

  test('a place whose hours are credited offers no Leave, and a refused leave says why', () => {
    const credited = shift({ taken: 1, mine: { status: 'taken', place: null, credited: true } });
    expect(shiftAction(sheet([credited]), credited)).toBeNull();
    expect(failureKey(new ApiError(409, 'credited', 'Credited'))).toBe('signups.error.credited');
  });

  test('a shift crossing one you took says so instead; one that only touches it does not', () => {
    const mine = shift({ mine: { status: 'waiting', place: 1, credited: false } });
    const crossing = shift({ id: 's2', startsAt: '11:00', endsAt: '13:00' });
    const after = shift({ id: 's3', startsAt: '12:00', endsAt: '13:30' });
    const untimed = shift({ id: 's4', startsAt: null, endsAt: null });
    const whole = sheet([mine, crossing, after, untimed]);
    expect(shiftAction(whole, crossing)).toBe('crosses');
    expect(shiftAction(whole, after)).toBe('signUp');
    expect(shiftAction(whole, untimed)).toBe('signUp');
  });

  test('none once the sheet is closed or its day has passed', () => {
    const placed = shift({ mine: { status: 'taken', place: null, credited: false } });
    expect(shiftAction(sheet([placed], { open: false }), placed)).toBeNull();
  });
});

describe('a sheet being written', () => {
  const ready: SheetDraft = {
    title: ' Food bank morning ',
    heldOn: '2027-01-09',
    place: ' Hall ',
    note: '',
    shifts: [
      {
        ...emptyShift('a'),
        label: 'Sorting tins',
        startsAt: '09:00',
        endsAt: '12:00',
        spots: '2',
        hours: '3',
      },
      { ...emptyShift('b'), label: 'Cake', spots: '5', hours: '0,25' },
    ],
  };

  test('is ready with a title, a day to come and shifts with places and quarter hours', () => {
    expect(isReady(sheetProblems(ready, TODAY))).toBe(true);
    expect(sheetBody(ready)).toEqual({
      title: 'Food bank morning',
      heldOn: '2027-01-09',
      place: 'Hall',
      note: null,
      shifts: [
        { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 2, hours: 3 },
        { label: 'Cake', startsAt: null, endsAt: null, spots: 5, hours: 0.25 },
      ],
    });
  });

  test('says what is wrong, field by field and shift by shift', () => {
    const wrong: SheetDraft = {
      ...ready,
      title: ' ',
      heldOn: '2026-12-29',
      shifts: [
        { ...emptyShift('a'), label: '', startsAt: '09:00', endsAt: '', spots: '0', hours: '0.3' },
        { ...emptyShift('b'), label: 'Late', startsAt: '12:00', endsAt: '11:00' },
        { ...emptyShift('c'), label: 'Fine' },
      ],
    };
    const problems = sheetProblems(wrong, TODAY);
    expect(isReady(problems)).toBe(false);
    expect(problems).toEqual({
      title: 'signups.form.titleMissing',
      heldOn: 'signups.form.dayPassed',
      shifts: {
        a: {
          label: 'signups.form.labelMissing',
          endsAt: 'signups.form.timesBoth',
          spots: 'signups.form.spotsBad',
          hours: 'serviceHours.form.hoursBad',
        },
        b: { endsAt: 'signups.form.endAfter' },
      },
    });
    // A sheet whose day has passed may still be edited without moving it.
    expect(sheetProblems({ ...ready, heldOn: '2026-12-01' }, TODAY, true).heldOn).toBeUndefined();
  });

  test('an edit opens with each shift kept by its id and sends it back', () => {
    const facts = sheet([shift({ hours: 1.5 })], { place: 'Hall' });
    const draft = draftOf(facts);
    expect(draft.shifts[0]).toMatchObject({ id: 's1', spots: '2', hours: '1.5' });
    expect(draftOf(facts, 'es').shifts[0]!.hours).toBe('1,5');
    expect(sheetBody(draft).shifts[0]).toEqual({
      id: 's1',
      label: 'Sorting tins',
      startsAt: '09:00',
      endsAt: '12:00',
      spots: 2,
      hours: 1.5,
    });
  });
});

describe('crediting', () => {
  const person = (name: string, signupId: string, credited = false) => ({
    id: `u-${name}`,
    name,
    signupId,
    credited,
  });

  test('lists everyone with a place, shift by shift, and names only those ticked and not yet credited', () => {
    const facts = sheet([
      shift({ people: [person('Eli', 'e1', true), person('Sam', 's1')] }),
      shift({ id: 's2', label: 'Cake', hours: 0.25, people: [person('Leo', 'l1')] }),
    ]);
    const lines = creditLines(facts);
    expect(lines.map((line) => [line.name, line.shift, line.hours, line.credited])).toEqual([
      ['Eli', 'Sorting tins', 3, true],
      ['Sam', 'Sorting tins', 3, false],
      ['Leo', 'Cake', 0.25, false],
    ]);
    expect(creditIds(lines, new Set(['e1', 's1', 'l1']))).toEqual(['s1', 'l1']);
    expect(creditIds(lines, new Set(['l1']))).toEqual(['l1']);
    expect(creditIds(lines, new Set())).toEqual([]);
  });

  test('a credit says how many it passed over: those who left or were credited meanwhile', () => {
    expect(creditOutcome(3, 3)).toEqual({ credited: 3, passedOver: 0 });
    expect(creditOutcome(3, 1)).toEqual({ credited: 1, passedOver: 2 });
    expect(creditOutcome(2, 0)).toEqual({ credited: 0, passedOver: 2 });
    expect(en['signups.creditPassedOver.one']).toContain('left the shift');
    expect(es['signups.creditPassedOver.other']).toContain('{count}');
  });

  test('a member’s view carries no sign-up ids, so nothing is listed to credit', () => {
    const facts = sheet([
      shift({ people: [{ id: 'u', name: 'Eli', signupId: null, credited: null }] }),
    ]);
    expect(creditLines(facts)).toEqual([]);
  });
});

describe('the page', () => {
  test('Sign-ups is a tab after Service hours', () => {
    expect(SEATS_TABS.slice(-2)).toEqual([
      { path: 'seats/service-hours', label: 'nav.serviceHours' },
      { path: 'seats/signups', label: 'nav.signups' },
    ]);
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      const pairs = [
        ['signups.signUpFor', 'signups.signUp'],
        ['signups.joinWaitlistFor', 'signups.joinWaitlist'],
        ['signups.leaveFor', 'signups.leave'],
        ['signups.leaveWaitlistFor', 'signups.leaveWaitlist'],
        ['signups.editFor', 'signups.edit'],
        ['signups.closeFor', 'signups.close'],
        ['signups.reopenFor', 'signups.reopen'],
        ['signups.deleteFor', 'signups.delete'],
        ['signups.deleteYesFor', 'signups.deleteYes'],
        ['signups.deleteKeepFor', 'signups.deleteKeep'],
        ['signups.creditFor', 'signups.credit'],
        ['signups.creditSubmitFor', 'signups.creditSubmit'],
        ['signups.form.removeShiftFor', 'signups.form.removeShift'],
      ] as const;
      for (const [named, visible] of pairs) {
        expect({ named, ok: words[named].startsWith(words[visible]) }).toEqual({ named, ok: true });
      }
    }
  });

  test('the copy has no long dashes and uses the curly apostrophe', () => {
    for (const words of [en, es]) {
      for (const [key, value] of Object.entries(words)) {
        if (!key.startsWith('signups.')) continue;
        expect({ key, dash: /[\u2013\u2014]/.test(value), straight: value.includes("'") }).toEqual({
          key,
          dash: false,
          straight: false,
        });
      }
    }
  });

  test('a change reads every sheet again, the calendar week that shows them, and Your day', () => {
    expect(
      staleKeys({ type: 'signup_sheets.changed', workspaceId: 'ws-1', actorId: null }),
    ).toEqual([['signup-sheets', 'ws-1'], ['calendar-week', 'ws-1'], ['my-signup-shifts']]);
  });

  test('the trail names the sheet by its title', () => {
    const payload = { title: 'Food bank morning', heldOn: '2027-01-09' };
    expect(describeEvent('signup_sheet.created', payload)).toBe(
      'made the sign-up sheet Food bank morning',
    );
    expect(describeEvent('signup_sheet.closed', payload, 'es')).toBe(
      'cerró la hoja de turnos Food bank morning',
    );
  });

  test('moving up from a waitlist reads as a notice with the shift, and opens the sheet', () => {
    const item = {
      kind: 'signup_sheet',
      workspaceId: 'ws-1',
      actorName: null,
      payload: { sheetId: 'sheet-1', title: 'Food bank morning', body: 'Sorting tins' },
    };
    expect(describeNotification(item, TODAY)).toMatchObject({
      actor: 'You moved up from the waitlist',
      subject: 'Food bank morning',
      body: 'You have a place on Sorting tins.',
    });
    expect(notificationHref(item)).toBe('/workspaces/ws-1/seats/signups#sheet-sheet-1');
  });

  test('the day before a shift reads as a reminder of when and where, in English and Spanish', () => {
    const payload = {
      sheetId: 'sheet-1',
      title: 'Food bank morning',
      body: 'Sorting tins',
      change: 'tomorrow',
      shiftFrom: '09:00',
      shiftTo: '12:00',
      place: 'St Mary’s hall',
    };
    const item = { kind: 'signup_sheet', workspaceId: 'ws-1', actorName: null, payload };
    setFormatLocale('es', ['es-ES']);
    expect(describeNotification(item, TODAY, Date.now(), 'es')).toMatchObject({
      actor: 'Mañana:',
      did: 'Sorting tins en',
      subject: 'Food bank morning',
      body: 'de 9:00 a 12:00, St Mary’s hall',
    });
    setFormatLocale('en', ['en-US']);
    const { place: _place, ...nowhere } = payload;
    expect(describeNotification({ ...item, payload: nowhere }, TODAY).body).toBe(
      '9:00 AM to 12:00 PM',
    );
    const line = { kind: 'signup_sheet', actor: null, ...payload, link: '' };
    expect(notificationLine(line, 'es')).toBe(
      'Mañana: Sorting tins en Food bank morning, de 09:00 a 12:00, St Mary’s hall',
    );
    // Without `change`, the same kind is still a move up from the waitlist.
    expect(notificationLine({ ...line, change: undefined })).toBe(
      'You moved up from the waitlist and have a place on Sorting tins: Food bank morning',
    );
    // Once per sign-up and day, and the day after a month's last is the next month's first.
    expect(signupTomorrowKey('s-1', '2027-01-09')).toBe('signup:s-1:tomorrow:2027-01-09');
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
  });
});

describe('how full a sheet is', () => {
  const shift = (
    spots: number,
    taken: number,
    waiting: number,
    credited: (boolean | null)[] = [],
  ) => ({
    spots,
    taken,
    waiting,
    people: credited.map((one) => ({ credited: one })),
  });

  test('across shifts: places taken of all places, and who waits', () => {
    const sheet = { held: false, shifts: [shift(5, 5, 2), shift(4, 1, 0)] };
    expect(turnoutWords(sheet)).toBe('6 of 9 places taken, 2 waiting');
    expect(turnoutWords({ held: false, shifts: [shift(1, 0, 0), shift(0, 0, 0)] })).toBe(
      '0 of 1 place taken',
    );
    expect(turnoutWords(sheet, 'es')).toBe('6 de 9 plazas ocupadas, 2 en espera');
  });

  test('one shift says nothing its own row does not, until credits are in', () => {
    expect(turnoutWords({ held: false, shifts: [shift(5, 3, 1)] })).toBeNull();
    expect(turnoutWords({ held: true, shifts: [shift(5, 3, 0, [true, false, true])] })).toBe(
      '2 of 3 credited',
    );
  });

  test('credits show only once the day has passed, and only to those who see them', () => {
    expect(turnoutWords({ held: false, shifts: [shift(5, 2, 0, [true, false])] })).toBeNull();
    expect(turnoutWords({ held: true, shifts: [shift(5, 2, 0, [null, null])] })).toBeNull();
  });
});

describe('who signed up, as CSV', () => {
  const person = (name: string, credited: boolean | null) => ({
    name,
    username: name.toLowerCase(),
    credited,
  });
  const sheet = {
    heldOn: '2026-12-30',
    shifts: [
      {
        label: 'Sorting tins',
        startsAt: '09:00',
        endsAt: '12:00',
        hours: 3,
        people: [person('Ada', true), person('Bo', false)],
      },
      { label: 'Any time', startsAt: null, endsAt: null, hours: 1.5, people: [person('Cy', true)] },
    ],
  };

  test('a row a person a shift, hours as a number, credited in words', () => {
    expect(sheetCsv(sheet, 'en').split('\r\n')).toEqual([
      'Name,Username,Shift,Day,Starts,Ends,Hours,Credited',
      'Ada,ada,Sorting tins,2026-12-30,09:00,12:00,3,Yes',
      'Bo,bo,Sorting tins,2026-12-30,09:00,12:00,3,No',
      'Cy,cy,Any time,2026-12-30,,,1.5,Yes',
      '',
    ]);
    expect(sheetCsv(sheet, 'es').split('\r\n')[1]).toBe(
      'Ada,ada,Sorting tins,2026-12-30,09:00,12:00,3,Sí',
    );
  });

  test('offered only to those who see credits, and only with someone on it; a formula kept as text', () => {
    expect(sheetCsvReady(sheet)).toBe(true);
    const member = {
      ...sheet,
      shifts: sheet.shifts.map((shift) => ({
        ...shift,
        people: shift.people.map((one) => ({ ...one, credited: null })),
      })),
    };
    expect(sheetCsvReady(member)).toBe(false);
    expect(sheetCsvReady({ ...sheet, shifts: [{ ...sheet.shifts[0]!, people: [] }] })).toBe(false);
    const sly = {
      ...sheet,
      shifts: [{ ...sheet.shifts[0]!, people: [person('=HYPERLINK(1)', true)] }],
    };
    expect(sheetCsv(sly, 'en').split('\r\n')[1]?.startsWith("'=HYPERLINK(1)")).toBe(true);
    expect(sheetCsvName('Food bank morning', '2026-12-30')).toBe(
      'signups-food-bank-morning-2026-12-30.csv',
    );
  });
});

describe('a sheet copied for next time', () => {
  test('a week on, or the first same weekday from today', () => {
    expect(nextWeekOn('2026-12-30', '2026-12-30')).toBe('2027-01-06');
    expect(nextWeekOn('2026-12-02', '2026-12-30')).toBe('2026-12-30');
    expect(nextWeekOn('2026-12-01', '2026-12-30')).toBe('2027-01-05');
  });

  test('the same title, place, note and shifts, with no shift kept by its id', () => {
    const sheet = {
      title: 'Food bank morning',
      heldOn: '2026-12-30',
      place: 'St Mary’s hall',
      note: 'Bring gloves',
      shifts: [
        { id: 'a', label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 4, hours: 3 },
        { id: 'b', label: 'Any time', startsAt: null, endsAt: null, spots: 2, hours: 1.5 },
      ],
    } as unknown as Parameters<typeof copyDraft>[0];
    const draft = copyDraft(sheet, '2026-12-30');
    expect(draft).toMatchObject({
      title: 'Food bank morning',
      heldOn: '2027-01-06',
      place: 'St Mary’s hall',
      note: 'Bring gloves',
    });
    expect(draft.shifts).toEqual([
      {
        key: 'copy-0',
        label: 'Sorting tins',
        startsAt: '09:00',
        endsAt: '12:00',
        spots: '4',
        hours: '3',
      },
      { key: 'copy-1', label: 'Any time', startsAt: '', endsAt: '', spots: '2', hours: '1.5' },
    ]);
  });
});
