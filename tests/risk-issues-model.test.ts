import { describe, expect, test } from 'bun:test';
import {
  forgetPersonInSnapshot,
  type IssueSnapshot,
  planRestore,
  type RestoreFacts,
  RISK_ISSUES_MAX,
  snapshotReferences,
} from '@robis/shared';
import { CAPTURE_TITLE_MAX } from '@robis/web/features/capture/capture.ts';
import { riskIssueStart, roomForIssue } from '@robis/web/features/risks/risk-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Issues that reduce a risk, without a database: the words an issue made
 * from a risk starts with, when a risk has room for another, how the
 * Trash keeps an issue's risk links, and how the trail reads a link.
 */

const RISK = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER_RISK = 'aaaaaaaa-0000-4000-8000-000000000002';
const ISSUE = 'bbbbbbbb-0000-4000-8000-000000000001';
const ADA = 'cccccccc-0000-4000-8000-000000000001';
const BOB = 'cccccccc-0000-4000-8000-000000000002';

const words = { lead: 'Reduce RISK-3:', description: 'Made to reduce RISK-3:\nhttps://x/r' };

describe('an issue made from a risk', () => {
  test('starts with the risk’s key and title, its link back, and the risk to link', () => {
    const start = riskIssueStart({ id: RISK, key: 'RISK-3', title: 'Supplier fails' }, words);
    expect(start).toEqual({
      title: 'Reduce RISK-3: Supplier fails',
      description: 'Made to reduce RISK-3:\nhttps://x/r',
      from: 'RISK-3',
      riskId: RISK,
    });
  });

  test('a long title is cut to what an issue takes, and runs of spaces read as one', () => {
    const long = riskIssueStart(
      { id: RISK, key: 'RISK-3', title: `A  b\n${'x'.repeat(300)}` },
      words,
    );
    expect(long.title).toHaveLength(CAPTURE_TITLE_MAX);
    expect(long.title.startsWith('Reduce RISK-3: A b x')).toBe(true);
  });

  test.each([
    [0, true],
    [RISK_ISSUES_MAX - 1, true],
    [RISK_ISSUES_MAX, false],
  ])('with %i linked, room for another is %p', (count, room) => {
    const linked = Array.from({ length: count }, () => ({ state: 'hidden' as const }));
    expect(roomForIssue(linked)).toBe(room);
  });
});

function snapshot(): IssueSnapshot {
  return {
    version: 1,
    issue: { id: ISSUE, project_id: 'p', number: 1, title: 'Second supplier', created_by: ADA },
    comments: [],
    commentMentions: [],
    commentReactions: [],
    attachments: [],
    labels: [],
    watchers: [],
    stars: [],
    blocks: [],
    relations: [],
    customerRequests: [],
    timeEntries: [],
    threadLinks: [],
    pullRequests: [],
    imports: [],
    riskLinks: [
      { risk_id: RISK, issue_id: ISSUE, linked_by: ADA },
      { risk_id: OTHER_RISK, issue_id: ISSUE, linked_by: BOB },
    ],
    subIssueIds: [],
    duplicateIds: [],
  };
}

function facts(overrides: Partial<RestoreFacts> = {}): RestoreFacts {
  return {
    restorerId: ADA,
    users: new Set([ADA, BOB]),
    liveUsers: new Set([ADA, BOB]),
    members: new Set([ADA, BOB]),
    labels: new Set(),
    issues: new Set(),
    parentAllowed: false,
    freeSubIssues: new Set(),
    freeDuplicates: new Set(),
    openCycles: new Set(),
    milestones: new Set(),
    releases: new Set(),
    customers: new Set(),
    threads: new Set(),
    requestForms: new Set(),
    states: new Set(),
    fields: new Map(),
    risks: new Set([RISK, OTHER_RISK]),
    ...overrides,
  };
}

describe('the Trash and risk links', () => {
  test('asks after the risks it reduced and who linked them', () => {
    const refs = snapshotReferences(snapshot());
    expect(refs.risks).toEqual([RISK, OTHER_RISK]);
    expect(refs.users).toEqual(expect.arrayContaining([ADA, BOB]));
  });

  test('brings back the links to risks still there with room, and only those', () => {
    const plan = planRestore(snapshot(), facts({ risks: new Set([RISK]) }));
    expect(plan.lists.riskLinks).toEqual([{ risk_id: RISK, issue_id: ISSUE, linked_by: ADA }]);
  });

  test('a link whose maker’s account has gone comes back saying by nobody', () => {
    const plan = planRestore(snapshot(), facts({ liveUsers: new Set([ADA]) }));
    expect(plan.lists.riskLinks).toEqual([
      { risk_id: RISK, issue_id: ISSUE, linked_by: ADA },
      { risk_id: OTHER_RISK, issue_id: ISSUE, linked_by: null },
    ]);
  });

  test('a copy taken before risks had links brings none back', () => {
    const { riskLinks: _none, ...older } = snapshot();
    expect(planRestore(older, facts()).lists.riskLinks).toEqual([]);
    expect(snapshotReferences(older).risks).toEqual([]);
  });

  test('deleting an account keeps its links in the Trash, no longer saying by whom', () => {
    const forgotten = forgetPersonInSnapshot(snapshot(), BOB);
    expect(forgotten.riskLinks).toEqual([
      { risk_id: RISK, issue_id: ISSUE, linked_by: ADA },
      { risk_id: OTHER_RISK, issue_id: ISSUE, linked_by: null },
    ]);
    expect(snapshot().riskLinks?.[1]).toMatchObject({ linked_by: BOB });
  });
});

describe('the trail', () => {
  test.each([
    ['risk.issue_linked', 'en', 'linked WEB-12 to RISK-3'],
    ['risk.issue_unlinked', 'en', 'unlinked WEB-12 from RISK-3'],
    ['risk.issue_linked', 'es', 'enlazó WEB-12 a RISK-3'],
    ['risk.issue_unlinked', 'es', 'desenlazó WEB-12 de RISK-3'],
  ] as const)('%s reads, in %s, as %p', (type, locale, line) => {
    expect(describeEvent(type, { key: 'RISK-3', issueKey: 'WEB-12' }, locale)).toBe(line);
  });

  test('with nothing in its payload, it still reads as a sentence', () => {
    expect(describeEvent('risk.issue_linked', {})).toBe('linked an issue to a risk');
  });
});
