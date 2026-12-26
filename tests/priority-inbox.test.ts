import { describe, expect, test } from 'bun:test';
import { NOTIFICATION_KINDS } from '@robis/shared';
import {
  PRIORITY_REASONS,
  priorityGlance,
  type Rankable,
  rankPriority,
  whyPriority,
} from '@robis/web/lib/priority-inbox.ts';

/**
 * The Priority inbox: what needs you, most pressing first, each entry with
 * the few words that say why it is there; quieter news stays in Other.
 */

const TODAY = '2026-12-14';

let made = 0;
/** An entry, unread and made at noon today unless told otherwise. */
function entry(kind: string, extra: Partial<Rankable> = {}): Rankable {
  made++;
  return {
    id: `n${String(made).padStart(3, '0')}`,
    kind,
    readAt: null,
    createdAt: '2026-12-14T12:00:00Z',
    snoozedUntil: null,
    payload: {},
    issue: null,
    ...extra,
  };
}

const open = (priority = 'NONE', blocking = 0) => ({ open: true, blocking, priority });
const label = (item: Rankable) => whyPriority(item, TODAY)?.label ?? null;
const reason = (item: Rankable) => whyPriority(item, TODAY)?.reason ?? null;

describe('why an entry is in Priority', () => {
  test('each kind that asks something of you says so in a few words', () => {
    expect(label(entry('mention'))).toBe('Mentioned you');
    expect(label(entry('assignment', { issue: open() }))).toBe('Assigned to you');
    expect(label(entry('triage_arrival', { issue: open() }))).toBe('Waits for your call');
    expect(label(entry('invitation'))).toBe('Invited you');
    expect(label(entry('reminder'))).toBe('You asked to be reminded');
  });

  test('an ask from chat says it was asked of you, and is loud once its day comes', () => {
    expect(label(entry('ask'))).toBe('Asked you');
    expect(label(entry('ask', { payload: { dueOn: '2026-12-18' } }))).toBe('Asked you');
    expect(label(entry('ask', { payload: { dueOn: TODAY } }))).toBe('Asked of you, due today');
    expect(reason(entry('ask', { payload: { dueOn: '2026-12-10' } }))).toBe('overdue');
    // Ranked just after a mention: both are a person waiting on you.
    const ranked = rankPriority(
      [entry('assignment', { issue: open() }), entry('ask'), entry('mention')],
      TODAY,
    );
    expect(ranked.map((item) => item.kind)).toEqual(['mention', 'ask', 'assignment']);
  });

  test('an issue due says when, as it is read today', () => {
    const due = (dueOn: string) => entry('issue_due', { payload: { dueOn }, issue: open() });
    expect(label(due('2026-12-13'))).toBe('Overdue');
    expect(label(due('2026-12-14'))).toBe('Due today');
    expect(label(due('2026-12-15'))).toBe('Due tomorrow');
    expect(label(due('2026-12-20'))).toBe('Due soon');
    expect(reason(due('2026-12-13'))).toBe('overdue');
    expect(reason(due('2026-12-14'))).toBe('due_today');
  });

  test('an older due note with no day is tomorrow, as it always said', () => {
    expect(label(entry('issue_due'))).toBe('Due tomorrow');
  });

  test('a release and a cycle say what is due, and a cycle already over leaves Priority', () => {
    expect(label(entry('release_due', { payload: { dueOn: '2026-12-10' } }))).toBe(
      'Release overdue',
    );
    expect(label(entry('release_due', { payload: { dueOn: TODAY } }))).toBe('Release due today');
    expect(label(entry('cycle_ending', { payload: { endsOn: TODAY } }))).toBe('Cycle ends today');
    expect(label(entry('cycle_ending', { payload: { endsOn: '2026-12-15' } }))).toBe(
      'Cycle ends tomorrow',
    );
    expect(whyPriority(entry('cycle_ending', { payload: { endsOn: '2026-12-12' } }), TODAY)).toBe(
      null,
    );
  });

  test('a meeting says how it changed', () => {
    expect(label(entry('meeting', { payload: { change: 'moved' } }))).toBe('Meeting moved');
    expect(label(entry('meeting', { payload: { change: 'canceled' } }))).toBe('Meeting called off');
    expect(label(entry('meeting', { payload: { change: 'changed' } }))).toBe('Meeting changed');
    expect(label(entry('meeting'))).toBe('Meeting changed');
  });

  test('quieter news (comments, replies, suggestions, a kind not yet named) has no reason', () => {
    for (const kind of [
      'issue_comment',
      'space_reply',
      'space_answer',
      'space_duplicate',
      'story_reply',
      'nudge',
      'triage_outcome',
      'issue_blocked',
      'board_issue',
      'export',
      'something_new',
    ]) {
      expect(whyPriority(entry(kind), TODAY)).toBe(null);
    }
  });

  test('every kind is either quiet or has a reason that ranks', () => {
    for (const kind of NOTIFICATION_KINDS) {
      const why = whyPriority(entry(kind, { issue: open() }), TODAY);
      if (why) expect(PRIORITY_REASONS).toContain(why.reason);
    }
  });

  test('work of yours done or called off since asks nothing more', () => {
    const closed = { open: false, blocking: 0, priority: 'URGENT' };
    expect(whyPriority(entry('assignment', { issue: closed }), TODAY)).toBe(null);
    expect(
      whyPriority(entry('issue_due', { payload: { dueOn: '2026-12-01' }, issue: closed }), TODAY),
    ).toBe(null);
    expect(whyPriority(entry('triage_arrival', { issue: closed }), TODAY)).toBe(null);
    // Being named still asks you to read it, done or not.
    expect(label(entry('mention', { issue: closed }))).toBe('Mentioned you, urgent');
  });

  test('an urgent or high issue says so; a calmer one says nothing more', () => {
    expect(label(entry('assignment', { issue: open('URGENT') }))).toBe('Assigned to you, urgent');
    expect(label(entry('assignment', { issue: open('HIGH') }))).toBe(
      'Assigned to you, high priority',
    );
    expect(label(entry('assignment', { issue: open('LOW') }))).toBe('Assigned to you');
  });

  test('an issue of yours no longer blocked is ready to start, until it is done', () => {
    const freed = entry('issue_unblocked', { issue: open('HIGH') });
    expect(label(freed)).toBe('Ready to start, high priority');
    expect(reason(freed)).toBe('ready');
    expect(whyPriority(freed, TODAY)?.tone).toBe('calm');
    // Done or called off since: it asks nothing more.
    expect(
      whyPriority(entry('issue_unblocked', { issue: { ...open(), open: false } }), TODAY),
    ).toBe(null);
    // Others waiting on it now come first in what it says.
    expect(label(entry('issue_unblocked', { issue: open('NONE', 2) }))).toBe(
      'Holding up 2 issues, ready to start',
    );
  });

  test('your issue holding others up comes first in what it says, and how many', () => {
    const one = entry('assignment', { issue: open('NONE', 1) });
    const three = entry('assignment', { issue: open('URGENT', 3) });
    expect(label(one)).toBe('Holding up 1 issue, assigned to you');
    expect(reason(one)).toBe('blocking');
    expect(label(three)).toBe('Holding up 3 issues, assigned to you, urgent');
    expect(whyPriority(three, TODAY)?.tone).toBe('now');
  });

  test('something more pressing keeps its reason, holding others up added', () => {
    const overdue = entry('issue_due', {
      payload: { dueOn: '2026-12-01' },
      issue: open('NONE', 2),
    });
    expect(reason(overdue)).toBe('overdue');
    expect(label(overdue)).toBe('Overdue, holding up 2 issues');
    expect(whyPriority(overdue, TODAY)?.tone).toBe('overdue');
    const today = entry('issue_due', { payload: { dueOn: TODAY }, issue: open('NONE', 1) });
    expect(label(today)).toBe('Due today, holding up 1 issue');
  });

  test('a mention of an issue that holds others up is still only a mention', () => {
    const named = entry('mention', { issue: open('NONE', 4) });
    expect(reason(named)).toBe('mentioned');
    expect(label(named)).toBe('Mentioned you');
  });

  test('tones: overdue is loud, today and holding up are now, the rest calm', () => {
    expect(whyPriority(entry('issue_due', { payload: { dueOn: TODAY } }), TODAY)?.tone).toBe('now');
    expect(whyPriority(entry('mention'), TODAY)?.tone).toBe('calm');
    expect(whyPriority(entry('issue_due', { payload: { dueOn: '2026-12-15' } }), TODAY)?.tone).toBe(
      'calm',
    );
  });
});

describe('the order of Priority', () => {
  const ids = (items: readonly Rankable[]) => rankPriority(items, TODAY).map((item) => item.id);

  test('most pressing first: overdue, due today, holding up, mentions, then the rest', () => {
    const soon = entry('issue_due', { payload: { dueOn: '2026-12-19' }, issue: open() });
    const meeting = entry('meeting', { payload: { change: 'moved' } });
    const assigned = entry('assignment', { issue: open() });
    const mention = entry('mention');
    const holding = entry('assignment', { issue: open('NONE', 1) });
    const today = entry('issue_due', { payload: { dueOn: TODAY }, issue: open() });
    const overdue = entry('issue_due', { payload: { dueOn: '2026-12-11' }, issue: open() });
    const tomorrow = entry('cycle_ending', { payload: { endsOn: '2026-12-15' } });
    const call = entry('triage_arrival', { issue: open() });
    const invited = entry('invitation');
    const reminder = entry('reminder');
    expect(
      ids([
        soon,
        meeting,
        assigned,
        mention,
        holding,
        today,
        overdue,
        tomorrow,
        call,
        invited,
        reminder,
      ]),
    ).toEqual([
      overdue.id,
      today.id,
      holding.id,
      mention.id,
      reminder.id,
      call.id,
      assigned.id,
      invited.id,
      meeting.id,
      tomorrow.id,
      soon.id,
    ]);
  });

  test('holding up more issues comes first', () => {
    const two = entry('assignment', { issue: open('NONE', 2) });
    const five = entry('assignment', { issue: open('NONE', 5) });
    expect(ids([two, five])).toEqual([five.id, two.id]);
  });

  test('for the same reason, the more urgent issue comes first', () => {
    const low = entry('assignment', { issue: open('LOW') });
    const urgent = entry('assignment', { issue: open('URGENT') });
    const none = entry('assignment', { issue: open() });
    const high = entry('assignment', { issue: open('HIGH') });
    expect(ids([low, urgent, none, high])).toEqual([urgent.id, high.id, low.id, none.id]);
  });

  test('then unread before read, though the read one is newer', () => {
    const read = entry('mention', {
      readAt: '2026-12-14T13:00:00Z',
      createdAt: '2026-12-14T12:30:00Z',
    });
    const unread = entry('mention', { createdAt: '2026-12-14T08:00:00Z' });
    expect(ids([read, unread])).toEqual([unread.id, read.id]);
  });

  test('then newest first, one back from a snooze counted from when it came back', () => {
    const older = entry('mention', { createdAt: '2026-12-13T09:00:00Z' });
    const newer = entry('mention', { createdAt: '2026-12-14T09:00:00Z' });
    const back = entry('mention', {
      createdAt: '2026-12-01T09:00:00Z',
      snoozedUntil: '2026-12-14T10:00:00Z',
    });
    expect(ids([older, newer, back])).toEqual([back.id, newer.id, older.id]);
  });

  test('a full tie is settled by id, so the order never wobbles', () => {
    const a = { ...entry('mention'), id: 'a' };
    const b = { ...entry('mention'), id: 'b' };
    expect(ids([b, a])).toEqual(['a', 'b']);
    expect(ids([a, b])).toEqual(['a', 'b']);
  });

  test('entries with no reason are left out, and the input is left as it was', () => {
    const comment = entry('issue_comment');
    const mention = entry('mention');
    const due = entry('issue_due', { payload: { dueOn: TODAY } });
    const items = [comment, mention, due];
    expect(ids(items)).toEqual([due.id, mention.id]);
    expect(items.map((item) => item.id)).toEqual([comment.id, mention.id, due.id]);
  });

  test('nothing in, nothing out', () => {
    expect(rankPriority([], TODAY)).toEqual([]);
    expect(rankPriority([entry('nudge'), entry('space_reply')], TODAY)).toEqual([]);
  });
});

describe('the glance above the list', () => {
  test('counts what is overdue, due today and holding others up', () => {
    const items = [
      entry('issue_due', { payload: { dueOn: '2026-12-10' }, issue: open() }),
      entry('release_due', { payload: { dueOn: '2026-12-12' } }),
      entry('issue_due', { payload: { dueOn: TODAY }, issue: open() }),
      entry('assignment', { issue: open('NONE', 1) }),
      entry('mention'),
    ];
    expect(priorityGlance(items, TODAY)).toBe('2 overdue, 1 due today, 1 holding others up');
  });

  test('says only what there is', () => {
    expect(priorityGlance([entry('issue_due', { payload: { dueOn: TODAY } })], TODAY)).toBe(
      '1 due today',
    );
  });

  test('is nothing when nothing is pressing, or nothing is there', () => {
    expect(priorityGlance([entry('mention'), entry('assignment')], TODAY)).toBe(null);
    expect(priorityGlance([], TODAY)).toBe(null);
  });
});

describe('why an entry is in Priority, in Spanish', () => {
  test('reads in Spanish, others waiting and the issue’s priority included', () => {
    const item = {
      id: 'a',
      kind: 'issue_due',
      readAt: null,
      createdAt: '2026-12-20T09:00:00Z',
      payload: { dueOn: '2026-12-23' },
      issue: { open: true, blocking: 2, priority: 'URGENT' },
    };
    expect(whyPriority(item, '2026-12-23', Date.parse('2026-12-23T09:00:00Z'), 'es')?.label).toBe(
      'Vence hoy, frena 2 tareas, urgente',
    );
    expect(whyPriority(item, '2026-12-23', Date.parse('2026-12-23T09:00:00Z'))?.label).toBe(
      'Due today, holding up 2 issues, urgent',
    );
  });
});
