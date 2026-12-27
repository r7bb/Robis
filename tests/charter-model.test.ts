import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  AGENT_WITHHELD,
  agentCan,
  agreementIsCurrent,
  CHARTER_VERSION_PATTERN,
  can,
  charterStanding,
  charterTally,
  charterVersion,
  charterWords,
  mayAgreeToCharter,
  NOTIFICATION_KINDS,
} from '@robis/shared';
import {
  charterTemplate,
  readCharter,
  titleNamesCharter,
} from '@robis/web/features/charter/charter-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';

/**
 * The team charter (D4), without a database: the version of its words,
 * whether an agreement still counts, who is asked, the bar's reading of
 * who stands where, the ready made template, and how its notices and
 * trail entries read.
 */

describe('the version of a charter’s words', () => {
  test('is SHA-256 of the words as lowercase hex, the same each time', async () => {
    const version = await charterVersion('# Team charter\n\nWe meet on Mondays.');
    expect(version).toMatch(CHARTER_VERSION_PATTERN);
    expect(await charterVersion('# Team charter\n\nWe meet on Mondays.')).toBe(version);
    // The empty charter has the well known digest of nothing.
    expect(await charterVersion('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  test('changes when a word changes', async () => {
    expect(await charterVersion('We meet on Mondays.')).not.toBe(
      await charterVersion('We meet on Tuesdays.'),
    );
  });

  test('ignores what nobody can see: line endings, spaces at line ends, blank lines at the end', async () => {
    const plain = await charterVersion('Roles\nAna leads');
    expect(await charterVersion('Roles  \r\nAna leads\n\n\n')).toBe(plain);
    expect(charterWords('Roles \t\nAna leads \n')).toBe('Roles\nAna leads');
    // A space inside a line is a change people can see.
    expect(await charterVersion('Roles\nAna  leads')).not.toBe(plain);
  });
});

describe('whether an agreement counts', () => {
  const now = 'a'.repeat(64);
  const before = 'b'.repeat(64);

  test('only for the words it agreed to', () => {
    expect(charterStanding(now, now)).toBe('agreed');
    expect(charterStanding(before, now)).toBe('changed');
    expect(charterStanding(null, now)).toBe('not_yet');
    expect(charterStanding(undefined, now)).toBe('not_yet');
    expect(agreementIsCurrent(now, now)).toBe(true);
    expect(agreementIsCurrent(before, now)).toBe(false);
    expect(agreementIsCurrent(null, now)).toBe(false);
  });

  test('a change of words leaves everyone who agreed before to agree again', () => {
    const people = [{ agreedVersion: now }, { agreedVersion: now }, { agreedVersion: null }];
    expect(charterTally(people, now)).toEqual({ agreed: 2, asked: 3 });
    expect(charterTally(people, before)).toEqual({ agreed: 0, asked: 3 });
  });
});

describe('who is asked to agree', () => {
  test('people in the team, not guests and never agents', () => {
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      expect(mayAgreeToCharter(role, 'human')).toBe(true);
      expect(mayAgreeToCharter(role, 'agent')).toBe(false);
    }
    expect(mayAgreeToCharter('GUEST', 'human')).toBe(false);
    expect(can('GUEST', 'charter:agree')).toBe(false);
    expect(AGENT_WITHHELD).toContain('charter:agree');
    expect(agentCan('MEMBER', 'charter:agree')).toBe(false);
  });

  test('the charter is a notification kind of its own, to turn off like any other', () => {
    expect(NOTIFICATION_KINDS).toContain('charter');
  });
});

describe('the charter bar’s reading', () => {
  const v1 = '1'.repeat(64);
  const v2 = '2'.repeat(64);
  const people = [
    { userId: 'ana', name: 'Ana', agreedAt: '2026-12-20T10:00:00Z', agreedVersion: v1 },
    { userId: 'bo', name: 'Bo', agreedAt: '2026-12-21T10:00:00Z', agreedVersion: v2 },
    { userId: 'cy', name: 'Cy', agreedAt: null, agreedVersion: null },
  ];

  test('splits the team into agreed and not yet, marking those whose words changed', () => {
    const reading = readCharter(people, v2, 'ana');
    expect(reading.agreed.map((p) => p.userId)).toEqual(['bo']);
    expect(reading.waiting.map((p) => [p.userId, p.changed])).toEqual([
      ['ana', true],
      ['cy', false],
    ]);
    expect(reading.mine).toBe('changed');
    expect(reading.myAgreedAt).toBe('2026-12-20T10:00:00Z');
  });

  test('a reader not asked (a guest) has no standing', () => {
    expect(readCharter(people, v1, 'guest').mine).toBeNull();
    expect(readCharter(people, v1, null).mine).toBeNull();
  });
});

describe('the ready made Team charter template', () => {
  test('has the four sections as headings, in English and Spanish', () => {
    const en = charterTemplate('en');
    expect(en.name).toBe('Team charter');
    for (const heading of [
      '## Roles',
      '## How often we meet',
      '## How we make decisions',
      '## When someone misses a deadline',
    ]) {
      expect(en.content).toContain(heading);
    }
    const es = charterTemplate('es');
    expect(es.name).toBe('Carta del equipo');
    expect(es.content.match(/^## /gm)).toHaveLength(4);
    expect(es.content).toContain('## Cuando alguien incumple un plazo');
  });

  test('does not open with its name as a heading, which the title already shows', () => {
    for (const locale of ['en', 'es'] as const) {
      const { name, content } = charterTemplate(locale);
      expect(content).not.toMatch(/^# /m);
      expect(content).not.toContain(name);
    }
  });

  test('is plain words: no dashes, and curly apostrophes', () => {
    for (const locale of ['en', 'es'] as const) {
      const { name, description, content } = charterTemplate(locale);
      const words = `${name}\n${description}\n${content.replaceAll('\n- \n', '\n')}`;
      expect(words).not.toMatch(/[–—]/);
      expect(words).not.toContain("'");
    }
  });
});

describe('the Team charter mark beside the title', () => {
  test('is left out when the title already names the charter, in either language', () => {
    expect(titleNamesCharter('Team charter')).toBe(true);
    expect(titleNamesCharter('  team Charter ')).toBe(true);
    expect(titleNamesCharter('Carta del equipo')).toBe(true);
  });

  test('stays when the title says something else, or is not loaded yet', () => {
    expect(titleNamesCharter('Ground rules')).toBe(false);
    expect(titleNamesCharter('Team charter 2027')).toBe(false);
    expect(titleNamesCharter('')).toBe(false);
    expect(titleNamesCharter(undefined)).toBe(false);
  });
});

describe('how a charter notice and its trail read', () => {
  const chosen = {
    kind: 'charter',
    workspaceId: 'w1',
    actorName: 'Ana',
    payload: { documentId: 'd1', title: 'Ground rules', change: 'chosen' },
  };
  const changed = { ...chosen, actorName: null, payload: { ...chosen.payload, change: 'changed' } };

  test('in the inbox: who asked, or that the words changed; both open the charter', () => {
    expect(describeNotification(chosen)).toMatchObject({
      actor: 'Ana',
      did: 'asks you to agree to the team charter',
      subject: 'Ground rules',
    });
    expect(describeNotification(changed)).toMatchObject({
      actor: 'The team charter changed:',
      subject: 'Ground rules',
      body: 'Read it again, and agree if you still do.',
    });
    expect(notificationHref(changed)).toBe('/workspaces/w1/documents/d1');
  });

  test('by email', () => {
    expect(
      notificationLine({
        kind: 'charter',
        actor: 'Ana',
        title: 'Ground rules',
        change: 'chosen',
        link: '',
      }),
    ).toBe('Ana made Ground rules the team charter, and asks you to agree to it');
    expect(
      notificationLine({
        kind: 'charter',
        actor: null,
        title: 'Ground rules',
        change: 'changed',
        link: '',
      }),
    ).toBe('Your team charter changed: Ground rules. Read it again, and agree if you still do');
  });

  test('in the trail', () => {
    expect(describeEvent('charter.chosen', { title: 'Ground rules' })).toBe(
      'made Ground rules the team charter',
    );
    expect(describeEvent('charter.agreed', {})).toBe('agreed to the team charter');
    expect(describeEvent('charter.agreed', { again: true })).toBe(
      'agreed again to the team charter, as it reads now',
    );
    expect(describeEvent('charter.cleared', {})).toBe(
      'stopped using a document as the team charter',
    );
  });
});
