import { describe, expect, test } from 'bun:test';
import { askChange, askRefusal, askState, closingAction, mayActOnAsk } from '@robis/shared';
import {
  askChoices,
  askDueWords,
  askMarkAction,
  askMarkWords,
  defaultAskee,
  needsYouAsks,
} from '@robis/web/features/asks/ask-model.ts';

/**
 * Asks from chat, decided without a server or a browser: where an ask
 * stands, who may close or open it, how its mark reads, who it goes to
 * unless picked, and what waits in Needs you.
 */

const ADA = 'ada';
const MIA = 'mia';
const BEN = 'ben';

const open = {
  askedById: ADA,
  askedByName: 'Ada',
  askedOfId: MIA,
  askedOfName: 'Mia',
  dueOn: null as string | null,
  state: 'open' as const,
  resolvedAt: null as string | null,
  resolvedById: null as string | null,
};
const answered = {
  ...open,
  state: 'answered' as const,
  resolvedAt: '2026-12-14T10:00:00Z',
  resolvedById: MIA,
};
const resolved = {
  ...open,
  state: 'resolved' as const,
  resolvedAt: '2026-12-14T10:00:00Z',
  resolvedById: ADA,
};

describe('where an ask stands', () => {
  test('open until closed; answered when the one asked closed it, resolved when the asker did', () => {
    expect(askState(open)).toBe('open');
    expect(askState(answered)).toBe('answered');
    expect(askState(resolved)).toBe('resolved');
  });

  test('closed by an account since gone reads as resolved', () => {
    expect(askState({ ...answered, resolvedById: null })).toBe('resolved');
  });
});

describe('who may do what', () => {
  test('the one asked answers, the asker resolves, nobody else closes it', () => {
    expect(mayActOnAsk(open, MIA, 'answer')).toBe(true);
    expect(mayActOnAsk(open, ADA, 'answer')).toBe(false);
    expect(mayActOnAsk(open, ADA, 'resolve')).toBe(true);
    expect(mayActOnAsk(open, MIA, 'resolve')).toBe(false);
    expect(mayActOnAsk(open, BEN, 'answer')).toBe(false);
    expect(mayActOnAsk(open, BEN, 'resolve')).toBe(false);
    expect(closingAction(open, MIA)).toBe('answer');
    expect(closingAction(open, ADA)).toBe('resolve');
    expect(closingAction(open, BEN)).toBeNull();
  });

  test('either of the two opens a closed one again; nobody reopens an open one', () => {
    expect(mayActOnAsk(answered, ADA, 'reopen')).toBe(true);
    expect(mayActOnAsk(resolved, MIA, 'reopen')).toBe(true);
    expect(mayActOnAsk(resolved, BEN, 'reopen')).toBe(false);
    expect(mayActOnAsk(open, ADA, 'reopen')).toBe(false);
    expect(closingAction(answered, MIA)).toBeNull();
  });

  test('once the asker’s account is gone, only the one asked may act', () => {
    const orphan = { ...open, askedById: null };
    expect(closingAction(orphan, MIA)).toBe('answer');
    expect(mayActOnAsk(orphan, ADA, 'resolve')).toBe(false);
  });

  test('closing or opening again: a change, the same again, or refused to anyone else', () => {
    expect(askChange(open, MIA, true)).toBe('change');
    expect(askChange(open, ADA, true)).toBe('change');
    expect(askChange(answered, MIA, true)).toBe('unchanged');
    expect(askChange(open, ADA, false)).toBe('unchanged');
    expect(askChange(resolved, MIA, false)).toBe('change');
    expect(askChange(open, BEN, true)).toBe('refused');
    expect(askChange(resolved, BEN, true)).toBe('refused');
  });

  test('a new ask is refused for yourself, or over one still open; a closed one is replaced', () => {
    expect(askRefusal({ askerId: ADA, askedOfId: ADA }, null)).toBe('self');
    expect(askRefusal({ askerId: ADA, askedOfId: BEN }, open)).toBe('already_asked');
    expect(askRefusal({ askerId: ADA, askedOfId: BEN }, answered)).toBeNull();
    expect(askRefusal({ askerId: ADA, askedOfId: BEN }, null)).toBeNull();
  });
});

describe('the mark beside the message', () => {
  const today = '2026-12-14'; // a Monday

  test('says who it is asked of and when it is needed by', () => {
    expect(askMarkWords(open, ADA, today)).toBe('Asked of Mia');
    expect(askMarkWords({ ...open, dueOn: '2026-12-18' }, ADA, today)).toBe(
      'Asked of Mia, due Fri',
    );
    expect(askMarkWords({ ...open, dueOn: today }, MIA, today)).toBe('Asked of you, due today');
  });

  test('names people by their first name', () => {
    const full = { ...open, askedOfName: 'Mia Lindqvist', askedByName: 'Ada Lovelace' };
    expect(askMarkWords(full, BEN, today)).toBe('Asked of Mia');
    expect(askMarkWords({ ...full, state: 'resolved', resolvedById: ADA }, BEN, today)).toBe(
      'Resolved by Ada',
    );
  });

  test('says who closed it, "you" for the reader', () => {
    expect(askMarkWords(answered, ADA, today)).toBe('Answered by Mia');
    expect(askMarkWords(answered, MIA, today)).toBe('Answered by you');
    expect(askMarkWords(resolved, MIA, today)).toBe('Resolved by Ada');
    expect(askMarkWords(resolved, ADA, today)).toBe('Resolved by you');
    expect(askMarkWords({ ...resolved, resolvedById: null }, MIA, today)).toBe('Resolved');
  });

  test('a due day reads near, then by weekday, then by date, and overdue once past', () => {
    expect(askDueWords('2026-12-14', today)).toEqual({ text: 'due today', late: false });
    expect(askDueWords('2026-12-15', today)).toEqual({ text: 'due tomorrow', late: false });
    expect(askDueWords('2026-12-17', today).text).toBe('due Thu');
    expect(askDueWords('2027-01-03', today).text).toBe('due 3 Jan');
    expect(askDueWords('2026-12-12', today)).toEqual({ text: 'overdue', late: true });
    expect(askDueWords('2026-12-14', today, 'es')).toEqual({ text: 'vence hoy', late: false });
    expect(askDueWords('2026-12-12', today, 'es')).toEqual({ text: 'vencida', late: true });
  });

  test('offers the reader what they may do: answer, resolve or reopen, or nothing', () => {
    expect(askMarkAction(open, MIA)).toEqual({
      action: 'answer',
      label: 'Mark answered',
      resolved: true,
    });
    expect(askMarkAction(open, ADA)).toEqual({
      action: 'resolve',
      label: 'Resolve',
      resolved: true,
    });
    expect(askMarkAction(answered, ADA)).toEqual({
      action: 'reopen',
      label: 'Reopen',
      resolved: false,
    });
    expect(askMarkAction(open, BEN)).toBeNull();
    expect(askMarkAction(open, null)).toBeNull();
  });
});

describe('who an ask goes to', () => {
  const members = [
    { userId: ADA, name: 'Ada Lovelace', username: 'ada' },
    { userId: MIA, name: 'Mia Wong', username: 'mia' },
    { userId: BEN, name: 'Ben Ito', username: 'ben' },
  ];

  test('the first member the message names, never the reader', () => {
    expect(defaultAskee('@mia can you check the deploy?', members, ADA)).toBe(MIA);
    expect(defaultAskee('@ada and @ben: thoughts?', members, ADA)).toBe(BEN);
    expect(defaultAskee('Anyone free?', members, ADA)).toBeNull();
    expect(defaultAskee('@nobody here?', members, ADA)).toBeNull();
  });

  test('anyone but the reader may be picked, by name', () => {
    expect(askChoices(members, ADA).map((m) => m.userId)).toEqual([BEN, MIA]);
  });
});

describe('Needs you', () => {
  const ask = (id: string, dueOn: string | null, createdAt: string, state = 'open' as const) => ({
    id,
    dueOn,
    createdAt,
    state,
  });

  test('what is due first, undated last, then the newest; closed ones gone', () => {
    const list = [
      ask('undated-old', null, '2026-12-10T09:00:00Z'),
      ask('friday', '2026-12-18', '2026-12-11T09:00:00Z'),
      ask('undated-new', null, '2026-12-13T09:00:00Z'),
      ask('overdue', '2026-12-12', '2026-12-09T09:00:00Z'),
      { ...ask('answered', '2026-12-11', '2026-12-09T09:00:00Z'), state: 'answered' as const },
    ];
    expect(needsYouAsks(list, new Set()).map((a) => a.id)).toEqual([
      'overdue',
      'friday',
      'undated-new',
      'undated-old',
    ]);
  });

  test('one just closed here leaves at once, before the list is read again', () => {
    const list = [ask('a', null, '2026-12-10T09:00:00Z'), ask('b', null, '2026-12-11T09:00:00Z')];
    expect(needsYouAsks(list, new Set(['b'])).map((a) => a.id)).toEqual(['a']);
  });
});
