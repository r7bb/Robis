import { describe, expect, test } from 'bun:test';
import { draftProblem, noteBlocks } from '@robis/web/features/release-notes/note-blocks.ts';

/** A public page's notes as plain text: lists from "- " lines, paragraphs from the rest. */

describe('the notes on a public page', () => {
  test('runs of "- " lines are one list; other lines are paragraphs', () => {
    expect(
      noteBlocks('Faster everywhere.\nAnd calmer.\n\n- Offline sign-in\n- New pricing\n\nThanks.'),
    ).toEqual([
      { kind: 'paragraph', text: 'Faster everywhere.\nAnd calmer.' },
      { kind: 'list', items: ['Offline sign-in', 'New pricing'] },
      { kind: 'paragraph', text: 'Thanks.' },
    ]);
  });

  test('markup is just text, and nothing becomes a link', () => {
    expect(noteBlocks('- <script>alert(1)</script>\n[x](y)')).toEqual([
      { kind: 'list', items: ['<script>alert(1)</script>'] },
      { kind: 'paragraph', text: '[x](y)' },
    ]);
  });

  test('no notes is no blocks', () => {
    expect(noteBlocks('')).toEqual([]);
  });
});

describe('the publisher’s draft', () => {
  test('says what the server would refuse, before it is sent', () => {
    expect(draftProblem('Version 2.0', '- Faster')).toBeNull();
    expect(draftProblem('  \u200B ', '- Faster')).toBe('Give the page a title.');
    expect(draftProblem('Version 2.0', 'See www.example')).toContain('addresses');
  });
});
