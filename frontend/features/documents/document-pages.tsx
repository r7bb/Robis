'use client';

import { canStartInside, childrenOf, contracts, DOCUMENT_DEPTH_MAX } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { documentsQuery } from './documents-query.ts';
import { reviewOf } from './review-model.ts';

/**
 * The pages inside a document, under it: each one a link, marked when its
 * review is due, and a way to start another one inside this document. Hidden when printing; the paper
 * copy is the document's own words.
 */
export function DocumentPages({
  workspaceId,
  documentId,
  canCreate,
}: {
  workspaceId: string;
  documentId: string;
  canCreate: boolean;
}) {
  const { t } = useT();
  const documents = useQuery(documentsQuery(workspaceId));
  const all = documents.data?.documents ?? [];
  const pages = childrenOf(all, documentId);
  // A page inside a draft is a draft too, the writer's alone until published.
  const insideDraft = all.find((document) => document.id === documentId)?.draft ?? false;
  const roomInside = documents.isSuccess && canStartInside(all, documentId);
  const [adding, setAdding] = useState(false);
  const heading = useId();
  const today = localToday();

  return (
    <section aria-labelledby={heading} data-print-hide="" className="mt-10 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id={heading} className="text-sm font-medium text-muted">
          {t('doc.pagesInside')}
        </h2>
        {canCreate && roomInside && !adding ? (
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            {t('doc.newPageInside')}
          </Button>
        ) : null}
      </div>

      {adding ? (
        <NewPageForm
          workspaceId={workspaceId}
          parentId={documentId}
          draft={insideDraft}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {pages.length > 0 ? (
        <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-raised">
          {pages.map((page) => (
            <li key={page.id}>
              <Link
                href={documentHref(workspaceId, page.id)}
                className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="min-w-0 truncate">{page.title}</span>
                {page.draft ? (
                  <span className="shrink-0 text-xs text-faint">{t('doc.draftMark')}</span>
                ) : null}
                {page.kind === 'whiteboard' ? (
                  <span className="shrink-0 text-xs text-faint">{t('doc.whiteboard')}</span>
                ) : null}
                {reviewOf(page, today)?.standing === 'due' ? (
                  <span data-page-review-due="" className="shrink-0 text-xs text-danger-soft">
                    {t('docReview.dueMark')}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : documents.isSuccess ? (
        <p className="text-xs text-faint">{t('doc.noPagesInside')}</p>
      ) : null}

      {documents.isSuccess && !roomInside ? (
        <p className="text-xs text-faint">{t('doc.tooDeep', { count: DOCUMENT_DEPTH_MAX })}</p>
      ) : null}
    </section>
  );
}

/** One line for the new page's title; Enter starts it and opens it. */
function NewPageForm({
  workspaceId,
  parentId,
  draft,
  onClose,
}: {
  workspaceId: string;
  parentId: string;
  /** Started inside a draft: a draft too. */
  draft: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const create = useMutation({
    mutationFn: (name: string) =>
      call(contracts['documents.create'], {
        params: { workspaceId },
        body: { title: name, parentId, ...(draft ? { draft } : {}) },
      }),
    onSuccess: async ({ document }) => {
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.push(documentHref(workspaceId, document.id));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (create.isPending) return;
    if (!trimmed) return field.current?.focus();
    create.mutate(trimmed);
  }

  const error = create.error
    ? create.error instanceof ApiError
      ? create.error.message
      : t('doc.pageFailed')
    : null;

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className="space-y-1.5"
    >
      <div className="flex gap-2">
        <input
          ref={field}
          // biome-ignore lint/a11y/noAutofocus: opened by the button just pressed, to type into
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          name="page-title"
          autoComplete="off"
          maxLength={200}
          aria-label={t('doc.newPageTitle')}
          aria-invalid={error ? true : undefined}
          placeholder={t('doc.newPagePlaceholder')}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
        />
        <Button type="submit" size="sm" variant="primary" disabled={create.isPending}>
          {t('doc.startPage')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t('doc.cancel')}
        </Button>
      </div>
      {error ? <InlineError>{error}</InlineError> : null}
    </form>
  );
}
