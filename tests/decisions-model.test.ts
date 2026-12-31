import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  agentCan,
  can,
  type DecisionActor,
  type DecisionState,
  decideRefusal,
  decisionContent,
  decisionKey,
  decisionNumberOf,
  decisionState,
  editRefusal,
  mayActOnDecision,
  mayKeepDecision,
  REVISIT_HOUR,
  ROLES,
  revisitDayHasCome,
  revisitDue,
  splitDecisionKeys,
} from '@robis/shared';
import {
  isFiltered,
  listQuery,
  NO_FILTERS,
  newDecisionHref,
  optionsToSend,
  revisitCardShown,
  revisitIsDue,
  sourceFromParam,
  sourceHref,
  verifyWords,
} from '@robis/web/features/decisions/decision-model.ts';
import { keepDecisionDraft } from '@robis/worker/assist';

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const PROPOSER_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_ID = '00000000-0000-4000-8000-000000000003';
const people = { ownerId: OWNER_ID, proposedById: PROPOSER_ID };

const person = (id: string, role: DecisionActor['role'], agent = false): DecisionActor => ({
  id,
  role,
  agent,
});

describe('a decision’s state', () => {
  test('proposed until decided, then decided', () => {
    expect(decisionState({ decidedAt: null, supersededById: null, replacedHow: null })).toBe(
      'proposed',
    );
    expect(
      decisionState({ decidedAt: '2026-12-01T10:00:00Z', supersededById: null, replacedHow: null }),
    ).toBe('decided');
  });

  test('replaced: superseded, or reversed when the newer one undoes it', () => {
    const decided = { decidedAt: '2026-12-01T10:00:00Z', supersededById: OTHER_ID };
    expect(decisionState({ ...decided, replacedHow: 'supersede' })).toBe('superseded');
    expect(decisionState({ ...decided, replacedHow: 'reverse' })).toBe('reversed');
    expect(decisionState({ ...decided, replacedHow: null })).toBe('superseded');
  });
});

describe('who may do what', () => {
  test('the owner decides a proposed decision; an admin may too; another member may not', () => {
    expect(mayActOnDecision('proposed', people, person(OWNER_ID, 'MEMBER'), 'decide')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'ADMIN'), 'decide')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'OWNER'), 'decide')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(PROPOSER_ID, 'MEMBER'), 'decide')).toBe(
      false,
    );
    expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'MEMBER'), 'decide')).toBe(false);
  });

  test('nothing decides twice, nor a replaced decision', () => {
    for (const state of ['decided', 'superseded', 'reversed'] as const) {
      expect(mayActOnDecision(state, people, person(OWNER_ID, 'OWNER'), 'decide')).toBe(false);
    }
  });

  test('the words change only while proposed, by its people or an admin', () => {
    expect(mayActOnDecision('proposed', people, person(PROPOSER_ID, 'MEMBER'), 'edit')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(OWNER_ID, 'MEMBER'), 'edit')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'ADMIN'), 'edit')).toBe(true);
    expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'MEMBER'), 'edit')).toBe(false);
    for (const state of ['decided', 'superseded', 'reversed'] as const) {
      expect(mayActOnDecision(state, people, person(OWNER_ID, 'OWNER'), 'edit')).toBe(false);
    }
  });

  test('only a decided decision is superseded or reversed, by any member', () => {
    for (const action of ['supersede', 'reverse'] as const) {
      expect(mayActOnDecision('decided', people, person(OTHER_ID, 'MEMBER'), action)).toBe(true);
      expect(mayActOnDecision('proposed', people, person(OTHER_ID, 'ADMIN'), action)).toBe(false);
      expect(mayActOnDecision('superseded', people, person(OTHER_ID, 'ADMIN'), action)).toBe(false);
      expect(mayActOnDecision('reversed', people, person(OTHER_ID, 'ADMIN'), action)).toBe(false);
      expect(mayActOnDecision('decided', people, person(OTHER_ID, 'GUEST'), action)).toBe(false);
    }
  });

  test('a guest reads and follows, and does nothing else', () => {
    const guest = person(OWNER_ID, 'GUEST');
    expect(mayActOnDecision('decided', people, guest, 'follow')).toBe(true);
    for (const action of ['edit', 'decide', 'supersede', 'reverse', 'add_source'] as const) {
      const state: DecisionState =
        action === 'supersede' || action === 'reverse' ? 'decided' : 'proposed';
      expect(mayActOnDecision(state, people, guest, action)).toBe(false);
    }
  });

  test('an agent takes no action on a decision, even as its owner', () => {
    const agent = person(OWNER_ID, 'MEMBER', true);
    for (const action of [
      'edit',
      'decide',
      'supersede',
      'reverse',
      'add_source',
      'follow',
    ] as const) {
      expect(mayActOnDecision('proposed', people, agent, action)).toBe(false);
      expect(mayActOnDecision('decided', people, agent, action)).toBe(false);
    }
  });
});

describe('who keeps a decision', () => {
  test('its owner or an admin hands it on; nobody else takes it over', () => {
    expect(mayKeepDecision(people, person(OWNER_ID, 'MEMBER'))).toBe(true);
    expect(mayKeepDecision(people, person(OTHER_ID, 'ADMIN'))).toBe(true);
    expect(mayKeepDecision(people, person(PROPOSER_ID, 'MEMBER'))).toBe(false);
    expect(mayKeepDecision(people, person(PROPOSER_ID, 'MEMBER'), { naming: true })).toBe(false);
    expect(mayKeepDecision(people, person(OTHER_ID, 'MEMBER'), { naming: true })).toBe(false);
  });

  test('whoever proposed it names a first owner while it has none', () => {
    const unowned = { ownerId: null, proposedById: PROPOSER_ID };
    expect(mayKeepDecision(unowned, person(PROPOSER_ID, 'MEMBER'), { naming: true })).toBe(true);
    expect(mayKeepDecision(unowned, person(PROPOSER_ID, 'MEMBER'))).toBe(false);
  });

  test('never an agent or a guest', () => {
    expect(mayKeepDecision(people, person(OWNER_ID, 'MEMBER', true))).toBe(false);
    expect(mayKeepDecision(people, person(OWNER_ID, 'GUEST'))).toBe(false);
  });
});

describe('the decision permissions', () => {
  test('every role reads; members and up propose, decide and supersede; a guest does not', () => {
    for (const role of ROLES) expect(can(role, 'decision:read')).toBe(true);
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      expect(can(role, 'decision:propose')).toBe(true);
      expect(can(role, 'decision:decide')).toBe(true);
      expect(can(role, 'decision:supersede')).toBe(true);
    }
    expect(can('GUEST', 'decision:propose')).toBe(false);
    expect(can('GUEST', 'decision:decide')).toBe(false);
    expect(can('GUEST', 'decision:supersede')).toBe(false);
  });

  test('an agent reads and proposes, and never decides or supersedes', () => {
    expect(agentCan('MEMBER', 'decision:read')).toBe(true);
    expect(agentCan('MEMBER', 'decision:propose')).toBe(true);
    expect(agentCan('MEMBER', 'decision:decide')).toBe(false);
    expect(agentCan('MEMBER', 'decision:supersede')).toBe(false);
    expect(AGENT_WITHHELD).toEqual([
      'decision:decide',
      'decision:supersede',
      'contribution:read_own',
      'contribution:read_team',
      'checkin:answer',
      'checkin:configure',
      'charter:agree',
      // An agent never moves, seconds or votes on a motion.
      'motion:take_part',
      // Nor manages the organization's yearly dates.
      'org_date:manage',
      // Nor asks for money, approves it, or says who approves it.
      'reimbursement:file',
      'reimbursement:manage',
      // Nor adds or changes a risk: an agent reads the register.
      'risk:manage',
      // Nor answers a survey or runs one.
      'survey:answer',
      'survey:manage',
    ]);
    // A contribution record is for people, never read through a token.
    expect(agentCan('MEMBER', 'contribution:read_own')).toBe(false);
    expect(agentCan('MEMBER', 'contribution:read_team')).toBe(false);
    // Nothing else an agent's role allows is withheld.
    expect(agentCan('MEMBER', 'issue:create')).toBe(can('MEMBER', 'issue:create'));
  });
});

describe('refusals', () => {
  test('deciding: only a proposed one, and only while what it replaces still stands', () => {
    expect(decideRefusal('proposed', null)).toBeNull();
    expect(decideRefusal('proposed', { state: 'decided' })).toBeNull();
    expect(decideRefusal('decided', null)).toBe('not_proposed');
    expect(decideRefusal('proposed', { state: 'superseded' })).toBe('replaced_already');
    expect(decideRefusal('proposed', { state: 'reversed' })).toBe('replaced_already');
  });

  test('decided text cannot change: any word field after proposed is refused', () => {
    for (const field of ['title', 'statement', 'rationale', 'options', 'confidence', 'projectId']) {
      expect(editRefusal('proposed', { [field]: 'x' })).toBeNull();
      for (const state of ['decided', 'superseded', 'reversed'] as const) {
        expect(editRefusal(state, { [field]: 'x' })).toBe('decided');
      }
    }
  });

  test('the owner and the revisit day may change after deciding', () => {
    expect(editRefusal('decided', { ownerId: OTHER_ID, revisitOn: '2027-01-01' })).toBeNull();
    expect(editRefusal('decided', {})).toBeNull();
  });
});

describe('the content that is hashed', () => {
  const words = {
    title: 'Ship on Fridays',
    statement: 'We ship on Fridays',
    rationale: 'Fewer clashes',
    confidence: 'medium' as const,
    options: [
      { position: 1, label: 'Monday', chosen: false, reason: 'Too soon after the weekend' },
      { position: 0, label: 'Friday', chosen: true, reason: null },
    ],
  };

  test('is canonical: options in their order, whatever order they came in', () => {
    const reordered = { ...words, options: [...words.options].reverse() };
    expect(decisionContent(reordered)).toBe(decisionContent(words));
    expect(JSON.parse(decisionContent(words))).toEqual([
      'robis.decision.v1',
      'Ship on Fridays',
      'We ship on Fridays',
      'Fewer clashes',
      'medium',
      [
        ['Friday', true, null],
        ['Monday', false, 'Too soon after the weekend'],
      ],
    ]);
  });

  test('changes with any word, choice or reason', () => {
    const base = decisionContent(words);
    expect(decisionContent({ ...words, statement: 'We ship on Thursdays' })).not.toBe(base);
    expect(decisionContent({ ...words, rationale: null })).not.toBe(base);
    expect(decisionContent({ ...words, title: 'Ship on Thursdays' })).not.toBe(base);
    expect(decisionContent({ ...words, confidence: 'high' })).not.toBe(base);
    const flipped = words.options.map((option) => ({ ...option, chosen: !option.chosen }));
    expect(decisionContent({ ...words, options: flipped })).not.toBe(base);
  });
});

describe('keys', () => {
  test('read and write DEC-n', () => {
    expect(decisionKey(12)).toBe('DEC-12');
    expect(decisionNumberOf('DEC-12')).toBe(12);
    expect(decisionNumberOf(' dec-7 ')).toBe(7);
    expect(decisionNumberOf('DEC-0')).toBeNull();
    expect(decisionNumberOf('DEC-x')).toBeNull();
    expect(decisionNumberOf('REL-12')).toBeNull();
  });

  test('found in text, written in capitals, and not inside other words', () => {
    expect(splitDecisionKeys('see dec-3 and DEC-12.')).toEqual([
      { text: 'see ' },
      { decisionKey: 'DEC-3' },
      { text: ' and ' },
      { decisionKey: 'DEC-12' },
      { text: '.' },
    ]);
    expect(splitDecisionKeys('XDEC-3 DEC-3a DEC-0')).toEqual([{ text: 'XDEC-3 DEC-3a DEC-0' }]);
    expect(splitDecisionKeys('')).toEqual([{ text: '' }]);
  });
});

describe('revisit days', () => {
  test('due on or after the day, unless replaced', () => {
    expect(revisitDue({ revisitOn: '2026-12-26', state: 'decided' }, '2026-12-26')).toBe(true);
    expect(revisitDue({ revisitOn: '2026-12-27', state: 'decided' }, '2026-12-26')).toBe(false);
    expect(revisitDue({ revisitOn: null, state: 'decided' }, '2026-12-26')).toBe(false);
    expect(revisitDue({ revisitOn: '2026-12-01', state: 'superseded' }, '2026-12-26')).toBe(false);
    expect(revisitDue({ revisitOn: '2026-12-01', state: 'reversed' }, '2026-12-26')).toBe(false);
  });

  test('told from nine on the owner’s own clock on the day', () => {
    // 08:30 UTC is 09:30 in Madrid and 03:30 in New York.
    const now = new Date('2026-12-26T08:30:00Z');
    expect(revisitDayHasCome('2026-12-26', 'Europe/Madrid', now)).toBe(true);
    expect(revisitDayHasCome('2026-12-26', 'America/New_York', now)).toBe(false);
    expect(revisitDayHasCome('2026-12-26', 'UTC', now)).toBe(false);
    expect(REVISIT_HOUR).toBe(9);
  });

  test('a zone that is not one reads as UTC', () => {
    expect(revisitDayHasCome('2026-12-26', 'Not/AZone', new Date('2026-12-26T09:00:00Z'))).toBe(
      true,
    );
  });

  test('a past day within the week is still told; one older is not; a future one waits', () => {
    const now = new Date('2026-12-26T12:00:00Z');
    expect(revisitDayHasCome('2026-12-20', 'UTC', now)).toBe(true);
    expect(revisitDayHasCome('2026-12-19', 'UTC', now)).toBe(true);
    expect(revisitDayHasCome('2026-12-18', 'UTC', now)).toBe(false);
    expect(revisitDayHasCome('2026-12-27', 'UTC', now)).toBe(false);
  });
});

describe('the decision pages’ model', () => {
  const ws = '00000000-0000-4000-8000-0000000000aa';
  const ref = '00000000-0000-4000-8000-0000000000bb';

  test('filters become the list’s query; empty ones are left out', () => {
    expect(listQuery(NO_FILTERS, '2026-12-26')).toEqual({});
    expect(isFiltered(NO_FILTERS)).toBe(false);
    const narrowed = { ...NO_FILTERS, status: 'decided' as const, revisitDue: true, q: '  ship ' };
    expect(listQuery(narrowed, '2026-12-26')).toEqual({
      status: 'decided',
      revisitBy: '2026-12-26',
      q: 'ship',
    });
    expect(isFiltered(narrowed)).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, q: '   ' })).toBe(false);
  });

  test('a source parameter reads only a known kind and an id', () => {
    expect(sourceFromParam(`message:${ref}`)).toEqual({ kind: 'message', refId: ref });
    expect(sourceFromParam(`direct:${ref}`)).toBeNull();
    expect(sourceFromParam('message:not-an-id')).toBeNull();
    expect(sourceFromParam(null)).toBeNull();
    expect(newDecisionHref(ws, { kind: 'issue', refId: ref })).toBe(
      `/workspaces/${ws}/decisions/new?from=issue:${ref}`,
    );
    expect(newDecisionHref(ws)).toBe(`/workspaces/${ws}/decisions/new`);
  });

  test('only a shown source leads anywhere', () => {
    const source = {
      kind: 'issue' as const,
      state: 'shown' as const,
      refId: ref,
      channelId: null,
      threadId: null,
      issueId: null,
      projectId: null,
    };
    expect(sourceHref(ws, source)).toBe(`/workspaces/${ws}/issues/${ref}`);
    expect(sourceHref(ws, { ...source, state: 'hidden', refId: null })).toBeNull();
    expect(sourceHref(ws, { ...source, state: 'gone' })).toBeNull();
    expect(sourceHref(ws, { ...source, kind: 'reply', threadId: ws })).toBe(
      `/workspaces/${ws}/spaces/threads/${ws}#reply-${ref}`,
    );
    expect(sourceHref(ws, { ...source, kind: 'message' })).toBeNull();
  });

  test('options with words are sent, trimmed, a blank reason as none', () => {
    expect(
      optionsToSend([
        { label: ' Friday ', chosen: true, reason: '  ' },
        { label: '   ', chosen: false, reason: 'ignored' },
        { label: 'Monday', chosen: false, reason: ' too soon ' },
      ]),
    ).toEqual([
      { label: 'Friday', chosen: true, reason: null },
      { label: 'Monday', chosen: false, reason: 'too soon' },
    ]);
  });

  test('verify words warn only when something was changed or is missing', () => {
    expect(verifyWords('proposed')).toBeNull();
    expect(verifyWords('intact')?.warn).toBe(false);
    expect(verifyWords('changed')?.warn).toBe(true);
    expect(verifyWords('event_altered')?.warn).toBe(true);
    expect(verifyWords('event_missing')?.warn).toBe(true);
  });

  test('a revisit day is due on or before today', () => {
    expect(revisitIsDue('2026-12-26', '2026-12-26')).toBe(true);
    expect(revisitIsDue('2026-12-27', '2026-12-26')).toBe(false);
    expect(revisitIsDue(null, '2026-12-26')).toBe(false);
  });
});

describe('Sapha’s decision draft', () => {
  test('keeps a title and a statement, trims, and caps the options', () => {
    const draft = keepDecisionDraft({
      title: '  Ship   on Fridays ',
      statement: ' We ship on Fridays. ',
      rationale: '   ',
      options: [
        ...Array.from({ length: 14 }, (_, n) => ({ label: `Day ${n}`, chosen: n === 0 })),
        { label: '   ', chosen: true },
      ],
    });
    expect(draft?.title).toBe('Ship on Fridays');
    expect(draft?.statement).toBe('We ship on Fridays.');
    expect(draft?.rationale).toBeNull();
    expect(draft?.options.length).toBeLessThanOrEqual(10);
    expect(draft?.options.every((option) => option.label.length > 0)).toBe(true);
  });

  test('is nothing without a title or a statement', () => {
    expect(keepDecisionDraft({ title: ' ', statement: 'Something' })).toBeNull();
    expect(keepDecisionDraft({ title: 'Something', statement: '  ' })).toBeNull();
  });
});

describe('the Decisions to revisit card on Home', () => {
  test('stays away until you own a decision with a revisit day', () => {
    expect(revisitCardShown({ isPending: true, isError: false, count: 0 })).toBe(false);
    expect(revisitCardShown({ isPending: false, isError: false, count: 0 })).toBe(false);
    expect(revisitCardShown({ isPending: false, isError: false, count: 2 })).toBe(true);
  });

  test('shows when the list could not be had, rather than hiding a failure', () => {
    expect(revisitCardShown({ isPending: false, isError: true, count: 0 })).toBe(true);
  });
});
