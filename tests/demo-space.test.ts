import { describe, expect, test } from 'bun:test';
import {
  DEMO_WORKSPACE,
  SPACE_NAME_MAX_LENGTH,
  SPACE_THREAD_KINDS,
  THREAD_BODY_MAX_LENGTH,
  THREAD_TITLE_MAX_LENGTH,
} from '@robis/shared';

/**
 * The demo's space: one topic with an open question from the relaunch plan
 * and a tip, so Spaces is not empty and a visitor has a question to answer.
 * Every word fits the limits a person writing it would meet.
 */

describe('the demo space', () => {
  const { space, document } = DEMO_WORKSPACE;

  test('fits the limits a person would meet', () => {
    expect(space.name.length).toBeLessThanOrEqual(SPACE_NAME_MAX_LENGTH);
    for (const thread of space.threads) {
      expect(SPACE_THREAD_KINDS).toContain(thread.kind);
      expect(thread.title.length).toBeLessThanOrEqual(THREAD_TITLE_MAX_LENGTH);
      expect(thread.body.length).toBeLessThanOrEqual(THREAD_BODY_MAX_LENGTH);
    }
  });

  test('asks one of the relaunch plan’s open questions, and says it is a demo', () => {
    const question = space.threads.find((thread) => thread.kind === 'question');
    expect(question).toBeDefined();
    expect(document.body).toContain(question!.title);
    for (const thread of space.threads) expect(thread.body).toContain('A demo');
  });
});
