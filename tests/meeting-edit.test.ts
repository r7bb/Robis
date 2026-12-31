import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  changesFrom,
  draftOf,
  fromMeetingInput,
  mayEditMeeting,
  mayManageMeeting,
  startMoved,
  toMeetingInput,
} from '@robis/web/features/meetings/edit-meeting-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * Editing a meeting from its card: who is offered Edit (the same people
 * the API lets change it), the start shown in the editor's own clock and
 * read back to the same instant, only what changed sent, and the copy.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

const ORGANISER = '00000000-0000-4000-8000-000000000001';
const SOMEONE = '00000000-0000-4000-8000-000000000002';
const NOW = new Date('2027-03-10T12:00:00.000Z');

const meeting = {
  organizerId: ORGANISER,
  canceledAt: null as string | null,
  nextStartsAt: '2027-03-14T18:30:00.000Z',
  durationMinutes: 30,
};

describe('who may edit a meeting', () => {
  test('its organiser, with a member’s role', () => {
    expect(mayEditMeeting(meeting, ORGANISER, 'MEMBER', NOW)).toBe(true);
  });

  test('an owner or an admin, anyone’s', () => {
    expect(mayEditMeeting(meeting, SOMEONE, 'OWNER', NOW)).toBe(true);
    expect(mayEditMeeting(meeting, SOMEONE, 'ADMIN', NOW)).toBe(true);
  });

  test('not another member, nor a guest, even one who organised it', () => {
    expect(mayEditMeeting(meeting, SOMEONE, 'MEMBER', NOW)).toBe(false);
    expect(mayEditMeeting(meeting, SOMEONE, 'GUEST', NOW)).toBe(false);
    expect(mayEditMeeting(meeting, ORGANISER, 'GUEST', NOW)).toBe(false);
  });

  test('an agent only as its role allows: a member agent not another’s meeting, a guest agent none', () => {
    expect(mayEditMeeting(meeting, SOMEONE, 'MEMBER', NOW)).toBe(false);
    expect(mayEditMeeting({ ...meeting, organizerId: SOMEONE }, SOMEONE, 'GUEST', NOW)).toBe(false);
  });

  test('a meeting whose organiser has gone is an owner’s or admin’s alone, never a signed-out reader’s', () => {
    const orphan = { ...meeting, organizerId: null };
    expect(mayManageMeeting(orphan, null, 'MEMBER')).toBe(false);
    expect(mayManageMeeting(orphan, SOMEONE, 'MEMBER')).toBe(false);
    expect(mayManageMeeting(orphan, SOMEONE, 'ADMIN')).toBe(true);
  });

  test('never a cancelled meeting', () => {
    const called = { ...meeting, canceledAt: '2027-03-09T00:00:00.000Z' };
    expect(mayEditMeeting(called, ORGANISER, 'MEMBER', NOW)).toBe(false);
    expect(mayEditMeeting(called, SOMEONE, 'OWNER', NOW)).toBe(false);
  });

  test('never one already over; one under way still', () => {
    const during = new Date('2027-03-14T18:45:00.000Z');
    const after = new Date('2027-03-14T19:00:00.000Z');
    expect(mayEditMeeting(meeting, ORGANISER, 'MEMBER', during)).toBe(true);
    expect(mayEditMeeting(meeting, ORGANISER, 'MEMBER', after)).toBe(false);
    expect(mayEditMeeting(meeting, SOMEONE, 'ADMIN', after)).toBe(false);
  });
});

// The zone is set per test below, and put back after them all.
let zoneBefore: string | undefined;
beforeAll(() => {
  zoneBefore = process.env.TZ;
});
afterAll(() => {
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe('the start in the editor’s own clock', () => {
  test('New York on the day its clocks go forward: shown in local time, read back to the same instant', () => {
    process.env.TZ = 'America/New_York';
    expect(toMeetingInput('2027-03-14T18:30:00.000Z')).toBe('2027-03-14T14:30');
    expect(fromMeetingInput('2027-03-14T14:30')).toBe('2027-03-14T18:30:00.000Z');
    expect(toMeetingInput('2027-03-13T18:30:00.000Z')).toBe('2027-03-13T13:30');
  });

  test('Kolkata, half an hour off the hour, and UTC, round trip', () => {
    for (const zone of ['Asia/Kolkata', 'UTC']) {
      process.env.TZ = zone;
      const iso = '2027-01-05T09:15:00.000Z';
      expect(fromMeetingInput(toMeetingInput(iso))).toBe(iso);
    }
    process.env.TZ = 'Asia/Kolkata';
    expect(toMeetingInput('2027-01-05T09:15:00.000Z')).toBe('2027-01-05T14:45');
  });
});

describe('only what changed is sent', () => {
  const stored = {
    title: 'Board meeting',
    startsAt: '2027-03-14T18:30:00.000Z',
    durationMinutes: 60,
    joinUrl: 'https://meet.example.org/board' as string | null,
  };

  test('nothing changed sends nothing; the title read back with spaces around it is the same', () => {
    const draft = draftOf(stored);
    expect(changesFrom(stored, draft)).toEqual({});
    expect(changesFrom(stored, { ...draft, title: '  Board meeting ' })).toEqual({});
  });

  test('a new title alone', () => {
    expect(changesFrom(stored, { ...draftOf(stored), title: ' AGM ' })).toEqual({ title: 'AGM' });
  });

  test('a new start alone, as the instant it names, and the start counts as moved', () => {
    process.env.TZ = 'UTC';
    const draft = { ...draftOf(stored), startsAt: '2027-03-15T10:00' };
    expect(changesFrom(stored, draft)).toEqual({ startsAt: '2027-03-15T10:00:00.000Z' });
    expect(startMoved(stored, draft)).toBe(true);
    expect(startMoved(stored, draftOf(stored))).toBe(false);
  });

  test('a stored start with seconds is not sent back unless changed', () => {
    const odd = { ...stored, startsAt: '2027-03-14T18:30:42.000Z' };
    expect(changesFrom(odd, draftOf(odd))).toEqual({});
    expect(startMoved(odd, draftOf(odd))).toBe(false);
  });

  test('a new length, and a link cleared to none or changed', () => {
    const draft = draftOf(stored);
    expect(changesFrom(stored, { ...draft, durationMinutes: 90 })).toEqual({
      durationMinutes: 90,
    });
    expect(changesFrom(stored, { ...draft, joinUrl: '  ' })).toEqual({ joinUrl: null });
    expect(changesFrom(stored, { ...draft, joinUrl: ' https://meet.example.org/x ' })).toEqual({
      joinUrl: 'https://meet.example.org/x',
    });
    expect(changesFrom({ ...stored, joinUrl: null }, { ...draft, joinUrl: '' })).toEqual({});
  });

  test('the draft starts from the meeting, a missing link as empty', () => {
    process.env.TZ = 'UTC';
    expect(draftOf({ ...stored, joinUrl: null })).toEqual({
      title: 'Board meeting',
      startsAt: '2027-03-14T18:30',
      durationMinutes: 60,
      joinUrl: '',
    });
  });
});

const KEYS = [
  'meeting.edit',
  'meeting.editFor',
  'meeting.editHeading',
  'meeting.editLead',
  'meeting.editRepeats',
  'meeting.editSave',
  'meeting.editSaving',
  'meeting.editFailed',
  'meeting.updated',
] as const;

describe('the copy', () => {
  test('every key in English and Spanish, never empty, with no long dashes', () => {
    for (const messages of [en, es]) {
      for (const key of KEYS) {
        expect(messages[key]).toBeString();
        expect(messages[key].trim()).not.toBe('');
        expect(messages[key]).not.toMatch(/[\u2013\u2014]/);
      }
    }
  });

  test('says it plainly in British English', () => {
    expect(en['meeting.edit']).toBe('Edit');
    expect(en['meeting.updated']).toBe('Meeting updated');
    expect(en['meeting.editFailed']).toBe(
      'The meeting could not be changed. Try again in a moment.',
    );
  });

  test('the Edit button’s name begins with its visible words', () => {
    for (const messages of [en, es]) {
      expect(messages['meeting.editFor']).toStartWith(messages['meeting.edit']);
    }
  });
});

describe('on the card', () => {
  const panel = read('features/meetings/meetings-panel.tsx');
  const edit = read('features/meetings/edit-meeting.tsx');
  const schedule = read('features/meetings/schedule-dialog.tsx');

  test('Edit is offered only to whoever may edit it, by the shared rule', () => {
    expect(panel).toContain('mayEditMeeting(');
    expect(panel).toContain('<EditMeeting');
  });

  test('the Edit button is at least 24px and named with the meeting', () => {
    expect(edit).toContain('min-h-6');
    expect(edit).toContain("t('meeting.editFor'");
  });

  test('reads changes against the meeting as it opened, names it, and holds Cancel while saving', () => {
    expect(edit).toContain('useState(meeting)');
    expect(edit).toContain('changesFrom(base, draft)');
    expect(edit).toContain('{base.title}');
    expect(edit).toContain('disabled={saving}');
  });

  test('says a weekly meeting’s new start moves the whole series', () => {
    expect(edit).toContain("t('meeting.editRepeats')");
    expect(en['meeting.editRepeats']).toContain('whole series');
  });

  test('says it was updated in a status, and shows a failure inline', () => {
    expect(edit).toContain('role="status"');
    expect(edit).toContain("t('meeting.updated')");
    expect(edit).toContain('<InlineError>');
  });

  test('the edit and schedule dialogs share their fields, and the edit warns of short notice only for a new start', () => {
    for (const source of [edit, schedule]) {
      expect(source).toContain('<TitleField');
      expect(source).toContain('<WhenFields');
      expect(source).toContain('<JoinLinkField');
    }
    expect(edit).toContain('startMoved(');
  });
});
