'use client';

import {
  contracts,
  SAVED_REPLIES_MAX,
  SAVED_REPLY_BODY_MAX,
  SAVED_REPLY_TITLE_MAX,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { SAVED_REPLIES_KEY, useSavedReplies } from './use-saved-replies.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

type Reply = { id: string; title: string; body: string };

/** A name and words, for a new saved reply or one being changed. */
function ReplyForm({
  initial,
  saving,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Reply;
  saving: boolean;
  submitLabel: string;
  onSubmit: (fields: { title: string; body: string }) => void;
  onCancel?: () => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ title: title.trim(), body: body.trim() });
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <label className="block text-xs text-faint">
        {t('savedReplies.name')}
        <input
          name="reply-title"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={SAVED_REPLY_TITLE_MAX}
          placeholder={t('savedReplies.namePlaceholder')}
          className={`${FIELD} mt-1`}
        />
      </label>
      <label className="block text-xs text-faint">
        {t('savedReplies.words')}
        <textarea
          name="reply-words"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={SAVED_REPLY_BODY_MAX}
          rows={3}
          placeholder={t('savedReplies.wordsPlaceholder')}
          className={`${FIELD} mt-1 resize-y`}
        />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || !title.trim() || !body.trim()}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? t('savedReplies.saving') : submitLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-content"
          >
            {t('savedReplies.cancel')}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/**
 * Saved replies on Account: words used again and again, kept under a name
 * to drop into a comment or a chat message from Replies beside the box.
 */
export function SavedRepliesSetting() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const replies = useSavedReplies();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: SAVED_REPLIES_KEY });

  const create = useMutation({
    mutationFn: (body: { title: string; body: string }) =>
      call(contracts['savedReplies.create'], { body }),
    onSuccess: () => {
      setAdding(false);
      void refresh();
    },
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: Reply) =>
      call(contracts['savedReplies.update'], { params: { replyId: id }, body }),
    onSuccess: () => {
      setEditing(null);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (replyId: string) =>
      call(contracts['savedReplies.delete'], { params: { replyId } }),
    onSettled: () => void refresh(),
  });

  if (replies.isPending) {
    return <div className="h-16 animate-pulse rounded-lg border border-line bg-raised" />;
  }
  const list = replies.data?.replies ?? [];
  const failed = create.error ?? update.error ?? remove.error;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('savedReplies.lead')}</p>
      {list.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {list.map((reply) => (
            <li key={reply.id} className="px-3 py-2.5">
              {editing === reply.id ? (
                <ReplyForm
                  initial={reply}
                  saving={update.isPending}
                  submitLabel={t('savedReplies.saveChanges')}
                  onSubmit={(fields) => update.mutate({ id: reply.id, ...fields })}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-content">{reply.title}</p>
                    <p className="line-clamp-2 whitespace-pre-wrap text-xs text-faint">
                      {reply.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing(reply.id)}
                    className="shrink-0 rounded px-2 py-1 text-xs text-muted hover:text-content"
                  >
                    {t('savedReplies.edit')}
                  </button>
                  {/* Words they wrote: asked first, as any delete is. */}
                  <DeleteButton
                    kind="saved reply"
                    name={reply.title}
                    onConfirm={() => remove.mutateAsync(reply.id)}
                    className="shrink-0"
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <ReplyForm
          saving={create.isPending}
          submitLabel={t('savedReplies.keep')}
          onSubmit={(fields) => create.mutate(fields)}
          onCancel={() => setAdding(false)}
        />
      ) : list.length < SAVED_REPLIES_MAX ? (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-md border border-line px-3 py-1.5 text-sm text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('savedReplies.add')}
        </button>
      ) : null}
      {failed ? (
        <p className="text-xs text-danger-soft">
          {t('savedReplies.notSaved', { reason: (failed as Error).message })}
        </p>
      ) : null}
    </div>
  );
}
