import { describe, expect, test } from 'bun:test';
import { resolutionCounts } from '@robis/shared';
import {
  closingBounds,
  countParts,
  defaultClosing,
} from '@robis/web/features/resolutions/resolution-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';

/**
 * Written resolutions on the page: the count line, the closing time the
 * form offers, the trail's words, the inbox's words and links, and the tab.
 */

describe('the count line', () => {
  test('names the agrees always and the rest only when there are any', () => {
    const counts = resolutionCounts('majority', [
      { answer: 'agree', declared: false },
      { answer: null, declared: false },
      { answer: null, declared: true },
    ]);
    expect(countParts(counts)).toEqual([
      { key: 'resolutions.count.agree', count: 1 },
      { key: 'resolutions.count.declared', count: 1 },
      { key: 'resolutions.count.waiting', count: 1 },
    ]);
  });

  test('shows no agree as a nought, so the line is never empty', () => {
    const counts = resolutionCounts('unanimous', [{ answer: null, declared: false }]);
    expect(countParts(counts)).toEqual([
      { key: 'resolutions.count.agree', count: 0 },
      { key: 'resolutions.count.waiting', count: 1 },
    ]);
  });
});

describe('the closing time', () => {
  test('starts a week on and is offered from an hour to 30 days ahead', () => {
    const now = new Date(2027, 0, 10, 9, 30);
    expect(defaultClosing(now)).toBe('2027-01-17T09:30');
    expect(closingBounds(now)).toEqual({ min: '2027-01-10T10:30', max: '2027-02-09T09:30' });
  });
});

describe('the words', () => {
  test('an answer in the trail names the seat and what it said', () => {
    expect(
      describeEvent('resolution.answered', {
        seat: 'Treasurer',
        answer: 'disagree',
        excerpt: 'Budget',
      }),
    ).toBe('disagreed with a written resolution as Treasurer · Budget');
    expect(describeEvent('resolution.lapsed', {}, 'es')).toBe(
      'registró una resolución escrita como caducada a su hora de cierre',
    );
  });

  test('an answer button’s name for a screen reader begins with the words on it', () => {
    for (const words of [en, es]) {
      expect(words['resolutions.answer.asSeat'].startsWith('{answer}')).toBe(true);
      expect(
        words['resolutions.declare.confirmLabel'].startsWith(words['resolutions.declare.confirm']),
      ).toBe(true);
    }
  });

  test('the copy records and claims nothing it cannot', () => {
    for (const [key, words] of Object.entries(en)) {
      if (!key.startsWith('resolutions.')) continue;
      expect([key, /legally|binding|compliant/i.test(words)]).toEqual([key, false]);
    }
  });
});

describe('the inbox', () => {
  const item = (change: string) => ({
    kind: 'meeting',
    workspaceId: 'ws-1',
    actorName: 'Ana',
    payload: { resolutionId: 'r-1', title: 'Approve the budget', change },
  });

  test('says who opened one for your seat, and how one ended in Robis’s own words', () => {
    expect(describeNotification(item('resolution_open'))).toMatchObject({
      actor: 'Ana',
      did: 'proposed the written resolution',
      subject: 'Approve the budget',
    });
    expect(describeNotification(item('resolution_lapsed'))).toMatchObject({
      actor: 'Written resolution lapsed',
      subject: 'Approve the budget',
    });
  });

  test('says in Robis’s own words that one closes within a day, in English and Spanish', () => {
    expect(describeNotification(item('resolution_closing'))).toMatchObject({
      actor: 'Written resolution closes within a day:',
      did: '',
      subject: 'Approve the budget',
    });
    expect(
      describeNotification(item('resolution_closing'), undefined, undefined, 'es'),
    ).toMatchObject({
      actor: 'La resolución escrita cierra en menos de un día:',
      subject: 'Approve the budget',
    });
    expect(notificationHref(item('resolution_closing'))).toBe(
      '/workspaces/ws-1/seats/resolutions#resolution-r-1',
    );
  });

  test('opens the resolution on its tab', () => {
    expect(notificationHref(item('resolution_open'))).toBe(
      '/workspaces/ws-1/seats/resolutions#resolution-r-1',
    );
  });
});

describe('the page', () => {
  test('Resolutions is a tab after Interests', () => {
    const paths = SEATS_TABS.map((tab) => tab.path);
    expect(paths[paths.indexOf('seats/interests') + 1]).toBe('seats/resolutions');
  });
});
