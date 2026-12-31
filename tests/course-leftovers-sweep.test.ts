import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { sweepCourseLeftovers } from '@robis/api/course-leftovers-sweep';
import { courseRoster, courses } from '@robis/database';
import { closeHarness, getHarness, resetDatabase } from './harness.ts';

/**
 * Courses are gone, but their tables and rows are kept. The hourly tidy
 * still runs on what is left, on the same days as before, so a roster's
 * names and addresses never outlive their week.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;

describe('what courses left behind', () => {
  test('a roster line past its seven days goes; a newer one waits its turn', async () => {
    const { ownerDb } = await getHarness();
    const now = new Date('2027-01-20T12:00:00Z');
    const [course] = await ownerDb
      .insert(courses)
      .values({ name: 'Old course', term: 'Spring' })
      .returning({ id: courses.id });
    await ownerDb.insert(courseRoster).values([
      {
        courseId: course!.id,
        line: 2,
        name: 'Old line',
        email: 'old@example.org',
        team: 0,
        createdAt: new Date(now.getTime() - 8 * DAY_MS),
      },
      {
        courseId: course!.id,
        line: 3,
        name: 'New line',
        email: 'new@example.org',
        team: 0,
        createdAt: new Date(now.getTime() - 2 * DAY_MS),
      },
    ]);

    const swept = await sweepCourseLeftovers(ownerDb, now);

    expect(swept).toEqual({ removedTeams: 0 });
    const left = await ownerDb.select({ email: courseRoster.email }).from(courseRoster);
    expect(left).toEqual([{ email: 'new@example.org' }]);
  });
});
