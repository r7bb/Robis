'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';

/** "26 Dec 2026", in the reader's language. */
const dayOf = (at: string) =>
  dateFormat({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(at));

/**
 * For admins: every document anyone with a link can read, who shared it and
 * when, and a way to turn each one off at once. Drafts never appear: a
 * draft is never shared.
 */
export function SharedDocumentLinks({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const heading = useId();
  const queryClient = useQueryClient();
  const key = ['document-links', workspaceId];
  const links = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['documents.links'], { params: { workspaceId } }),
  });
  const revoke = useMutation({
    mutationFn: (documentId: string) =>
      call(contracts['documents.unshare'], { params: { workspaceId, documentId } }),
    onSettled: async (_answer, _error, documentId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['document', workspaceId, documentId] }),
      ]);
    },
  });
  const rows = links.data?.links ?? [];

  return (
    <section aria-labelledby={heading} className="rounded-lg border border-line bg-raised p-4">
      <h2 id={heading} className="text-sm font-medium text-content">
        {t('docLink.adminTitle')}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {rows.length === 0 && links.isSuccess ? t('docLink.adminNone') : t('docLink.adminLead')}
      </p>
      {rows.length > 0 ? (
        <ul className="mt-3 divide-y divide-line/60">
          {rows.map((link) => (
            <li
              key={link.documentId}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
            >
              <div className="min-w-0">
                <Link
                  href={documentHref(workspaceId, link.documentId)}
                  className="block truncate rounded text-sm text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  {link.title}
                </Link>
                <p className="text-xs text-faint">
                  {link.createdBy
                    ? t('docLink.adminBy', {
                        name: link.createdBy,
                        day: dayOf(link.createdAt),
                      })
                    : t('docLink.adminSince', { day: dayOf(link.createdAt) })}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={revoke.isPending && revoke.variables === link.documentId}
                onClick={() => revoke.mutate(link.documentId)}
              >
                {t('docLink.turnOff')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {revoke.error ? (
        <div className="mt-2">
          <InlineError>
            {revoke.error instanceof ApiError ? revoke.error.message : t('docLink.failed')}
          </InlineError>
        </div>
      ) : null}
    </section>
  );
}
