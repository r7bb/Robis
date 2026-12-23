import { describe, expect, test } from 'bun:test';
import {
  CARD_WIDTH,
  type CardIssue,
  cardPlace,
  HOVER_OPEN_DELAY_MS,
  HOVER_STALE_MS,
  issueCardFacts,
  NOBODY,
  SOMEONE_GONE,
} from '@robis/web/features/chat/issue-hover-card.ts';

/** The card over an issue key in chat: what it says, and where it goes. */

const TODAY = '2026-12-23';

function issueWith(fields: Partial<CardIssue> = {}): CardIssue {
  return {
    key: 'REL-4',
    title: 'Ship the release notes',
    status: 'IN_PROGRESS',
    assigneeId: null,
    dueOn: null,
    ...fields,
  };
}

describe('issue hover card timing', () => {
  test('opens after a short rest, not on a pointer passing over', () => {
    expect(HOVER_OPEN_DELAY_MS).toBeGreaterThanOrEqual(200);
    expect(HOVER_OPEN_DELAY_MS).toBeLessThanOrEqual(500);
  });

  test('trusts a fetched issue for half a minute', () => {
    expect(HOVER_STALE_MS).toBe(30_000);
  });
});

describe('issueCardFacts', () => {
  test('names the key, title and status as its column says it', () => {
    const facts = issueCardFacts(issueWith(), null, [], TODAY);
    expect(facts.key).toBe('REL-4');
    expect(facts.title).toBe('Ship the release notes');
    expect(facts.status).toBe('In Progress');
  });

  test('says nobody has it when it has no assignee', () => {
    expect(issueCardFacts(issueWith(), null, [], TODAY).assignee).toBe(NOBODY);
  });

  test('names the assignee, or says they are gone when they are not a member', () => {
    const assigned = issueWith({ assigneeId: '00000000-0000-4000-8000-000000000001' });
    expect(issueCardFacts(assigned, 'Ana', [], TODAY).assignee).toBe('Ana');
    expect(issueCardFacts(assigned, null, [], TODAY).assignee).toBe(SOMEONE_GONE);
  });

  test('has no due line without a due day', () => {
    expect(issueCardFacts(issueWith(), null, [], TODAY).due).toBeNull();
  });

  test('says when it is due, loudly once it has passed', () => {
    expect(issueCardFacts(issueWith({ dueOn: '2026-12-24' }), null, [], TODAY).due).toEqual({
      text: 'Due tomorrow',
      tone: 'soon',
    });
    expect(issueCardFacts(issueWith({ dueOn: '2026-12-20' }), null, [], TODAY).due).toEqual({
      text: 'Overdue by 3 days',
      tone: 'overdue',
    });
  });

  test('never calls finished work overdue', () => {
    const done = issueWith({ status: 'DONE', dueOn: '2026-12-20' });
    expect(issueCardFacts(done, null, [], TODAY).due?.tone).toBe('done');
  });

  test('is blocked only while it waits on unfinished work', () => {
    const issue = issueWith();
    expect(issueCardFacts(issue, null, [{ status: 'TODO' }], TODAY).blocked).toBe(true);
    expect(
      issueCardFacts(issue, null, [{ status: 'DONE' }, { status: 'CANCELED' }], TODAY).blocked,
    ).toBe(false);
    expect(issueCardFacts(issue, null, [], TODAY).blocked).toBe(false);
  });

  test('is not marked blocked before what it waits on has been read', () => {
    expect(issueCardFacts(issueWith(), null, undefined, TODAY).blocked).toBe(false);
  });

  test('leaves the issue it was given as it was', () => {
    const issue = issueWith({ dueOn: '2026-12-24' });
    const before = structuredClone(issue);
    issueCardFacts(issue, 'Ana', [{ status: 'TODO' }], TODAY);
    expect(issue).toEqual(before);
  });
});

describe('cardPlace', () => {
  const viewport = { width: 1280, height: 800 };

  test('goes just under the key, lined up with it', () => {
    expect(cardPlace({ left: 100, top: 200, bottom: 220 }, viewport)).toEqual({
      left: 100,
      top: 226,
    });
  });

  test('goes over the key when the key sits low on the screen', () => {
    expect(cardPlace({ left: 100, top: 760, bottom: 780 }, viewport)).toEqual({
      left: 100,
      bottom: 46,
    });
  });

  test('stays under the key when there is no room above either', () => {
    const short = { width: 1280, height: 200 };
    expect(cardPlace({ left: 100, top: 100, bottom: 120 }, short).top).toBe(126);
  });

  test('never runs past either side of the screen', () => {
    const nearRight = cardPlace({ left: 1250, top: 200, bottom: 220 }, viewport);
    expect(nearRight.left).toBe(1280 - CARD_WIDTH - 6);
    const nearLeft = cardPlace({ left: -20, top: 200, bottom: 220 }, viewport);
    expect(nearLeft.left).toBe(6);
  });
});
