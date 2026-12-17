import { describe, expect, test } from 'bun:test';
import {
  filterFromParams,
  filterToQuery,
  isFiltered,
  matchesFilter,
  sameFilter,
  toggleMine,
  withField,
} from '@robis/web/lib/board-filter.ts';

/** The board's filter in the URL (C1), and which cards it lets through. */

const LABEL = '0b6f7a52-3c1d-4a8e-9f00-2d5c1e7b9a41';
const PERSON = '6a1e2f3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b';

const card = {
  status: 'TODO' as const,
  priority: 'HIGH' as const,
  assigneeId: PERSON,
  labelIds: [LABEL],
};

describe('the board filter in the URL', () => {
  test('reads back what it wrote', () => {
    const filter = {
      status: 'TODO',
      priority: 'HIGH',
      assigneeId: PERSON,
      labelId: LABEL,
    } as const;
    const query = filterToQuery(filter);
    expect(query).toBe(`status=TODO&priority=HIGH&assignee=${PERSON}&label=${LABEL}`);
    expect(filterFromParams(new URLSearchParams(query))).toEqual(filter);
  });

  test('drops values that are not valid instead of failing', () => {
    const filter = filterFromParams(new URLSearchParams('status=SOMEDAY&label=nope&priority=LOW'));
    expect(filter).toEqual({ priority: 'LOW' });
  });

  test('no filter is an empty query', () => {
    expect(filterToQuery({})).toBe('');
    expect(isFiltered({})).toBe(false);
    expect(isFiltered({ priority: 'LOW' })).toBe(true);
  });

  test('setting a field returns a new filter, and an empty value clears it', () => {
    const before = { priority: 'LOW' } as const;
    const after = withField(before, 'status', 'DONE');
    expect(after).toEqual({ priority: 'LOW', status: 'DONE' });
    expect(before).toEqual({ priority: 'LOW' });
    expect(withField(after, 'priority', '')).toEqual({ status: 'DONE' });
  });

  test('two filters are the same whatever order their fields were set in', () => {
    expect(
      sameFilter({ status: 'TODO', priority: 'LOW' }, { priority: 'LOW', status: 'TODO' }),
    ).toBe(true);
    expect(sameFilter({ status: 'TODO' }, {})).toBe(false);
  });
});

describe('which cards a filter lets through', () => {
  test('every set field must match', () => {
    expect(matchesFilter(card, {})).toBe(true);
    expect(matchesFilter(card, { priority: 'HIGH', labelId: LABEL })).toBe(true);
    expect(matchesFilter(card, { priority: 'LOW' })).toBe(false);
    expect(matchesFilter(card, { assigneeId: LABEL })).toBe(false);
  });

  test('a card made offline has no labels yet, so a label filter hides it', () => {
    const { labelIds: _none, ...offline } = card;
    expect(matchesFilter(offline, { labelId: LABEL })).toBe(false);
  });
});

describe('the release filter', () => {
  const RELEASE = '7c2d1e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
  test('kept in the URL as release, and only a card in that release passes', () => {
    const filter = { releaseId: RELEASE };
    expect(filterToQuery(filter)).toBe(`release=${RELEASE}`);
    expect(filterFromParams(new URLSearchParams(`release=${RELEASE}`))).toEqual(filter);
    expect(matchesFilter({ ...card, releaseId: RELEASE }, filter)).toBe(true);
    expect(matchesFilter({ ...card, releaseId: null }, filter)).toBe(false);
  });
});

describe('the carried-over filter', () => {
  test('kept in the URL as carried, and only work carried from an earlier cycle passes', () => {
    const filter = { carried: 'yes' as const };
    expect(filterToQuery(filter)).toBe('carried=yes');
    expect(filterFromParams(new URLSearchParams('carried=yes'))).toEqual(filter);
    expect(filterFromParams(new URLSearchParams('carried=maybe'))).toEqual({});
    expect(matchesFilter({ ...card, carriedOver: 2 }, filter)).toBe(true);
    expect(matchesFilter({ ...card, carriedOver: 0 }, filter)).toBe(false);
    expect(matchesFilter(card, filter)).toBe(false);
  });
});

describe('Mine', () => {
  test('narrows to issues given to me, keeping the other filters', () => {
    expect(toggleMine({ status: 'TODO' }, 'u-me')).toEqual({ status: 'TODO', assigneeId: 'u-me' });
  });

  test('pressed again, widens again', () => {
    expect(toggleMine({ status: 'TODO', assigneeId: 'u-me' }, 'u-me')).toEqual({ status: 'TODO' });
  });

  test('from someone else’s issues, it moves to mine', () => {
    expect(toggleMine({ assigneeId: 'u-zoe' }, 'u-me')).toEqual({ assigneeId: 'u-me' });
  });
});

describe('issues given to nobody', () => {
  test('No one matches only cards without an assignee', () => {
    expect(matchesFilter({ ...card, assigneeId: null }, { assigneeId: 'none' })).toBe(true);
    expect(matchesFilter({ ...card, assigneeId: PERSON }, { assigneeId: 'none' })).toBe(false);
  });
});

describe('issues with no label', () => {
  test('No labels matches only cards carrying none, offline ones too, and lives in the URL', () => {
    expect(matchesFilter({ ...card, labelIds: [] }, { labelId: 'none' })).toBe(true);
    const { labelIds: _none, ...offline } = card;
    expect(matchesFilter(offline, { labelId: 'none' })).toBe(true);
    expect(matchesFilter({ ...card, labelIds: [PERSON] }, { labelId: 'none' })).toBe(false);
    expect(filterToQuery({ labelId: 'none' })).toBe('label=none');
    expect(filterFromParams(new URLSearchParams('label=none'))).toEqual({ labelId: 'none' });
  });
});

describe('the stuck filter', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  test('kept in the URL as stuck, and only work a week or more in progress or in review passes', () => {
    const filter = { stuck: 'yes' as const };
    expect(filterToQuery(filter)).toBe('stuck=yes');
    expect(filterFromParams(new URLSearchParams('stuck=yes'))).toEqual(filter);
    expect(filterFromParams(new URLSearchParams('stuck=maybe'))).toEqual({});
    expect(matchesFilter({ ...card, status: 'IN_PROGRESS', statusSince: daysAgo(8) }, filter)).toBe(
      true,
    );
    expect(matchesFilter({ ...card, status: 'IN_REVIEW', statusSince: daysAgo(7) }, filter)).toBe(
      true,
    );
  });

  test('a fresh move, another column or a card with no date does not pass', () => {
    const filter = { stuck: 'yes' as const };
    expect(matchesFilter({ ...card, status: 'IN_PROGRESS', statusSince: daysAgo(6) }, filter)).toBe(
      false,
    );
    expect(matchesFilter({ ...card, status: 'TODO', statusSince: daysAgo(30) }, filter)).toBe(
      false,
    );
    expect(matchesFilter({ ...card, status: 'IN_REVIEW' }, filter)).toBe(false);
  });
});

describe('the blocked filter', () => {
  test('kept in the URL as blocked, and a card passes by whether it still waits', () => {
    const waiting = { blocked: 'yes' as const };
    const free = { blocked: 'no' as const };
    expect(filterToQuery(waiting)).toBe('blocked=yes');
    expect(filterFromParams(new URLSearchParams('blocked=no'))).toEqual(free);
    expect(filterFromParams(new URLSearchParams('blocked=maybe'))).toEqual({});
    expect(matchesFilter({ ...card, blocked: true }, waiting)).toBe(true);
    expect(matchesFilter({ ...card, blocked: false }, waiting)).toBe(false);
    expect(matchesFilter(card, waiting)).toBe(false);
    expect(matchesFilter(card, free)).toBe(true);
    expect(matchesFilter({ ...card, blocked: true }, free)).toBe(false);
  });
});

describe('no cycle and no release', () => {
  test('kept in the URL, and only cards with none pass', () => {
    const noCycle = { cycleId: 'none' as const };
    expect(filterToQuery(noCycle)).toBe('cycle=none');
    expect(filterFromParams(new URLSearchParams('cycle=none'))).toEqual(noCycle);
    expect(matchesFilter({ ...card, cycleId: null }, noCycle)).toBe(true);
    expect(matchesFilter(card, noCycle)).toBe(true);
    expect(matchesFilter({ ...card, cycleId: LABEL }, noCycle)).toBe(false);

    const noRelease = { releaseId: 'none' as const };
    expect(filterToQuery(noRelease)).toBe('release=none');
    expect(filterFromParams(new URLSearchParams('release=none'))).toEqual(noRelease);
    expect(matchesFilter({ ...card, releaseId: null }, noRelease)).toBe(true);
    expect(matchesFilter({ ...card, releaseId: LABEL }, noRelease)).toBe(false);
  });
});
