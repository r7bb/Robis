import { describe, expect, test } from 'bun:test';
import type { ProjectReport } from '@robis/shared';
import {
  markdownText,
  periodFor,
  type ReportWords,
  reportFileName,
  reportMarkdown,
  reportSections,
} from '@robis/web/features/report/report-model.ts';
import type { MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { translate, translatePlural, type Vars } from '@robis/web/lib/i18n/translate.ts';

/**
 * A board's report, the pure parts: which period each choice reads, and the
 * Markdown copy, which holds the same sections as the page in the same
 * order, escapes what people wrote, and names no person.
 */

const NOW = new Date('2026-12-27T12:00:00Z');
const NO_DAYS = { from: '', to: '' };

const words = (locale: 'en' | 'es' = 'en'): ReportWords => ({
  t: (key: MessageKey, vars?: Vars) => translate(locale, key, vars),
  plural: (key, count, vars) => translatePlural(locale, key, count, vars),
  day: (value) => new Date(value).toISOString().slice(0, 10),
  decisionUrl: (id) => `https://example.test/decisions/${id}`,
  issueUrl: (id) => `https://example.test/issues/${id}`,
});

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const report: ProjectReport = {
  board: { id: ID(1), key: 'WEB', name: 'Web App', createdAt: '2026-11-01T09:00:00.000Z' },
  period: { from: '2026-11-01T09:00:00.000Z', to: '2026-12-27T12:00:00.000Z' },
  currentCycle: null,
  milestones: [
    { id: ID(2), name: 'Beta', targetOn: '2026-12-20', total: 4, done: 4, finished: true },
    { id: ID(3), name: 'Launch', targetOn: null, total: 3, done: 1, finished: false },
  ],
  decisions: [
    {
      id: ID(4),
      key: 'DEC-1',
      title: 'Ship on *Fridays*',
      status: 'decided',
      decidedAt: '2026-12-02T10:00:00.000Z',
    },
  ],
  finished: {
    total: 5,
    people: 2,
    byLabel: [{ name: 'Bug', count: 3 }],
    byType: [],
    unlabelled: 2,
    untyped: 5,
  },
  cycles: [
    {
      id: ID(5),
      name: 'Cycle 1',
      startsOn: '2026-12-01',
      endsOn: '2026-12-14',
      planned: 6,
      finished: 5,
    },
  ],
  retros: [
    {
      id: ID(6),
      subjectName: 'Cycle 1',
      createdAt: '2026-12-15T10:00:00.000Z',
      closedAt: null,
      tryNext: [{ id: ID(7), body: 'Pair on reviews' }],
    },
  ],
  open: {
    count: 12,
    oldest: [
      {
        id: ID(8),
        key: 'WEB-3',
        title: 'Oldest # open',
        status: 'TODO',
        createdAt: '2026-11-02T10:00:00.000Z',
      },
    ],
  },
};

describe('which period a choice reads', () => {
  test('the board’s life so far asks for nothing, and the board says when it began', () => {
    expect(periodFor('life', { now: NOW, cycle: null, custom: NO_DAYS })).toEqual({});
  });

  test('the last 30 days end now', () => {
    expect(periodFor('recent', { now: NOW, cycle: null, custom: NO_DAYS })).toEqual({
      from: '2026-11-27T12:00:00.000Z',
      to: NOW.toISOString(),
    });
  });

  test('this cycle runs from the start of its first day to the end of its last', () => {
    const period = periodFor('cycle', {
      now: NOW,
      cycle: { startsOn: '2026-12-01', endsOn: '2026-12-14' },
      custom: NO_DAYS,
    });
    expect(period).toEqual({
      from: new Date('2026-12-01T00:00:00').toISOString(),
      to: new Date(new Date('2026-12-15T00:00:00').getTime() - 1).toISOString(),
    });
  });

  test('this cycle with none under way cannot be read', () => {
    expect(periodFor('cycle', { now: NOW, cycle: null, custom: NO_DAYS })).toBeNull();
  });

  test('chosen days are read once both are set, the right way round', () => {
    const read = (custom: { from: string; to: string }) =>
      periodFor('custom', { now: NOW, cycle: null, custom });
    expect(read({ from: '2026-12-01', to: '' })).toBeNull();
    expect(read({ from: '2026-12-10', to: '2026-12-01' })).toBeNull();
    expect(read({ from: '2026-12-01', to: '2026-12-01' })).toEqual({
      from: new Date('2026-12-01T00:00:00').toISOString(),
      to: new Date(new Date('2026-12-02T00:00:00').getTime() - 1).toISOString(),
    });
  });
});

describe('the Markdown copy', () => {
  test('says every section, in the page’s order', () => {
    const md = reportMarkdown(report, words());
    const headings = md.split('\n').filter((line) => line.startsWith('## '));
    expect(headings).toEqual([
      '## Milestones',
      '## Decisions made',
      '## Work finished',
      '## Cycles',
      '## Retrospectives',
      '## Open now',
    ]);
    expect(md.startsWith('# Web App\n\n2026-11-01 to 2026-12-27\n')).toBe(true);
    expect(md.endsWith('\n')).toBe(true);
    expect(md).not.toContain('\n\n\n');
  });

  test('holds the same content the page shows', () => {
    const md = reportMarkdown(report, words());
    expect(md).toContain('- **Beta**, 2026-12-20: Done (4 of 4 done)');
    expect(md).toContain('- **Launch**, no day set: Open (1 of 3 done)');
    expect(md).toContain(
      `- [DEC-1](https://example.test/decisions/${ID(4)}) Ship on \\*Fridays\\*: Decided, 2026-12-02`,
    );
    expect(md).toContain('5 issues finished, by 2 people.');
    expect(md).toContain('  - Bug: 3\n  - No label: 2');
    expect(md).toContain('  - No type: 5');
    expect(md).toContain('| Cycle 1 | 2026-12-01 to 2026-12-14 | 6 | 5 |');
    expect(md).toContain('### Cycle 1, 2026-12-15\n\nTry next:\n\n- Pair on reviews');
    expect(md).toContain('12 open issues. The oldest:');
    expect(md).toContain(
      `- [WEB-3](https://example.test/issues/${ID(8)}) Oldest \\# open, 2026-11-02`,
    );
  });

  test('an empty board says so in each section', () => {
    const empty: ProjectReport = {
      ...report,
      milestones: [],
      decisions: [],
      finished: { total: 0, people: 0, byLabel: [], byType: [], unlabelled: 0, untyped: 0 },
      cycles: [],
      retros: [],
      open: { count: 0, oldest: [] },
    };
    const md = reportMarkdown(empty, words());
    for (const line of [
      'This board has no milestones.',
      'No decisions were made in this period.',
      'Nothing was finished in this period.',
      'No cycles fall in this period.',
      'No retrospectives were held in this period.',
      'Nothing is open.',
    ]) {
      expect(md).toContain(line);
    }
  });

  test('reads in Spanish with the same shape', () => {
    const md = reportMarkdown(report, words('es'));
    expect(md).toContain('## Hitos');
    expect(md).toContain('5 tareas terminadas, por 2 personas.');
    expect(reportSections(report, words('es'))).toHaveLength(6);
  });

  test('a single finished issue and a single person are said in the singular', () => {
    const one = { ...report, finished: { ...report.finished, total: 1, people: 1 } };
    expect(reportMarkdown(one, words())).toContain('1 issue finished, by 1 person.');
  });
});

describe('escaping and naming', () => {
  test('what people wrote cannot make a heading, link or table of its own', () => {
    expect(markdownText('# [click](x) | *a*')).toBe('\\# \\[click\\]\\(x\\) \\| \\*a\\*');
    expect(markdownText('two\nlines  here')).toBe('two lines here');
  });

  test('the file is named by the board’s key and the period’s days', () => {
    expect(reportFileName(report)).toBe('WEB-report-2026-11-01-2026-12-27.md');
  });
});
