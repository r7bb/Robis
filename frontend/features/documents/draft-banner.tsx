'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * A draft's note: only its writer sees it (nobody else, admins included),
 * and one press publishes it to the workspace. Publishing cannot be undone
 * from here: once the others have seen it, it is theirs to read too.
 */
export function DraftBanner({
  draft,
  workspaceId,
  documentId,
  canPublish,
}: {
  /** Shown for a draft only. */
  draft: boolean;
  workspaceId: string;
  documentId: string;
  canPublish: boolean;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const publish = useMutation({
    mutationFn: () =>
      call(contracts['documents.publish'], { params: { workspaceId, documentId }, body: {} }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] }),
        queryClient.invalidateQueries({
          queryKey: ['document', workspaceId, documentId],
          exact: true,
        }),
      ]);
    },
  });

  if (!draft) return null;
  return (
    <section
      data-print-hide=""
      aria-label={t('draft.label')}
      className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-content">{t('draft.onlyYou')}</p>
        <p className="mt-0.5 text-xs text-muted">{t('draft.hint')}</p>
      </div>
      {canPublish ? (
        <Button
          size="sm"
          variant="primary"
          disabled={publish.isPending}
          onClick={() => publish.mutate()}
        >
          {publish.isPending ? t('draft.publishing') : t('draft.publish')}
        </Button>
      ) : null}
      {publish.error ? (
        <div className="w-full">
          <InlineError>
            {publish.error instanceof ApiError ? publish.error.message : t('draft.failed')}
          </InlineError>
        </div>
      ) : null}
    </section>
  );
}
