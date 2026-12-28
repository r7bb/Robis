import { describe, expect, test } from 'bun:test';
import type { ProofSummary } from '@robis/shared';
import {
  proofDay,
  proofDescription,
  proofFigure,
  proofTitle,
  sourceWords,
  workspaceSize,
} from '@robis/web/features/proof/proof-words.ts';

/**
 * A proof of work page in words: the title and link preview say whose work
 * and where, and the counts, never more; badges say where a count comes from.
 */

const SUMMARY: ProofSummary = {
  format: 'robis-proof',
  version: 1,
  issuer: 'https://robis.example',
  slug: 'AAAAAAAAAAAAAAAAAAAAAA',
  person: { name: 'Ada Lovelace', username: 'ada' },
  workspace: { name: 'Course team 4', members: 5 },
  period: { from: '2026-11-01', to: '2026-11-30', timeZone: 'UTC' },
  categories: [
    { category: 'finished', count: 12, minutes: null, source: 'audit_trail' },
    { category: 'filed', count: 0, minutes: null, source: 'audit_trail' },
    { category: 'documents', count: 3, minutes: null, source: 'editable' },
    { category: 'time', count: 4, minutes: 150, source: 'editable' },
    { category: 'decisions', count: 2, minutes: null, source: 'audit_trail' },
  ],
  publishedAt: '2026-12-01T09:00:00.000Z',
};

describe('a proof page in words', () => {
  test('the title names the person and the workspace', () => {
    expect(proofTitle(SUMMARY)).toBe('Ada Lovelace’s work in Course team 4');
  });

  test('days carry the year', () => {
    expect(proofDay('2026-11-30')).toBe('30 November 2026');
  });

  test('the link preview gives the period and the first counts above none', () => {
    expect(proofDescription(SUMMARY)).toBe(
      'A signed summary from Robis, 1 November 2026 to 30 November 2026, in a workspace of 5 people. Issues finished: 12, Documents: 3, Time logged: 2h 30m. Names are chosen by the person and are not checked by Robis.',
    );
  });

  test('a workspace of one says so', () => {
    expect(workspaceSize(1)).toBe('a workspace of 1 person');
    expect(workspaceSize(2)).toBe('a workspace of 2 people');
  });

  test('time is a duration, the rest are counts', () => {
    expect(proofFigure(SUMMARY.categories[0]!)).toBe('12');
    expect(proofFigure(SUMMARY.categories[3]!)).toBe('2h 30m');
  });

  test('a badge says where its count comes from', () => {
    expect(sourceWords(SUMMARY.categories[0]!).badge).toBe('Verifiable');
    expect(sourceWords(SUMMARY.categories[2]!).badge).toBe('Editable');
  });
});
