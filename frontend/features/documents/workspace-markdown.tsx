'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { useBoardPrefixes } from '../../lib/use-board-prefixes.ts';
import { issueKeyQuery } from '../chat/issue-hover-card.tsx';
import { MarkdownView } from './markdown-view.tsx';

/** An issue key in a read-only view, as the editor draws it: a chip with its title that opens it. */
function IssueKeyChip({ workspaceId, issueKey }: { workspaceId: string; issueKey: string }) {
  const { t } = useT();
  const found = useQuery(issueKeyQuery(workspaceId, issueKey));
  const issue = found.data?.issue;
  if (found.isError) {
    return (
      <span
        title={t('doc.editor.missingIssue', { key: issueKey })}
        className="font-mono text-[0.9em] text-faint line-through"
      >
        {issueKey}
      </span>
    );
  }
  if (!issue) return <span className="font-mono text-[0.9em]">{issueKey}</span>;
  return (
    <Link
      href={issueHref(workspaceId, issue.id)}
      className="inline-flex max-w-full items-baseline gap-1.5 rounded-md bg-accent/15 px-1.5 text-accent-soft no-underline transition-colors hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span className="shrink-0 font-mono text-[0.85em]">{issue.key}</span>
      <span className="min-w-0 max-w-[18em] truncate text-content">{issue.title}</span>
    </Link>
  );
}

/** A document's text read inside the workspace: its issue keys are chips that open the issue. */
export function WorkspaceMarkdown({
  workspaceId,
  ...view
}: { workspaceId: string } & Omit<
  ComponentProps<typeof MarkdownView>,
  'prefixes' | 'renderIssue'
>) {
  const prefixes = useBoardPrefixes(workspaceId);
  return (
    <MarkdownView
      {...view}
      prefixes={prefixes}
      renderIssue={(key) => <IssueKeyChip key={key} workspaceId={workspaceId} issueKey={key} />}
    />
  );
}
