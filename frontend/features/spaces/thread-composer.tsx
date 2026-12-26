'use client';

import { contracts, THREAD_BODY_MAX_LENGTH, THREAD_TITLE_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { threadDraftBoxes } from '../../lib/kept-draft.ts';
import { threadHref } from '../../lib/links.ts';
import { useKeptDraft } from '../../lib/use-kept-draft.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useMentionSuggest } from '../feed/mention-suggest.tsx';
import { AskedBefore } from './asked-before.tsx';
import { mentionFieldProps } from './mention-field.ts';
import { FIELD, KINDS, spacesKey, type ThreadKind } from './spaces-model.ts';

/** Asking or sharing in a space: what kind of thread, a title, and the details. */

export function ThreadComposer({
  workspaceId,
  spaceId,
  spaceName,
}: {
  workspaceId: string;
  spaceId: string;
  spaceName: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ThreadKind>('question');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const details = useRef<HTMLTextAreaElement>(null);
  // Half-written words wait on this device until they are posted.
  const boxes = threadDraftBoxes(spaceId);
  useKeptDraft(boxes.title, title, setTitle);
  useKeptDraft(boxes.body, body, setBody);
  const hasDraft = title.trim() !== '' || body.trim() !== '';
  const { list: members } = usePeople(workspaceId);
  const me = useMyId();
  // @name in the details tells that teammate, as in a reply.
  const mention = useMentionSuggest({
    field: details,
    value: body,
    onChange: setBody,
    members,
    me,
  });
  const start = useMutation({
    mutationFn: () =>
      call(contracts['spaces.createThread'], {
        params: { workspaceId, spaceId },
        body: { kind, title: title.trim(), body: body.trim() || undefined },
      }),
    onSuccess: ({ thread }) => {
      setTitle('');
      setBody('');
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      router.push(threadHref(workspaceId, thread.id));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim()) start.mutate();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-line bg-raised px-4 py-3 text-left text-sm text-faint shadow-sm transition-colors hover:border-accent-soft/50 hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span
          aria-hidden="true"
          className="grid h-7 w-7 place-items-center rounded-full bg-accent/15 text-accent-soft"
        >
          +
        </span>
        {hasDraft ? (
          <span className="min-w-0 truncate text-muted">
            {t('threadComposer.carryOn')}
            {title.trim() ? <span className="text-faint">: {title.trim()}</span> : null}
          </span>
        ) : (
          t('threadComposer.ask', { space: spaceName })
        )}
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('threadComposer.startIn', { space: spaceName })}
      className="rounded-xl border border-line bg-raised p-4 shadow-sm"
    >
      <fieldset>
        <legend className="text-xs font-medium text-muted">{t('threadComposer.kind')}</legend>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(Object.keys(KINDS) as ThreadKind[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              title={t(KINDS[id].hint)}
              onClick={() => setKind(id)}
              className={`rounded-full px-3 py-1 text-xs ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${kind === id ? `${KINDS[id].tone} font-medium` : 'text-muted ring-line hover:text-content'}`}
            >
              {t(KINDS[id].label)}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-faint">{t(KINDS[kind].hint)}.</p>
      </fieldset>
      <label className="mt-3 block text-xs font-medium text-muted">
        {t('publish.title')}
        <input
          className={`${FIELD} mt-1`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={THREAD_TITLE_MAX_LENGTH}
          placeholder={
            kind === 'question'
              ? t('threadComposer.questionPlaceholder')
              : t('threadComposer.titlePlaceholder')
          }
          required
        />
      </label>
      <AskedBefore workspaceId={workspaceId} title={title} />
      <div className="relative mt-3">
        <label className="block text-xs font-medium text-muted">
          {t('threadComposer.details')}
          <textarea
            ref={details}
            className={`${FIELD} mt-1 min-h-28 resize-y`}
            value={body}
            {...mentionFieldProps(mention, setBody)}
            maxLength={THREAD_BODY_MAX_LENGTH}
            placeholder={t('threadComposer.detailsPlaceholder')}
          />
        </label>
        {mention.menu}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={start.isPending || !title.trim()}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {start.isPending ? t('threadComposer.posting') : t('threadComposer.postThread')}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-muted hover:text-content"
        >
          {t('spaces.cancel')}
        </button>
      </div>
      {start.error ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {start.error instanceof ApiError ? start.error.message : t('spaces.failed')}
        </p>
      ) : null}
    </form>
  );
}
