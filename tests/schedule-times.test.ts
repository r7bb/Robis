import { describe, expect, test } from 'bun:test';
import {
  localInputValue,
  scheduleChoices,
  sendsLine,
} from '@robis/web/features/chat/schedule-times.ts';

/** When to send a message later, and how that time reads. */
describe('schedule times', () => {
  const wednesday = new Date(2026, 11, 9, 14, 30);

  test('an hour from now, tomorrow at nine, and Monday at nine', () => {
    expect(scheduleChoices(wednesday)).toEqual([
      { label: 'In 1 hour', at: new Date(2026, 11, 9, 15, 30) },
      { label: 'Tomorrow at 9:00', at: new Date(2026, 11, 10, 9) },
      { label: 'Monday at 9:00', at: new Date(2026, 11, 14, 9) },
    ]);
  });

  test('on a Sunday, tomorrow is Monday, so Monday is not offered twice', () => {
    const labels = scheduleChoices(new Date(2026, 11, 13, 20)).map((c) => c.label);
    expect(labels).toEqual(['In 1 hour', 'Tomorrow at 9:00']);
  });

  test('on a Monday, Monday means next week', () => {
    const monday = scheduleChoices(new Date(2026, 11, 14, 10)).find((c) =>
      c.label.startsWith('Monday'),
    );
    expect(monday?.at).toEqual(new Date(2026, 11, 21, 9));
  });

  test('the same choices in Spanish', () => {
    expect(scheduleChoices(wednesday, 'es').map((c) => c.label)).toEqual([
      'En 1 hora',
      'Mañana a las 9:00',
      'El lunes a las 9:00',
    ]);
  });

  test('a moment as a datetime-local value on the local clock', () => {
    expect(localInputValue(new Date(2026, 0, 5, 7, 3))).toBe('2026-01-05T07:03');
  });

  test('how a scheduled time reads: today, tomorrow, or a later day', () => {
    expect(sendsLine(new Date(2026, 11, 9, 15, 30), wednesday, 'en-GB')).toBe(
      'Sends today at 15:30',
    );
    expect(sendsLine(new Date(2026, 11, 10, 9), wednesday, 'en-GB')).toBe(
      'Sends tomorrow at 09:00',
    );
    expect(sendsLine(new Date(2026, 11, 14, 9), wednesday, 'en-GB')).toBe(
      'Sends Mon 14 Dec at 09:00',
    );
  });
});

describe('a scheduled time in Spanish', () => {
  const wednesday = new Date(2026, 11, 9, 14, 30);

  test('today, tomorrow, or a later day', () => {
    expect(sendsLine(new Date(2026, 11, 9, 15, 30), wednesday, 'es-ES', 'es')).toBe(
      'Se envía hoy a las 15:30',
    );
    expect(sendsLine(new Date(2026, 11, 10, 9), wednesday, 'es-ES', 'es')).toBe(
      'Se envía mañana a las 09:00',
    );
    expect(sendsLine(new Date(2026, 11, 14, 9), wednesday, 'es-ES', 'es')).toMatch(
      /^Se envía el lun.* a las 09:00$/,
    );
  });
});
