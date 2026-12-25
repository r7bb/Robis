import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { ServerEvent } from '@robis/shared';
import {
  arrivedFromElsewhere,
  copyFor,
  firstStep,
  nextStep,
  OWN_WRITE_QUIET_MS,
  putAway,
  SECOND_WINDOW_NAME,
  secondWindowFeatures,
  shouldShow,
  showsSteps,
  stepsFor,
  TWO_WINDOWS_KEY,
  wasPutAway,
} from '@robis/web/features/sandbox/two-windows-model.ts';

/** En and em dashes, which no words here may use. */
const DASHES = /[\u2013\u2014]/;
const ME = 'user-me';
const BOARD = 'project-1';

function issueEvent(overrides: Partial<Record<string, string>> = {}): ServerEvent {
  return {
    type: 'issue.updated',
    workspaceId: 'ws-1',
    projectId: BOARD,
    issueId: 'issue-1',
    actorId: ME,
    ...overrides,
  } as ServerEvent;
}

describe('when the two windows prompt shows', () => {
  test('in a demo workspace not yet put away', () => {
    expect(shouldShow({ demo: true, putAway: false })).toBe(true);
  });

  test('never in a real workspace', () => {
    expect(shouldShow({ demo: false, putAway: false })).toBe(false);
  });

  test('not while the workspace is still loading', () => {
    expect(shouldShow({ demo: undefined, putAway: false })).toBe(false);
  });

  test('not once put away', () => {
    expect(shouldShow({ demo: true, putAway: true })).toBe(false);
  });
});

describe('putting the prompt away', () => {
  const store = new Map<string, string>();
  const was = { localStorage: globalThis.localStorage };

  beforeEach(() => {
    store.clear();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
  });

  afterEach(() => {
    Object.assign(globalThis, was);
  });

  test('is remembered in this browser under a robis key, with nothing personal', () => {
    expect(TWO_WINDOWS_KEY.startsWith('robis:')).toBe(true);
    expect(wasPutAway()).toBe(false);
    putAway();
    expect(store.get(TWO_WINDOWS_KEY)).toBe('1');
    expect(wasPutAway()).toBe(true);
  });

  test('a browser that refuses storage is not asked again and again', () => {
    Object.assign(globalThis, {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(wasPutAway()).toBe(true);
    expect(() => putAway()).not.toThrow();
  });
});

describe('where the prompt starts', () => {
  test('the first window invites a second', () => {
    expect(firstStep('')).toBe('invite');
    expect(firstStep('some-other-name')).toBe('invite');
  });

  test('the window it opened goes straight to making a change', () => {
    expect(firstStep(SECOND_WINDOW_NAME)).toBe('watch');
  });
});

describe('how the steps move on', () => {
  test('opening the second window moves to making a change', () => {
    expect(nextStep('invite', 'opened')).toBe('watch');
  });

  test('opening again changes nothing once past the invitation', () => {
    expect(nextStep('watch', 'opened')).toBe('watch');
    expect(nextStep('arrived', 'opened')).toBe('arrived');
  });

  test('a change from the other window ends the steps from anywhere', () => {
    expect(nextStep('invite', 'arrived')).toBe('arrived');
    expect(nextStep('watch', 'arrived')).toBe('arrived');
    expect(nextStep('arrived', 'arrived')).toBe('arrived');
  });
});

describe('the guided steps', () => {
  test('at the invitation, the first is current and the rest wait', () => {
    expect(stepsFor('invite', false).map((step) => step.state)).toEqual([
      'current',
      'next',
      'next',
    ]);
  });

  test('once open, the change is the current step', () => {
    expect(stepsFor('watch', false).map((step) => step.state)).toEqual(['done', 'current', 'next']);
  });

  test('once it arrives, all are done', () => {
    expect(stepsFor('arrived', false).map((step) => step.state)).toEqual(['done', 'done', 'done']);
  });

  test('a phone is told about tabs, not windows', () => {
    const labels = stepsFor('watch', true).map((step) => step.label);
    expect(labels.join(' ')).toContain('tab');
    expect(labels.join(' ')).not.toContain('window');
  });

  test('every step is short, plain and free of dashes', () => {
    for (const phone of [false, true]) {
      for (const step of stepsFor('invite', phone)) {
        expect(step.label.length).toBeLessThan(70);
        expect(step.label).not.toMatch(DASHES);
      }
    }
  });
});

describe('what the prompt says', () => {
  test('the invitation offers a second window, or a second tab on a phone', () => {
    expect(copyFor('invite', { phone: false, second: false }).action).toBe('Open a second window');
    expect(copyFor('invite', { phone: true, second: false }).action).toBe('Open a second tab');
  });

  test('the second window says what it is', () => {
    expect(copyFor('watch', { phone: false, second: true }).title).toBe(
      'This is your second window',
    );
  });

  test('says where the change came from once it arrives', () => {
    expect(copyFor('arrived', { phone: false, second: false }).title).toBe(
      'That arrived from your other window',
    );
    expect(copyFor('arrived', { phone: true, second: false }).title).toBe(
      'That arrived from your other tab',
    );
  });

  test('no words with dashes, in any step', () => {
    for (const step of ['invite', 'watch', 'arrived'] as const) {
      for (const phone of [false, true]) {
        for (const second of [false, true]) {
          const copy = copyFor(step, { phone, second });
          expect(`${copy.title} ${copy.body} ${copy.action ?? ''}`).not.toMatch(DASHES);
        }
      }
    }
  });
});

describe('telling a change from the other window', () => {
  const quiet = { projectId: BOARD, myId: ME, lastOwnWriteAt: 0, now: 60_000 };

  test('your own change to this board, with nothing sent from here, came from elsewhere', () => {
    expect(arrivedFromElsewhere(issueEvent(), quiet)).toBe(true);
    expect(arrivedFromElsewhere(issueEvent({ type: 'issue.created' }), quiet)).toBe(true);
  });

  test('a change this window just sent is its own', () => {
    const justSent = { ...quiet, lastOwnWriteAt: quiet.now - 500 };
    expect(arrivedFromElsewhere(issueEvent(), justSent)).toBe(false);
  });

  test('a change sent from here a while ago no longer counts', () => {
    const longAgo = { ...quiet, lastOwnWriteAt: quiet.now - OWN_WRITE_QUIET_MS - 1 };
    expect(arrivedFromElsewhere(issueEvent(), longAgo)).toBe(true);
  });

  test('someone else, another board or another kind of event is not it', () => {
    expect(arrivedFromElsewhere(issueEvent({ actorId: 'someone-else' }), quiet)).toBe(false);
    expect(arrivedFromElsewhere(issueEvent({ projectId: 'project-2' }), quiet)).toBe(false);
    expect(arrivedFromElsewhere(issueEvent({ type: 'issue.deleted' }), quiet)).toBe(false);
    expect(
      arrivedFromElsewhere(
        { type: 'project.created', workspaceId: 'ws-1', projectId: BOARD, actorId: ME },
        quiet,
      ),
    ).toBe(false);
  });

  test('not before it is known who you are', () => {
    expect(arrivedFromElsewhere(issueEvent(), { ...quiet, myId: null })).toBe(false);
  });
});

describe('the size of the second window', () => {
  test('takes the right half of a wide screen', () => {
    expect(
      secondWindowFeatures({ availWidth: 1920, availHeight: 1080, availLeft: 0, availTop: 0 }),
    ).toBe('popup,width=960,height=1080,left=960,top=0');
  });

  test('is never narrower than a phone layout allows, nor wider than the screen', () => {
    expect(
      secondWindowFeatures({ availWidth: 600, availHeight: 700, availLeft: 0, availTop: 25 }),
    ).toBe('popup,width=520,height=700,left=80,top=25');
    expect(
      secondWindowFeatures({ availWidth: 400, availHeight: 700, availLeft: 0, availTop: 0 }),
    ).toBe('popup,width=400,height=700,left=0,top=0');
    expect(
      secondWindowFeatures({ availWidth: 1000, availHeight: 800, availLeft: 0, availTop: 0 }),
    ).toBe('popup,width=520,height=800,left=480,top=0');
  });

  test('keeps to a second screen when the first window is on one', () => {
    expect(
      secondWindowFeatures({ availWidth: 2560, availHeight: 1400, availLeft: 1920, availTop: 0 }),
    ).toBe('popup,width=1100,height=1400,left=3380,top=0');
  });
});

describe('the steps, on a phone', () => {
  test('wait until the second tab is open, so the invitation stays short', () => {
    expect(showsSteps('invite', true)).toBe(false);
    expect(showsSteps('watch', true)).toBe(true);
    expect(showsSteps('arrived', true)).toBe(true);
  });

  test('show from the start where there is room for them', () => {
    expect(showsSteps('invite', false)).toBe(true);
  });
});
