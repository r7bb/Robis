'use client';

import { PlusIcon } from '@phosphor-icons/react';
import { contracts, type IssueStatus, newListItems, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { may } from '../../lib/permissions.ts';
import { BlockedBy } from './blocked-by.tsx';
import { CustomerRequests } from './customer-requests.tsx';
import { SubIssues } from './issue-tree.tsx';
import { RelatedIssues } from './related-issues.tsx';
import { RELATIONS, type Relation, relationsShown } from './relations-shown.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

type Relative = { id: string; key: string; title: string; status: IssueStatus };

/** What each quiet button says. */
const OPENERS: Record<Relation, MessageKey> = {
  sub: 'issue.addSubIssue',
  blocked: 'issue.blockedBy',
  related: 'issue.related',
  customers: 'issue.requestedBy',
};

/** A quiet button that opens a relation in place: one row of them under the words. */
const OPENER =
  'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line/70 px-3 text-xs text-muted transition-colors hover:border-muted/50 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [@media(pointer:coarse)]:min-h-11';

/** A relation's heading. */
const HEADING = 'mb-2 text-sm font-semibold text-content';

/**
 * How the issue stands to others (UI review, finding 7): its sub-issues,
 * what it waits on, what it relates to and who asked for it. Each with
 * something in it shows as before; the empty ones fold into one row of
 * quiet buttons (Add sub-issue, Blocked by, Related, Requested by), and a
 * press opens that one's box in place with focus in it. B still goes
 * straight to Blocked by. Someone who may not add links sees only those
 * with something in them.
 */
export function IssueRelations({
  workspaceId,
  issueId,
  issue,
  role,
}: {
  workspaceId: string;
  issueId: string;
  issue: {
    key: string;
    projectId: string;
    dueOn: string | null;
    description: string | null;
    parent: Relative | null;
    children: readonly (Relative & { dueOn?: string | null; assigneeId?: string | null })[];
  };
  role: Role | undefined;
}) {
  const { t } = useT();
  const canEdit = may(role, 'editIssue');
  const canAddSub = may(role, 'newIssue');
  const [opened, setOpened] = useState<ReadonlySet<Relation>>(() => new Set());
  const [focusing, setFocusing] = useState<Relation | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The same questions the relations ask themselves, so the answers are shared.
  const blocks = useQuery({
    queryKey: ['issue-blocks', workspaceId, issueId],
    queryFn: () => call(contracts['issues.blocks'], { params: { workspaceId, issueId } }),
  });
  const related = useQuery({
    queryKey: ['issue-related', workspaceId, issueId],
    queryFn: () => call(contracts['issues.related'], { params: { workspaceId, issueId } }),
  });
  const customers = useQuery({
    queryKey: ['issue-customers', workspaceId, issueId],
    queryFn: () => call(contracts['issues.customerRequests'], { params: { workspaceId, issueId } }),
  });
  const titles = issue.children.map((child) => child.title);
  const { shown, closed } = relationsShown({
    filled: {
      sub:
        issue.children.length > 0 ||
        issue.parent !== null ||
        (canAddSub && newListItems(issue.description, titles).length > 0),
      blocked:
        (blocks.data?.blockedBy.length ?? 0) +
          (blocks.data?.blocking.length ?? 0) +
          (blocks.data?.atRoot.length ?? 0) >
        0,
      related: (related.data?.related.length ?? 0) > 0,
      customers: (customers.data?.requests.length ?? 0) > 0,
    },
    opened,
    allowed: { sub: canAddSub, blocked: canEdit, related: canEdit, customers: canEdit },
  });

  const open = (relation: Relation) => {
    setOpened((was) => new Set([...was, relation]));
    setFocusing(relation);
  };
  // B, from anywhere on the issue: Blocked by opens with its box ready (BlockedBy takes it from there).
  useOnIssueKey('blocked-by', () => {
    if (canEdit && !shown.includes('blocked')) open('blocked');
  });
  // The box of the one just opened takes focus once it shows.
  useEffect(() => {
    if (!focusing) return;
    const field = box.current?.querySelector<HTMLElement>(
      `[data-relation="${focusing}"] input:not([type="hidden"])`,
    );
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'nearest' });
    setFocusing(null);
  }, [focusing]);

  return (
    <div ref={box}>
      {shown.includes('sub') ? (
        <div data-relation="sub">
          <SubIssues
            workspaceId={workspaceId}
            projectId={issue.projectId}
            issueId={issueId}
            parent={issue.parent}
            items={issue.children}
            canEdit={canAddSub}
            description={issue.description}
            canMakeFromList={canAddSub}
          />
        </div>
      ) : null}

      {shown.includes('blocked') ? (
        <section
          data-relation="blocked"
          aria-labelledby={`issue-blocked-by-${issueId}`}
          className="mt-6"
        >
          <h2 id={`issue-blocked-by-${issueId}`} className={HEADING}>
            {t('issue.blockedBy')}
          </h2>
          <BlockedBy
            workspaceId={workspaceId}
            issueId={issueId}
            projectId={issue.projectId}
            canEdit={canEdit}
            dueOn={issue.dueOn}
            ownKey={issue.key}
          />
        </section>
      ) : null}

      {shown.includes('related') ? (
        <section
          data-relation="related"
          aria-labelledby={`issue-related-${issueId}`}
          className="mt-6"
        >
          <h2 id={`issue-related-${issueId}`} className={HEADING}>
            {t('issue.relatedTo')}
          </h2>
          <RelatedIssues
            workspaceId={workspaceId}
            issueId={issueId}
            canEdit={canEdit}
            ownKey={issue.key}
          />
        </section>
      ) : null}

      {shown.includes('customers') ? (
        <section
          data-relation="customers"
          aria-labelledby={`issue-customers-${issueId}`}
          className="mt-6"
        >
          <h2 id={`issue-customers-${issueId}`} className={HEADING}>
            {t('issue.requestedBy')}
          </h2>
          <CustomerRequests workspaceId={workspaceId} issueId={issueId} canEdit={canEdit} />
        </section>
      ) : null}

      {closed.length > 0 ? (
        <fieldset className="mt-6 flex min-w-0 flex-wrap gap-1.5">
          <legend className="sr-only">{t('issue.addLinks')}</legend>
          {RELATIONS.filter((relation) => closed.includes(relation)).map((relation) => (
            <button
              key={relation}
              type="button"
              aria-expanded="false"
              data-opens={relation}
              onClick={() => open(relation)}
              className={OPENER}
            >
              <PlusIcon aria-hidden="true" size={12} weight="bold" />
              {t(OPENERS[relation])}
            </button>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
