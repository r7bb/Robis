import { describe, expect, test } from 'bun:test';
import {
  isOrgDateRule,
  LOCALES,
  ORG_DATE_LEAD_DAYS_MAX,
  ORG_DATE_NAME_MAX,
  ORG_DATE_NOTES_MAX,
  ORGANIZATION_TEMPLATES,
  organizationTemplate,
  SEAT_DESCRIPTION_MAX,
  SEAT_NAME_MAX,
  seatsAvailable,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import {
  maySetSection,
  sectionsFor,
  settingsPage,
  settingsSectionHref,
} from '@robis/web/lib/settings-pages.ts';

/**
 * Organization mode (O8) without a database: the switch decides whether
 * seats and all that hangs on them are offered, the two templates are
 * whole and plain in every language, and the trail and settings name it.
 */

describe('the switch', () => {
  test('seats and all that hangs on them are offered only in organization mode', () => {
    expect(seatsAvailable({ organizationMode: true })).toBe(true);
    expect(seatsAvailable({ organizationMode: false })).toBe(false);
  });

  test('an admin finds it on Features, after the reports', () => {
    const features = settingsPage('features');
    const ids = features.sections.map((section) => section.id);
    expect(ids).toContain('organization');
    expect(ids.indexOf('organization')).toBe(ids.indexOf('reports') + 1);
    expect(sectionsFor(features, 'ADMIN')).toContain('organization');
    expect(sectionsFor(features, 'MEMBER')).not.toContain('organization');
    expect(settingsSectionHref('w1', 'organization', 'organization-policy')).toBe(
      '/workspaces/w1/settings/features#organization-policy',
    );
  });

  test('the note on a page while it is off links to the switch only for who may turn it on', () => {
    expect(maySetSection('OWNER', 'organization')).toBe(true);
    expect(maySetSection('ADMIN', 'organization')).toBe(true);
    expect(maySetSection('MEMBER', 'organization')).toBe(false);
    expect(maySetSection('GUEST', 'organization')).toBe(false);
    expect(maySetSection(undefined, 'organization')).toBe(false);
  });

  test('the trail says it in plain words', () => {
    expect(describeEvent('workspace.organization_mode', { enabled: true })).toBe(
      'turned organization mode on',
    );
    expect(describeEvent('workspace.organization_mode', { enabled: false })).toBe(
      'turned organization mode off',
    );
    expect(
      describeEvent('workspace.organization_template', {
        template: 'student_government',
        seatsAdded: 7,
        datesAdded: 5,
      }),
    ).toBe('started from the board of directors template: 7 seats, 5 dates');
    expect(describeEvent('workspace.organization_mode', { enabled: true }, 'es')).not.toBe(
      'workspace.organization_mode',
    );
  });
});

describe('the templates', () => {
  test('every template is whole in every language', () => {
    for (const id of ORGANIZATION_TEMPLATES) {
      for (const locale of LOCALES) {
        const template = organizationTemplate(id, locale);
        const names = template.seats.map((seat) => seat.name);
        expect(new Set(names.map((name) => name.toLocaleLowerCase(locale))).size).toBe(
          names.length,
        );
        for (const seat of template.seats) {
          expect(seat.name.length).toBeGreaterThan(0);
          expect(seat.name.length).toBeLessThanOrEqual(SEAT_NAME_MAX);
          expect(seat.description.length).toBeLessThanOrEqual(SEAT_DESCRIPTION_MAX);
        }
        const dateNames = template.dates.map((date) => date.name);
        expect(new Set(dateNames).size).toBe(dateNames.length);
        for (const date of template.dates) {
          expect(isOrgDateRule(date.rule)).toBe(true);
          expect(date.name.length).toBeLessThanOrEqual(ORG_DATE_NAME_MAX);
          expect(date.notes.length).toBeLessThanOrEqual(ORG_DATE_NOTES_MAX);
          expect(date.leadDays).toBeLessThanOrEqual(ORG_DATE_LEAD_DAYS_MAX);
          if (date.seatName !== null) expect(names).toContain(date.seatName);
        }
      }
    }
  });

  test('an association’s four officers each hold a vote, with no quorum set', () => {
    const club = organizationTemplate('club');
    expect(club.seats.map((seat) => seat.name)).toEqual([
      'President',
      'Treasurer',
      'Secretary',
      'Events lead',
    ]);
    expect(club.seats.every((seat) => seat.voting)).toBe(true);
    expect(club.quorum).toBeNull();
  });

  test('a board’s directors vote, with a majority for quorum', () => {
    const government = organizationTemplate('student_government');
    const voting = government.seats.filter((seat) => seat.voting).map((seat) => seat.name);
    expect(voting).toEqual(['Director 1', 'Director 2', 'Director 3']);
    expect(government.seats.map((seat) => seat.name)).toContain('Vice president');
    expect(government.quorum).toEqual({ kind: 'majority' });
  });

  test('each has the year’s usual dates, every one to be moved to the organization’s own day', () => {
    for (const id of ORGANIZATION_TEMPLATES) {
      const dates = organizationTemplate(id).dates;
      expect(dates.map((date) => date.name)).toEqual([
        'File the annual return',
        'Annual general meeting',
        'Next year’s budget due',
        'Elections',
        'Induction for new officers',
      ]);
      expect(dates.find((date) => date.name === 'Next year’s budget due')?.seatName).toBe(
        'Treasurer',
      );
      expect(dates.find((date) => date.name === 'Elections')?.seatName).toBeNull();
      for (const date of dates) expect(date.notes).toContain('your organization’s own day');
    }
  });

  test('the words are plain: no dashes, no straight apostrophes', () => {
    for (const id of ORGANIZATION_TEMPLATES) {
      for (const locale of LOCALES) {
        const words = JSON.stringify(organizationTemplate(id, locale));
        expect(words).not.toMatch(/[\u2013\u2014]/);
        expect(words).not.toContain("'");
      }
    }
  });

  test('Spanish has its own names', () => {
    const club = organizationTemplate('club', 'es');
    expect(club.seats[0]?.name).toBe('Presidencia');
    expect(club.dates[1]?.seatName).toBe('Responsable de eventos');
  });
});
