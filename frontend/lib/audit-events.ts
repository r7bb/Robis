/**
 * Plain-language phrasing for audit events.
 *
 * Shared by the activity feed and the security view, so an event reads the
 * same in both. Built from the stored payload, never by refetching what it
 * names: an entry has to stay truthful after the issue is deleted or the
 * title changes, so it says what the values were at the time.
 *
 * Each line is said in the reader's language (C9), English unless told;
 * names, keys and titles stay as they were written.
 */

import {
  type AgendaStep,
  AUTO_CLOSE_REASON,
  WORKFLOW_CATALOGUE,
  type WorkflowKey,
} from '@robis/shared';
import { INTEREST_PHRASES } from './audit-interests.ts';
import { MOTION_PHRASES } from './audit-motions.ts';
import { RESOLUTION_PHRASES } from './audit-resolutions.ts';
import type { Locale } from './i18n/locales.ts';
import { en, type MessageKey } from './i18n/messages/en.ts';
import { type PluralKey, translate, translatePlural, type Vars } from './i18n/translate.ts';

type Payload = Record<string, unknown>;
type Phrase = (payload: Payload, locale: Locale) => string;

const say = (locale: Locale, key: MessageKey, vars?: Vars) => translate(locale, key, vars);

function text(payload: Payload, key: string): string | undefined {
  const value = payload[key];
  return typeof value === 'string' ? value : undefined;
}

/** Where a stored value (a status, a role, a health) has a name in the message files. */
const LABEL_KEYS = ['status', 'role', 'update', 'initiative.status'] as const;

/**
 * A stored value as words: "in review" for IN_REVIEW. English writes out
 * the stored name, as it always has; another language takes the name the
 * message files give a status, role, update health or initiative status,
 * and writes out anything else.
 */
export function valueLabel(value: string | undefined, locale: Locale = 'en'): string {
  if (!value) return say(locale, 'audit.unknown');
  if (locale !== 'en') {
    const key = LABEL_KEYS.map((group) => `${group}.${value}`).find((k) => Object.hasOwn(en, k));
    if (key) return say(locale, key as MessageKey).toLocaleLowerCase(locale);
  }
  return value.toLowerCase().replaceAll('_', ' ');
}

/** A phrase that names what it acted on when the payload knows: "deleted the label bug". */
function named(locale: Locale, key: MessageKey, value: string | undefined): string {
  const prefix = say(locale, key);
  return value ? `${prefix} ${value}` : prefix;
}

/** An issue by its key, with its title when known: "WEB-4 · Fix the login". */
function issue(payload: Payload, locale: Locale, key: MessageKey): string {
  const title = text(payload, 'title');
  const line = say(locale, key, { issue: issueKey(payload, locale) });
  return `${line}${title ? ` · ${title}` : ''}`;
}

const issueKey = (payload: Payload, locale: Locale) =>
  text(payload, 'key') ?? say(locale, 'audit.anIssue');

function channel(payload: Payload, locale: Locale, key: MessageKey): string {
  const name = text(payload, 'name');
  return say(locale, key, { channel: name ? `#${name}` : say(locale, 'audit.aChannel') });
}

/**
 * Who a member event is about. Newer events carry the username; events
 * written before usernames existed carry an email, shown as it was recorded.
 */
function who(payload: Payload, locale: Locale): string {
  const username = text(payload, 'username');
  if (username) return `@${username}`;
  return text(payload, 'email') ?? say(locale, 'audit.aMember');
}

/**
 * An issue, decision or document given to a seat, or taken back: by the
 * seat's name, with the item's key or title when the entry has them (a
 * decision's history line has neither, and says only that the seat changed).
 */
function seatOwnerSet(payload: Payload, locale: Locale): string {
  const seat = text(payload, 'seat');
  const line = seat
    ? say(locale, 'audit.seat.ownerSet', { seat })
    : Object.hasOwn(payload, 'seatId')
      ? say(locale, 'audit.seat.ownerCleared')
      : say(locale, 'audit.seat.ownerChanged');
  const item = text(payload, 'key') ?? text(payload, 'title');
  return item ? `${line} · ${item}` : line;
}

/** Someone's service hours, by the day and hours the event recorded: "approved 2.5 hours for @sam on 2026-10-03". */
const serviceHours =
  (key: MessageKey): Phrase =>
  (p, locale) => {
    const hours = p.hours;
    return say(locale, key, {
      who: who(p, locale),
      hours: typeof hours === 'number' ? String(hours) : say(locale, 'audit.unknown'),
      day: text(p, 'servedOn') ?? say(locale, 'audit.unknown'),
    });
  };

/** The service hours goal set to a number of hours, cleared, or (an entry without one) changed. */
const serviceHoursGoal: Phrase = (p, locale) => {
  if (typeof p.hours === 'number') {
    return translatePlural(locale, 'audit.serviceHoursGoal.set', p.hours);
  }
  return say(
    locale,
    p.hours === null ? 'audit.serviceHoursGoal.cleared' : 'audit.serviceHoursGoal.changed',
  );
};

/** A seat's handover, by the seat's name as the event recorded it. */
const seatHandover =
  (key: MessageKey): Phrase =>
  (p, locale) =>
    say(locale, key, { name: text(p, 'name') ?? say(locale, 'audit.unknown') });

/** What a removal names, each with its own words in every language. */
type Removable = 'picture' | 'thread' | 'spaceReply' | 'comment' | 'message';

function removal(payload: Payload, locale: Locale, what: Removable): string {
  return payload.moderated === true
    ? say(locale, `audit.removedTheirs.${what}`)
    : say(locale, `audit.deleted.${what}`);
}

function count(payload: Payload, key: string): number | undefined {
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function names(payload: Payload, key: string): string[] {
  const value = payload[key];
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

const counted = (locale: Locale, key: PluralKey, n: number) => translatePlural(locale, key, n);

/** Minutes as people write them on a timesheet: 45m, 2h, 1h 30m. */
function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** A workflow by the name the Automations page gives it. */
function workflow(payload: Payload, locale: Locale): string {
  const key = text(payload, 'key') ?? text(payload, 'workflow');
  return key && Object.hasOwn(WORKFLOW_CATALOGUE, key)
    ? say(locale, 'audit.workflowName', { name: WORKFLOW_CATALOGUE[key as WorkflowKey].name })
    : say(locale, 'audit.aWorkflow');
}

function workflowChange(p: Payload, locale: Locale): string {
  const vars = { workflow: workflow(p, locale) };
  if (p.paused === true) return say(locale, 'audit.workflow.paused', vars);
  if (p.paused === false) return say(locale, 'audit.workflow.resumed', vars);
  if (p.enabled === true) return say(locale, 'audit.workflow.on', vars);
  if (p.enabled === false) return say(locale, 'audit.workflow.off', vars);
  return say(locale, 'audit.workflow.changed', vars);
}

function labelsChanged(p: Payload, locale: Locale): string {
  const added = names(p, 'added');
  if (added.length > 0) return say(locale, 'audit.labels.added', { labels: added.join(', ') });
  return names(p, 'labels').length > 0
    ? say(locale, 'audit.labels.changed')
    : say(locale, 'audit.labels.cleared');
}

const IMPORT_SOURCES = ['csv', 'github', 'robis'] as const;
type ImportSource = (typeof IMPORT_SOURCES)[number];

function imported(p: Payload, locale: Locale): string {
  const made = count(p, 'created');
  const source = text(p, 'source');
  const what =
    made === undefined
      ? say(locale, 'audit.imported')
      : counted(locale, 'audit.importedCount', made);
  if (!source || !(IMPORT_SOURCES as readonly string[]).includes(source)) return what;
  const from = say(locale, `audit.source.${source as ImportSource}`);
  return say(locale, 'audit.importedFrom', { what, source: from });
}

function releaseUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  if (name) return say(locale, 'audit.release.renamed', { name });
  return Object.hasOwn(p, 'targetOn')
    ? say(locale, 'audit.release.targetMoved')
    : say(locale, 'audit.release.edited');
}

/** "renamed the initiative A to B", "marked the initiative A done", or which was edited. */
function initiativeUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  const status = text(p, 'status');
  if (name && from && from !== name) {
    return status
      ? say(locale, 'audit.initiative.renamedMarked', {
          from,
          name,
          status: valueLabel(status, locale),
        })
      : say(locale, 'audit.initiative.renamed', { from, name });
  }
  if (name && status) {
    return say(locale, 'audit.initiative.marked', { name, status: valueLabel(status, locale) });
  }
  return named(locale, 'audit.initiative.edited', name);
}

/** "made the board Web wait on the board Brand", or as much of it as is known. */
function boardWait(p: Payload, locale: Locale, key: MessageKey): string {
  const board = (field: string) => {
    const name = text(p, field);
    return name ? say(locale, 'audit.theBoard', { name }) : say(locale, 'audit.aBoard');
  };
  return say(locale, key, { blocked: board('blocked'), blocker: board('blocker') });
}

/** "added the board Web to the initiative Launch", or as much of it as is known. */
function initiativeBoard(p: Payload, locale: Locale, key: MessageKey): string {
  const board = text(p, 'projectName');
  const name = text(p, 'name');
  return say(locale, key, {
    board: board ? say(locale, 'audit.theBoard', { name: board }) : say(locale, 'audit.aBoard'),
    initiative: name
      ? say(locale, 'audit.theInitiative', { name })
      : say(locale, 'audit.anInitiative'),
  });
}

/** "renamed the milestone A to B", "moved the target day of the milestone B", or that it was edited. */
function milestoneUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name) return say(locale, 'audit.milestone.renamed', { from, name });
  if (name && Object.hasOwn(p, 'targetOn')) {
    return say(locale, 'audit.milestone.dayMoved', { name });
  }
  return named(locale, 'audit.milestone.edited', name);
}

/** "renamed the field A to B", or that one of a board's own fields was changed. */
function boardFieldUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name)
    return say(locale, 'audit.board_field.renamed', { from, name });
  return named(locale, 'audit.board_field.edited', name);
}

/** "set Customer tier on WEB-4", or plainly that the issue was edited. */
function issueField(p: Payload, locale: Locale, key: MessageKey): string {
  const field = text(p, 'field');
  return field
    ? say(locale, key, { field, issue: issueKey(p, locale) })
    : say(locale, 'audit.issue.updated', { issue: issueKey(p, locale) });
}

/** "renamed the issue type A to B", or that one was changed. */
function issueTypeUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name) return say(locale, 'audit.issue_type.renamed', { from, name });
  return named(locale, 'audit.issue_type.edited', name);
}

/** "renamed the status A to B", or that one of a board's own statuses was changed. */
function boardStateUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name)
    return say(locale, 'audit.board_state.renamed', { from, name });
  return named(locale, 'audit.board_state.edited', name);
}

function labelUpdated(p: Payload, locale: Locale): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name) return say(locale, 'audit.label.renamed', { from, name });
  return named(locale, 'audit.label.edited', name);
}

/** A change to a board's public request form, naming the board. */
function formChange(p: Payload, locale: Locale, key: MessageKey): string {
  const board = text(p, 'name');
  const what = say(locale, key);
  return board ? say(locale, 'audit.form.for', { what, board }) : what;
}

function timeLogged(p: Payload, locale: Locale): string {
  const minutes = count(p, 'minutes');
  return minutes === undefined
    ? say(locale, 'audit.time.loggedAny')
    : say(locale, 'audit.time.logged', { time: duration(minutes) });
}

function timeRemoved(p: Payload, locale: Locale): string {
  const minutes = count(p, 'minutes');
  return minutes === undefined
    ? say(locale, 'audit.time.removedAny')
    : say(locale, 'audit.time.removed', { time: duration(minutes) });
}

/** "renamed the view A to B": an unknown old name leaves no double space behind. */
function renamed(p: Payload, locale: Locale, key: MessageKey): string {
  return say(locale, key, {
    from: text(p, 'from') ?? '',
    to: text(p, 'to') ?? say(locale, 'audit.somethingNew'),
  }).replace('  ', ' ');
}

/**
 * A dashboard by name once it is shared; a private one is never named, as
 * the trail keeps no name for it.
 */
function dashboardLine(
  p: Payload,
  locale: Locale,
  change: 'created' | 'updated' | 'deleted',
): string {
  const name = text(p, 'name');
  if (!name) return say(locale, `audit.dashboard.${change}Private` as const);
  return named(locale, `audit.dashboard.${change}` as const, name);
}

/** A fixed line, the same whatever the payload says. */
const fixed =
  (key: MessageKey): Phrase =>
  (_p, locale) =>
    say(locale, key);

/** An issue linked to a risk or taken off it: "linked WEB-12 to RISK-3". */
function riskIssue(p: Payload, locale: Locale, key: MessageKey): string {
  return say(locale, key, {
    issue: text(p, 'issueKey') ?? say(locale, 'audit.risk.anIssue'),
    risk: text(p, 'key') ?? say(locale, 'audit.risk.aRisk'),
  });
}

/** A decision by its key, with its title when known: "decided DEC-3 · Use Postgres". */
const deciding =
  (key: MessageKey): Phrase =>
  (p, locale) => {
    const title = text(p, 'title');
    return `${named(locale, key, text(p, 'key'))}${title ? ` · ${title}` : ''}`;
  };

/** A line naming what it acted on by one payload field, when there is one. */
const naming =
  (key: MessageKey, field = 'name'): Phrase =>
  (p, locale) =>
    named(locale, key, text(p, field));

/**
 * The work around issues: labels, time, triage, workflows, releases and the
 * rest. Kept apart from the older phrases only to keep each table readable.
 */
const WORK_PHRASES: Record<string, Phrase> = {
  'project.demo_filled': fixed('audit.project.demo_filled'),
  // Who may read a board (private boards): the people stay unnamed in the sentence.
  'project.made_private': fixed('audit.project.made_private'),
  'project.made_public': fixed('audit.project.made_public'),
  'project.person_added': fixed('audit.project.person_added'),
  'project.person_removed': fixed('audit.project.person_removed'),
  'project.admin_joined': fixed('audit.project.admin_joined'),
  'issue.labels_changed': labelsChanged,
  'issue.blocker_added': fixed('audit.issue.blocker_added'),
  'issue.blocker_removed': fixed('audit.issue.blocker_removed'),
  'issue.related_added': fixed('audit.issue.related_added'),
  'issue.related_removed': fixed('audit.issue.related_removed'),
  'issue.customer_request_added': (p, l) =>
    say(l, 'audit.issue.customer_request_added', {
      customer: text(p, 'name') ?? say(l, 'audit.aCustomer'),
    }),
  'issue.customer_request_removed': (p, l) =>
    say(l, 'audit.issue.customer_request_removed', {
      customer: text(p, 'name') ?? say(l, 'audit.aCustomer'),
    }),
  'customer.renamed': (p, l) => {
    const name = text(p, 'name');
    const from = text(p, 'from');
    return name && from
      ? say(l, 'audit.customer.renamed', { from, name })
      : say(l, 'audit.customer.renamedAny');
  },
  'customer.deleted': naming('audit.customer.deleted'),
  'initiative.created': naming('audit.initiative.created'),
  'initiative.updated': initiativeUpdated,
  'initiative.deleted': naming('audit.initiative.deleted'),
  'initiative.project_added': (p, l) => initiativeBoard(p, l, 'audit.initiative.boardAdded'),
  'initiative.project_removed': (p, l) => initiativeBoard(p, l, 'audit.initiative.boardRemoved'),
  'decision.proposed': deciding('audit.decision.proposed'),
  'decision.edited': deciding('audit.decision.edited'),
  'decision.decided': deciding('audit.decision.decided'),
  'decision.superseded': deciding('audit.decision.superseded'),
  'decision.reversed': deciding('audit.decision.reversed'),
  'decision.source_added': deciding('audit.decision.sourceAdded'),
  'decision.dissent_added': deciding('audit.decision.dissentAdded'),
  // The risk register: by its key and title, as decisions.
  'risk.created': deciding('audit.risk.created'),
  'risk.updated': deciding('audit.risk.updated'),
  // Surveys, by title. Answering is never in the trail.
  'survey.created': naming('audit.survey.created', 'title'),
  'survey.reminded': naming('audit.survey.reminded', 'title'),
  'survey.closed': naming('audit.survey.closed', 'title'),
  // The skills matrix, by the skill's name. A rating's level is never in the trail.
  'skill.added': naming('audit.skill.added'),
  'skill.changed': naming('audit.skill.changed'),
  'skill.removed': naming('audit.skill.removed'),
  'skill.rated': naming('audit.skill.rated'),
  'skill.batch_added': fixed('audit.skill.batchAdded'),
  // The register of board committees, by the committee's name; never who sits on it.
  'committee.added': naming('audit.committee.added'),
  'committee.changed': naming('audit.committee.changed'),
  'committee.removed': naming('audit.committee.removed'),
  // The register of delegated authority, by what is delegated; never its limit or source.
  'delegation.added': naming('audit.delegation.added', 'what'),
  'delegation.changed': naming('audit.delegation.changed', 'what'),
  'delegation.ended': naming('audit.delegation.ended', 'what'),
  // An issue linked to a risk or taken off it: both by their keys, never their words.
  'risk.issue_linked': (p, l) => riskIssue(p, l, 'audit.risk.issueLinked'),
  'risk.issue_unlinked': (p, l) => riskIssue(p, l, 'audit.risk.issueUnlinked'),
  'charter.chosen': (p, l) =>
    say(l, 'audit.charter.chosen', {
      title: text(p, 'title') ?? say(l, 'audit.charter.aDocument'),
    }),
  'charter.cleared': (p, l) =>
    say(l, 'audit.charter.cleared', {
      title: text(p, 'title') ?? say(l, 'audit.charter.aDocument'),
    }),
  'charter.agreed': (p, l) =>
    say(l, p.again === true ? 'audit.charter.agreedAgain' : 'audit.charter.agreed'),
  'issue.time_logged': timeLogged,
  'issue.time_removed': timeRemoved,
  'issue.proposal_made': (p, l) => say(l, 'audit.issue.proposal_made', { issue: issueKey(p, l) }),
  'issue.proposal_approved': fixed('audit.issue.proposal_approved'),
  'issue.proposal_declined': fixed('audit.issue.proposal_declined'),
  'issue.triage_accepted': fixed('audit.issue.triage_accepted'),
  'issue.triage_declined': fixed('audit.issue.triage_declined'),
  'issue.triage_duplicate': naming('audit.issue.triage_duplicate', 'of'),
  'issue.triage_snoozed': (p, l) => issue(p, l, 'audit.issue.triage_snoozed'),
  'issue.triage_unsnoozed': (p, l) => issue(p, l, 'audit.issue.triage_unsnoozed'),
  'issue.marked_duplicate': (p, l) => issue(p, l, 'audit.issue.marked_duplicate'),
  'issue.unmarked_duplicate': (p, l) => issue(p, l, 'audit.issue.unmarked_duplicate'),
  'issue.duplicate_added': (p, l) => issue(p, l, 'audit.issue.duplicate_added'),
  'issue.duplicate_removed': (p, l) => issue(p, l, 'audit.issue.duplicate_removed'),
  'issues.imported': imported,
  'comment.pinned': fixed('audit.comment.pinned'),
  'comment.unpinned': fixed('audit.comment.unpinned'),
  'attachment.added': (p, l) =>
    typeof p.commentId === 'string'
      ? say(l, 'audit.attachment.toComment')
      : say(l, 'audit.attachment.toIssue'),
  'attachment.deleted': (p, l) => removal(p, l, 'picture'),
  'label.created': naming('audit.label.created'),
  'label.updated': labelUpdated,
  'label.deleted': naming('audit.label.deleted'),
  'label.merged': (p, l) => {
    const from = text(p, 'name');
    const into = text(p, 'into');
    return from && into
      ? say(l, 'audit.label.merged', { from, into })
      : say(l, 'audit.label.mergedAny');
  },
  'issue_template.created': naming('audit.issue_template.created'),
  'issue_template.removed': naming('audit.issue_template.removed'),
  'board_template.created': naming('audit.board_template.created'),
  'board_template.removed': naming('audit.board_template.removed'),
  'document_template.created': naming('audit.document_template.created'),
  'document_template.updated': naming('audit.document_template.updated'),
  'document_template.removed': naming('audit.document_template.removed'),
  'dashboard.created': (p, l) => dashboardLine(p, l, 'created'),
  'dashboard.updated': (p, l) => dashboardLine(p, l, 'updated'),
  'dashboard.deleted': (p, l) => dashboardLine(p, l, 'deleted'),
  'saved_view.created': naming('audit.saved_view.created'),
  'saved_view.renamed': (p, l) => renamed(p, l, 'audit.saved_view.renamed'),
  'saved_view.deleted': naming('audit.saved_view.deleted'),
  'repeat.created': naming('audit.repeat.created', 'title'),
  'repeat.removed': naming('audit.repeat.removed', 'title'),
  'cycle.created': naming('audit.cycle.created'),
  'cycle.removed': naming('audit.cycle.removed'),
  'milestone.created': naming('audit.milestone.created'),
  'milestone.updated': milestoneUpdated,
  'milestone.reordered': fixed('audit.milestone.reordered'),
  'milestone.deleted': naming('audit.milestone.deleted'),
  'retro.started': naming('audit.retro.started'),
  'retro.closed': fixed('audit.retro.closed'),
  'retro.card_to_issue': naming('audit.retro.card_to_issue', 'key'),
  'retro.card_to_decision': fixed('audit.retro.card_to_decision'),
  'proof.published': fixed('audit.proof.published'),
  'proof.unpublished': fixed('audit.proof.unpublished'),
  'board_state.created': naming('audit.board_state.created'),
  'board_state.updated': boardStateUpdated,
  'board_state.reordered': fixed('audit.board_state.reordered'),
  'board_state.deleted': naming('audit.board_state.deleted'),
  'board_field.created': naming('audit.board_field.created'),
  'board_field.updated': boardFieldUpdated,
  'board_field.reordered': fixed('audit.board_field.reordered'),
  'board_field.deleted': naming('audit.board_field.deleted'),
  'issue_type.started': fixed('audit.issue_type.started'),
  'issue_type.created': naming('audit.issue_type.created'),
  'issue_type.updated': issueTypeUpdated,
  'issue_type.archived': naming('audit.issue_type.archived'),
  'issue_type.restored': naming('audit.issue_type.restored'),
  'issue_type.reordered': fixed('audit.issue_type.reordered'),
  'project.issue_types_set': (p, l) => formChange(p, l, 'audit.project.issueTypesSet'),
  'automation.created': naming('audit.automation.created'),
  'automation.updated': naming('audit.automation.updated'),
  'automation.deleted': naming('audit.automation.deleted'),
  'automation.hook_rotated': naming('audit.automation.hookRotated'),
  'automation.hook_revoked': naming('audit.automation.hookRevoked'),
  'workflow.changed': workflowChange,
  'workflow.paused': (p, l) => say(l, 'audit.workflow.autoPaused', { workflow: workflow(p, l) }),
  'workflow.all_paused': fixed('audit.workflow.all_paused'),
  'workflow.all_resumed': fixed('audit.workflow.all_resumed'),
  'project.workflow_approver_set': fixed('audit.project.workflow_approver_set'),
  'project.update_drafted': fixed('audit.project.update_drafted'),
  'project.update_draft_discarded': fixed('audit.project.update_draft_discarded'),
  'project.update_posted': (p, l) => {
    const health = text(p, 'health');
    return health
      ? say(l, 'audit.project.update_postedHealth', { health: valueLabel(health, l) })
      : say(l, 'audit.project.update_posted');
  },
  'project.update_removed': fixed('audit.project.update_removed'),
  'project.dependency_added': (p, l) => boardWait(p, l, 'audit.project.dependencyAdded'),
  'project.dependency_removed': (p, l) => boardWait(p, l, 'audit.project.dependencyRemoved'),
  'release.created': naming('audit.release.created'),
  'release.updated': releaseUpdated,
  'release.removed': naming('audit.release.removed'),
  'release.shipped': naming('audit.release.shipped'),
  'release.published': naming('audit.release.published'),
  'release.publication_updated': naming('audit.release.publication_updated'),
  'release.unpublished': naming('audit.release.unpublished'),
  'release.taken_down': naming('audit.release.unpublished'),
  'request_form.enabled': (p, l) => formChange(p, l, 'audit.form.enabled'),
  'request_form.updated': (p, l) => formChange(p, l, 'audit.form.updated'),
  'request_form.disabled': (p, l) => formChange(p, l, 'audit.form.disabled'),
  'request_form.rotated': (p, l) => formChange(p, l, 'audit.form.rotated'),
  'idea_page.enabled': (p, l) => formChange(p, l, 'audit.ideas.enabled'),
  'idea_page.disabled': (p, l) => formChange(p, l, 'audit.ideas.disabled'),
  'idea_page.rotated': (p, l) => formChange(p, l, 'audit.ideas.rotated'),
  'idea.shown': (p, l) => formChange(p, l, 'audit.ideas.shown'),
  'idea.hidden': (p, l) => formChange(p, l, 'audit.ideas.hidden'),
  'idea.linked': (p, l) => formChange(p, l, 'audit.ideas.linked'),
  'idea.edited': (p, l) => formChange(p, l, 'audit.ideas.edited'),
  'idea.deleted': (p, l) => formChange(p, l, 'audit.ideas.deleted'),
  'idea.email_forgotten': fixed('audit.ideas.emailForgotten'),
  'email_in.enabled': (p, l) => formChange(p, l, 'audit.emailIn.enabled'),
  'email_in.disabled': (p, l) => formChange(p, l, 'audit.emailIn.disabled'),
  'email_in.rotated': (p, l) => formChange(p, l, 'audit.emailIn.rotated'),
  'workspace.email_domain_set': fixed('audit.emailIn.domainSet'),
  'workspace.changelog_published': fixed('audit.workspace.changelog_published'),
  'workspace.changelog_unpublished': fixed('audit.workspace.changelog_unpublished'),
  'workspace.changelog_taken_down': fixed('audit.workspace.changelog_unpublished'),
  'meeting.notes_saved': fixed('audit.meeting.notes_saved'),
  'github.connected': fixed('audit.github.connected'),
  'github.disconnected': fixed('audit.github.disconnected'),
  'chat.connected': naming('audit.chat.connected', 'app'),
  'chat.updated': naming('audit.chat.updated', 'app'),
  'chat.disconnected': naming('audit.chat.disconnected', 'app'),
  'chat.feed_added': naming('audit.chat.feed_added', 'name'),
  'chat.feed_changed': naming('audit.chat.feed_changed', 'app'),
  'chat.feed_removed': naming('audit.chat.feed_removed', 'app'),
  'chat.member_linked': naming('audit.chat.member_linked', 'app'),
  'chat.member_unlinked': naming('audit.chat.member_unlinked', 'app'),
  'webhook.created': naming('audit.webhook.created', 'host'),
  'webhook.updated': fixed('audit.webhook.updated'),
  'webhook.deleted': naming('audit.webhook.deleted', 'host'),
  'workspace.assist_enabled': (p, l) =>
    p.enabled === true ? say(l, 'audit.assist.on') : say(l, 'audit.assist.off'),
  'workspace.export_requested': fixed('audit.workspace.export_requested'),
  'workspace.export_ready': fixed('audit.workspace.export_ready'),
  'workspace.export_link': fixed('audit.workspace.export_link'),
  'workspace.export_downloaded': fixed('audit.workspace.export_downloaded'),
};

function spaceUpdated(p: Payload, locale: Locale): string {
  const from = text(p, 'name');
  const to = text(p, 'renamedTo');
  if (to) {
    return from
      ? say(locale, 'audit.space.renamed', { from, to })
      : say(locale, 'audit.space.renamedAny', { to });
  }
  return named(locale, 'audit.space.edited', from);
}

function documentMoved(p: Payload, locale: Locale): string {
  const what = named(locale, 'audit.document.moved', text(p, 'title'));
  const to = text(p, 'to');
  if (to) return say(locale, 'audit.document.movedInside', { what, to });
  return p.parentId === null ? say(locale, 'audit.document.movedTop', { what }) : what;
}

const RESPONSES = ['yes', 'no', 'maybe'] as const;
type Response = (typeof RESPONSES)[number];

function meetingResponded(p: Payload, locale: Locale): string {
  const response = text(p, 'response');
  const meeting = text(p, 'title') ?? say(locale, 'audit.aMeeting');
  if (!response) return say(locale, 'audit.meeting.answeredPlain', { meeting });
  const answer = (RESPONSES as readonly string[]).includes(response)
    ? say(locale, `audit.response.${response as Response}`)
    : response;
  return say(locale, 'audit.meeting.answered', { response: answer, meeting });
}

/** "changed @ada from member to admin", "moved WEB-4 from to do to done". */
function moved(p: Payload, locale: Locale, key: MessageKey, subject: string): string {
  return say(locale, key, {
    subject,
    from: valueLabel(text(p, 'from'), locale),
    // Into one of its board's own statuses: by that one's name.
    to: text(p, 'state') ?? valueLabel(text(p, 'to'), locale),
  });
}

/** A member event that names who it was about and the role they were given. */
const asRole =
  (key: MessageKey): Phrase =>
  (p, l) =>
    say(l, key, { who: who(p, l), role: valueLabel(text(p, 'role'), l) });

/** A member or agent event that names who it was about. */
const about =
  (key: MessageKey): Phrase =>
  (p, l) =>
    say(l, key, { who: who(p, l) });

/**
 * What the observer looked at: a member's record and its days, or a part of
 * the page. Courses are gone from the app; kept so older trail rows still read.
 */
function observerViewed(p: Payload, l: Locale): string {
  const view = text(p, 'view');
  if (view === 'record') {
    const from = text(p, 'from');
    const to = text(p, 'to');
    return from && to
      ? say(l, 'audit.observer.recordDays', { who: who(p, l), from, to })
      : say(l, 'audit.observer.record', { who: who(p, l) });
  }
  if (view === 'checkins') return say(l, 'audit.observer.checkins');
  if (view === 'decisions') return say(l, 'audit.observer.decisions');
  return say(l, 'audit.observer.overview');
}

/** A switch turned on or off by the payload's `enabled`. */
const turned =
  (on: MessageKey, off: MessageKey): Phrase =>
  (p, l) =>
    say(l, p.enabled === true ? on : off);

/** A line that reads one way when a moderator took someone else's down. */
const takenDown =
  (theirs: MessageKey, own: MessageKey): Phrase =>
  (p, l) =>
    say(l, p.moderated === true ? theirs : own);

/** One phrasing per event type. */
const PHRASES: Record<string, Phrase> = {
  'agent.created': about('audit.agent.created'),
  'agent.token_issued': about('audit.agent.token_issued'),
  'agent.token_revoked': about('audit.agent.token_revoked'),
  'agent.removed': about('audit.agent.removed'),
  'agent.renamed': (p, l) => renamed(p, l, 'audit.agent.renamed'),
  'space.created': naming('audit.space.created'),
  'space.updated': spaceUpdated,
  'space.archived': naming('audit.space.archived'),
  'space.unarchived': naming('audit.space.unarchived'),
  'space.thread_pinned': fixed('audit.space.thread_pinned'),
  'space.thread_unpinned': fixed('audit.space.thread_unpinned'),
  'space.issue_linked': fixed('audit.space.issue_linked'),
  'space.issue_unlinked': fixed('audit.space.issue_unlinked'),
  'space.thread_marked_duplicate': fixed('audit.space.thread_marked_duplicate'),
  'space.thread_unmarked_duplicate': fixed('audit.space.thread_unmarked_duplicate'),
  'space.thread_created': (p, l) => {
    const space = text(p, 'space');
    return space
      ? say(l, 'audit.space.thread_createdIn', { space })
      : say(l, 'audit.space.thread_created');
  },
  'space.thread_deleted': (p, l) => removal(p, l, 'thread'),
  'space.thread_edited': (p, l) =>
    p.titleChanged === true && p.bodyChanged !== true
      ? say(l, 'audit.space.thread_retitled')
      : say(l, 'audit.space.thread_edited'),
  'space.replied': fixed('audit.space.replied'),
  'space.reply_deleted': (p, l) => removal(p, l, 'spaceReply'),
  'space.reply_edited': fixed('audit.space.reply_edited'),
  'issue.created': (p, l) => issue(p, l, 'audit.issue.created'),
  'issue.status_changed': (p, l) =>
    // Closed by the board's auto-close: why, rather than where from.
    p.reason === AUTO_CLOSE_REASON && typeof p.afterDays === 'number'
      ? say(l, 'audit.issue.closed_untouched', { subject: issueKey(p, l), days: p.afterDays })
      : moved(p, l, 'audit.issue.status_changed', issueKey(p, l)),
  'issue.updated': (p, l) => say(l, 'audit.issue.updated', { issue: issueKey(p, l) }),
  'handoff.created': (p, l) => issue(p, l, 'audit.handoff.created'),
  'handoff.cancelled': (p, l) => issue(p, l, 'audit.handoff.cancelled'),
  'handoff.picked_up': (p, l) => issue(p, l, 'audit.handoff.picked_up'),
  'handoff.finished': (p, l) => issue(p, l, 'audit.handoff.finished'),
  'issue.field_set': (p, l) => issueField(p, l, 'audit.issue.field_set'),
  'issue.field_cleared': (p, l) => issueField(p, l, 'audit.issue.field_cleared'),
  'issue.deleted': (p, l) => issue(p, l, 'audit.issue.deleted'),
  'issue.restored': (p, l) => issue(p, l, 'audit.issue.restored'),
  'issue.approved': (p, l) => say(l, 'audit.issue.approved', { issue: issueKey(p, l) }),
  'issue.sent_back': (p, l) => say(l, 'audit.issue.sent_back', { issue: issueKey(p, l) }),
  'issue.purged': (p, l) => issue(p, l, 'audit.issue.purged'),
  'trash.emptied': (p, l) =>
    typeof p.count === 'number'
      ? counted(l, 'audit.trashEmptied', p.count)
      : say(l, 'audit.trashEmptied.some'),
  'project.created': naming('audit.project.created'),
  'project.updated': naming('audit.project.updated'),
  'project.deleted': naming('audit.project.deleted'),
  'workspace.created': fixed('audit.workspace.created'),
  'workspace.updated': fixed('audit.workspace.updated'),
  'workspace.two_factor_required': (p, l) =>
    say(l, p.required === true ? 'audit.twoFactor.on' : 'audit.twoFactor.off'),
  'workspace.days_off': (p, l) =>
    typeof p.count === 'number' && p.count > 0
      ? counted(l, 'audit.daysOff', p.count)
      : say(l, 'audit.daysOff.cleared'),
  'workspace.resolve_targets': (p, l) =>
    Array.isArray(p.priorities) && p.priorities.length > 0
      ? say(l, 'audit.resolveTargets.set')
      : say(l, 'audit.resolveTargets.cleared'),
  'workspace.stories_enabled': turned('audit.stories.on', 'audit.stories.off'),
  'workspace.social_extras': turned('audit.socialExtras.on', 'audit.socialExtras.off'),
  'workspace.public_record_on': fixed('audit.publicRecord.on'),
  // Off takes every meeting notice down with it: how many, when any were up.
  'workspace.public_record_off': (p, l) =>
    typeof p.noticesWithdrawn === 'number' && p.noticesWithdrawn > 0
      ? counted(l, 'audit.publicRecord.offNotices', p.noticesWithdrawn)
      : say(l, 'audit.publicRecord.off'),
  'workspace.public_record_rotated': fixed('audit.publicRecord.rotated'),
  'workspace.usage_counts_on': fixed('audit.usageCounts.on'),
  'workspace.usage_counts_off': fixed('audit.usageCounts.off'),
  'workspace.proof_pages_enabled': turned('audit.proofPages.on', 'audit.proofPages.off'),
  'workspace.checkins_set': turned('audit.checkins.on', 'audit.checkins.off'),
  'workspace.checkins_cleared': fixed('audit.checkins.cleared'),
  // That someone answered, never what they said or about whom.
  'checkin.answered': fixed('audit.checkin.answered'),
  // Course mode and its observer are gone; these stay so older trail rows still read.
  'workspace.course_mode': turned('audit.course.on', 'audit.course.off'),
  'workspace.organization_mode': turned('audit.organization.on', 'audit.organization.off'),
  'workspace.organization_template': (p, l) =>
    say(l, 'audit.organization.template', {
      template: say(
        l,
        p.template === 'club'
          ? 'audit.organization.templateClub'
          : 'audit.organization.templateGovernment',
      ),
      seats: counted(l, 'audit.organization.seats', count(p, 'seatsAdded') ?? 0),
      dates: counted(l, 'audit.organization.dates', count(p, 'datesAdded') ?? 0),
    }),
  'course.observer_set': (p, l) =>
    say(l, p.observer === true ? 'audit.course.observerMade' : 'audit.course.observerEnded', {
      who: who(p, l),
    }),
  // What a course's observer looked at (D5), so the team sees each look.
  'observer.viewed': observerViewed,
  // Seats (O1): the seat by name; whose term it was from the event's personal fields.
  'seat.created': naming('audit.seat.created'),
  'seat.updated': naming('audit.seat.updated'),
  'seat.archived': naming('audit.seat.archived'),
  'seat.moved': (p, l) =>
    say(l, text(p, 'direction') === 'up' ? 'audit.seat.movedUp' : 'audit.seat.movedDown', {
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
    }),
  // Past the seat's limit of years in a row only when someone said to record it anyway.
  'seat.term_started': (p, l) =>
    say(l, p.pastLimit === true ? 'audit.seat.termStartedPastLimit' : 'audit.seat.termStarted', {
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
      who: who(p, l),
      from: text(p, 'startsOn') ?? say(l, 'audit.unknown'),
    }),
  'seat.term_ended': (p, l) =>
    say(l, 'audit.seat.termEnded', {
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
      who: who(p, l),
      day: text(p, 'endsOn') ?? say(l, 'audit.unknown'),
    }),
  'seat.owner_set': seatOwnerSet,
  // The organization calendar (O7): the yearly date by name.
  'org_date.created': naming('audit.orgDate.created'),
  'org_date.updated': naming('audit.orgDate.updated'),
  'org_date.archived': naming('audit.orgDate.archived'),
  // Reimbursement requests: by what they were for, or the seat that decided a step.
  'reimbursement.created': naming('audit.reimbursement.created', 'purpose'),
  'reimbursement.updated': naming('audit.reimbursement.updated', 'purpose'),
  'reimbursement.submitted': naming('audit.reimbursement.submitted', 'purpose'),
  'reimbursement.withdrawn': naming('audit.reimbursement.withdrawn', 'purpose'),
  'reimbursement.receipt_added': fixed('audit.reimbursement.receiptAdded'),
  'reimbursement.receipt_removed': fixed('audit.reimbursement.receiptRemoved'),
  'reimbursement.approved': naming('audit.reimbursement.approved', 'seatName'),
  'reimbursement.sent_back': naming('audit.reimbursement.sentBack', 'seatName'),
  'reimbursement.paid': naming('audit.reimbursement.paid', 'paidOn'),
  'reimbursement.settings_changed': fixed('audit.reimbursement.settingsChanged'),
  // A request put on a budget line, by the line's name; or taken off one.
  'reimbursement.budget_line_set': (p, locale) =>
    text(p, 'line')
      ? named(locale, 'audit.reimbursement.budgetLineSet', text(p, 'line'))
      : say(locale, 'audit.reimbursement.budgetLineCleared'),
  // Term budgets: by the budget's name. Who filed what is never in these.
  'budget.created': naming('audit.budget.created'),
  'budget.updated': naming('audit.budget.updated'),
  'budget.archived': naming('audit.budget.archived'),
  'budget.unarchived': naming('audit.budget.unarchived'),
  'budget.deleted': naming('audit.budget.deleted'),
  // The dues record: the period by name; whose mark it was from the event's personal fields.
  'dues.period_created': naming('audit.dues.periodCreated'),
  'dues.period_updated': naming('audit.dues.periodUpdated'),
  'dues.period_archived': naming('audit.dues.periodArchived'),
  'dues.marked': (p, l) =>
    say(l, text(p, 'status') === 'waived' ? 'audit.dues.waived' : 'audit.dues.paid', {
      who: who(p, l),
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
    }),
  'dues.unmarked': (p, l) =>
    say(l, 'audit.dues.unmarked', {
      who: who(p, l),
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
    }),
  // Service hours: the day and hours; whose they were from the event's personal fields.
  'service_hours.approved': serviceHours('audit.serviceHours.approved'),
  'service_hours.declined': serviceHours('audit.serviceHours.declined'),
  'service_hours.undone': serviceHours('audit.serviceHours.undone'),
  'service_hours.withdrawn': serviceHours('audit.serviceHours.withdrawn'),
  'workspace.service_hours_goal_set': serviceHoursGoal,
  // Sign-up sheets: by the sheet's title. Who signed up is never in the trail.
  'signup_sheet.created': naming('audit.signupSheet.created', 'title'),
  'signup_sheet.updated': naming('audit.signupSheet.updated', 'title'),
  'signup_sheet.closed': naming('audit.signupSheet.closed', 'title'),
  'signup_sheet.reopened': naming('audit.signupSheet.reopened', 'title'),
  'signup_sheet.deleted': naming('audit.signupSheet.deleted', 'title'),
  // Handovers between a seat's holders (O3): by the seat's name.
  'handover.opened': seatHandover('audit.handover.opened'),
  'handover.item_done': (p, l) =>
    say(l, p.done === false ? 'audit.handover.itemUndone' : 'audit.handover.itemDone', {
      name: text(p, 'name') ?? say(l, 'audit.unknown'),
      label: text(p, 'label') ?? say(l, 'audit.unknown'),
    }),
  'handover.letter_written': seatHandover('audit.handover.letterWritten'),
  'handover.retro_linked': seatHandover('audit.handover.retroLinked'),
  'handover.updated': (p, l) =>
    seatHandover(
      p.removeAccess === true ? 'audit.handover.removeAccess' : 'audit.handover.keepAccess',
    )(p, l),
  'handover.completed': seatHandover('audit.handover.completed'),
  'handover.cancelled': seatHandover('audit.handover.cancelled'),
  // The team's course, and who asked: the course by name. Courses are gone
  // from the app; these stay so older trail rows still read.
  'course.linked': naming('audit.course.linked', 'course'),
  'course.unlinked': naming('audit.course.unlinked', 'course'),
  'course.request_declined': naming('audit.course.declined', 'course'),
  // The course's schedule: published by its instructors, added by the team's owners or admins.
  'course.schedule_published': naming('audit.course.schedulePublished', 'course'),
  'course.schedule_added': naming('audit.course.scheduleAdded', 'board'),
  'workspace.direct_messages_enabled': turned('audit.direct.on', 'audit.direct.off'),
  'workspace.direct_retention': (p, l) =>
    typeof p.days === 'number'
      ? counted(l, 'audit.directRetention', p.days)
      : say(l, 'audit.directRetention.forever'),
  // A report names no words and no one: the queue says the rest, to admins.
  'direct.report_created': fixed('audit.direct.report_created'),
  'direct.report_resolved': fixed('audit.direct.report_resolved'),
  'member.profile_updated': fixed('audit.member.profile_updated'),
  'message.image_added': fixed('audit.message.image_added'),
  'post.created': (p, l) => say(l, p.kind === 'photo' ? 'audit.post.photo' : 'audit.post.created'),
  'post.updated': fixed('audit.post.updated'),
  'post.deleted': takenDown('audit.post.theirs', 'audit.post.deleted'),
  'post.commented': fixed('audit.post.commented'),
  'post.comment_deleted': takenDown('audit.post.commentTheirs', 'audit.post.comment_deleted'),
  'member.cover_set': fixed('audit.member.cover_set'),
  'member.cover_removed': fixed('audit.member.cover_removed'),
  'story.added': (p, l) => say(l, p.kind === 'photo' ? 'audit.story.photo' : 'audit.story.added'),
  'story.deleted': takenDown('audit.story.theirs', 'audit.story.deleted'),
  'audit.keyed': fixed('audit.audit.keyed'),
  'audit.read': fixed('audit.audit.read'),
  'audit.exported': fixed('audit.audit.exported'),
  'audit.verified': (p, l) =>
    say(l, p.ok === true ? 'audit.audit.verifiedOk' : 'audit.audit.verifiedBroken'),
  'member.added': asRole('audit.member.added'),
  'member.invited': asRole('audit.member.invited'),
  'member.joined': (p, l) =>
    say(l, 'audit.member.joined', { role: valueLabel(text(p, 'role'), l) }),
  'member.invite_declined': fixed('audit.member.invite_declined'),
  'member.invite_lapsed': fixed('audit.member.invite_lapsed'),
  'member.invite_revoked': about('audit.member.invite_revoked'),
  'member.removed': about('audit.member.removed'),
  'member.left': fixed('audit.member.left'),
  'member.role_changed': (p, l) => moved(p, l, 'audit.member.role_changed', who(p, l)),
  'comment.created': fixed('audit.comment.created'),
  'comment.edited': fixed('audit.comment.edited'),
  'comment.deleted': (p, l) => removal(p, l, 'comment'),
  'message.deleted': (p, l) => removal(p, l, 'message'),
  'poll.closed': fixed('audit.poll.closed'),
  'document.created': naming('audit.document.created', 'title'),
  'document.updated': (p, l) =>
    say(l, 'audit.document.updated', { to: text(p, 'to') ?? say(l, 'audit.somethingNew') }),
  'document.deleted': naming('audit.document.deleted', 'title'),
  'document.moved': documentMoved,
  'document.published': naming('audit.document.published', 'title'),
  'document.review_set': naming('audit.document.review_set', 'title'),
  'document.reviewed': naming('audit.document.reviewed', 'title'),
  'document.confirm_asked': naming('audit.document.confirm_asked', 'title'),
  'document.confirmed': naming('audit.document.confirmed', 'title'),
  'document.confirm_reminded': naming('audit.document.confirm_reminded', 'title'),
  'document.confirm_closed': naming('audit.document.confirm_closed', 'title'),
  'document.version_restored': naming('audit.document.version_restored', 'title'),
  'document.link_shared': naming('audit.document.link_shared', 'title'),
  'document.link_changed': (p, l) =>
    named(
      l,
      p.showWorkspace === true
        ? 'audit.document.link_names_workspace'
        : 'audit.document.link_hides_workspace',
      text(p, 'title'),
    ),
  'document.link_renewed': naming('audit.document.link_renewed', 'title'),
  'document.link_revoked': naming('audit.document.link_revoked', 'title'),
  // A draft's entries never name it: only its writer could read it then.
  'draft.created': fixed('audit.draft.created'),
  'draft.updated': fixed('audit.draft.updated'),
  'draft.moved': fixed('audit.draft.moved'),
  'draft.deleted': fixed('audit.draft.deleted'),
  'document.commented': fixed('audit.document.commented'),
  'document.comment_edited': fixed('audit.comment.edited'),
  'document.comment_deleted': (p, l) => removal(p, l, 'comment'),
  'channel.created': (p, l) => channel(p, l, 'audit.channel.created'),
  'channel.updated': (p, l) => channel(p, l, 'audit.channel.updated'),
  'channel.deleted': (p, l) => channel(p, l, 'audit.channel.deleted'),
  'meeting.created': naming('audit.meeting.created', 'title'),
  'meeting.updated': naming('audit.meeting.updated', 'title'),
  'meeting.canceled': naming('audit.meeting.canceled', 'title'),
  'meeting.notice_published': naming('audit.meeting.noticePublished', 'title'),
  // Taken down by hand, or by an edit to its words.
  'meeting.notice_withdrawn': (p, l) =>
    named(
      l,
      p.reason === 'edited'
        ? 'audit.meeting.noticeWithdrawnEdited'
        : 'audit.meeting.noticeWithdrawn',
      text(p, 'title'),
    ),
  'meeting.responded': meetingResponded,
  'meeting.papers_set': naming('audit.meeting.papersSet', 'title'),
  'meeting.papers_sent': naming('audit.meeting.papersSent', 'title'),
  // The meeting only: never the paper's title nor its words.
  'meeting.paper_change_told': naming('audit.meeting.paperChangeTold', 'title'),
  'meeting.agenda_set': naming('audit.meeting.agendaSet', 'title'),
  // A papers deadline set (`on` a day) or cleared (`on` null).
  'meeting.papers_due_set': (p, l) =>
    named(
      l,
      p.on ? 'audit.meeting.papersDueSet' : 'audit.meeting.papersDueCleared',
      text(p, 'title'),
    ),
  'meeting.agenda_step': (p, l) => named(l, AGENDA_STEP_KEYS[agendaStepOf(p)], text(p, 'title')),
  'meeting.agenda_pulled': naming('audit.meeting.agendaPulled', 'title'),
  // A paper linked to an agenda item (`linked`) or taken off; never which, nor the item.
  'meeting.agenda_paper_set': (p, l) =>
    named(
      l,
      p.linked === false ? 'audit.meeting.agendaPaperRemoved' : 'audit.meeting.agendaPaperSet',
      text(p, 'title'),
    ),
  'time_poll.created': naming('audit.timePoll.created', 'title'),
  'time_poll.scheduled': naming('audit.timePoll.scheduled', 'title'),
  'time_poll.closed': naming('audit.timePoll.closed', 'title'),
  'time_poll.deleted': naming('audit.timePoll.deleted', 'title'),
};

/** A step through a meeting's agenda, as the trail names it. */
const AGENDA_STEP_KEYS = {
  start: 'audit.meeting.agendaStep.start',
  next: 'audit.meeting.agendaStep.next',
  finish: 'audit.meeting.agendaStep.finish',
  reset: 'audit.meeting.agendaStep.reset',
} as const satisfies Record<AgendaStep, MessageKey>;

/** The step a payload names; an unknown one reads as a move to the next item. */
function agendaStepOf(payload: Payload): AgendaStep {
  const action = text(payload, 'action');
  return action && Object.hasOwn(AGENDA_STEP_KEYS, action) ? (action as AgendaStep) : 'next';
}

const ALL_PHRASES: Record<string, Phrase> = {
  ...PHRASES,
  ...WORK_PHRASES,
  ...MOTION_PHRASES,
  ...INTEREST_PHRASES,
  ...RESOLUTION_PHRASES,
};

/**
 * Describe an event, in the reader's language. Unknown types fall back to
 * the raw name: better an unstyled truth than an event dropped because
 * this module has not been taught about it yet.
 */
export function describeEvent(eventType: string, payload: Payload, locale: Locale = 'en'): string {
  const phrase = Object.hasOwn(ALL_PHRASES, eventType) ? ALL_PHRASES[eventType] : undefined;
  return phrase ? phrase(payload, locale) : eventType;
}
