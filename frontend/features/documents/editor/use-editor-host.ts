'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../../lib/links.ts';
import { issueKeyQuery } from '../../chat/issue-hover-card.tsx';
import type { EditorHost, IssueFound } from './editor-host.ts';

/**
 * The page's side of the editor: issue keys looked up with the same query
 * (and cache) as chat's, opened on the issue's own page, and the words the
 * editor shows, in the reader's language.
 */
export function useEditorHost(workspaceId: string, title: string | null): EditorHost {
  const { t } = useT();
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMemo(() => {
    const lookupIssue = async (key: string): Promise<IssueFound> => {
      try {
        const { issue } = await queryClient.fetchQuery(issueKeyQuery(workspaceId, key));
        return { id: issue.id, title: issue.title };
      } catch {
        // Deleted since it was written, or never there: the chip says so.
        return null;
      }
    };
    return {
      lookupIssue,
      issueHref: (id) => issueHref(workspaceId, id),
      openIssue: (key, newTab) => {
        void lookupIssue(key).then((issue) => {
          if (!issue) return;
          const href = issueHref(workspaceId, issue.id);
          if (newTab) window.open(href, '_blank', 'noopener');
          else router.push(href);
        });
      },
      words: {
        tick: (item) => t('doc.editor.tick', { item }),
        openIssue: (key, issueTitle) =>
          issueTitle
            ? t('doc.editor.openIssueTitled', { key, title: issueTitle })
            : t('doc.editor.openIssue', { key }),
        missingIssue: (key) => t('doc.editor.missingIssue', { key }),
        openLink: t('doc.editor.openLink'),
      },
      title,
    };
  }, [workspaceId, title, t, queryClient, router]);
}
