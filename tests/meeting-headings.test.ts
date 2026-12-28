import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The Meetings page skipped from its h1 to an h4 on each card, then went
 * back to h2 for Decided here (Lighthouse heading order, 2026-12-28). Now
 * a card's title is an h2 and its parts are h3.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('headings on the Meetings page', () => {
  test('a meeting card’s title is an h2, under the page’s h1', () => {
    const panel = source('frontend/features/meetings/meetings-panel.tsx');
    expect(panel).toContain('<h2 className="min-w-0 flex-1 truncate text-sm font-semibold');
    expect(panel).not.toContain('<h4');
  });

  test('its Follow-ups and Decided here are h3', () => {
    expect(source('frontend/features/meetings/meeting-notes.tsx')).toContain(
      '<h3 className="text-xs font-medium text-muted">{t(\'meeting.followUps\')}</h3>',
    );
    const parts = source('frontend/features/decisions/decision-parts.tsx');
    expect(parts).toContain("const Heading = compact ? 'h3' : 'h2';");
  });
});
