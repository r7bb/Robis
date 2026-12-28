'use client';

import {
  contracts,
  SPACE_REPLY_MAX_LENGTH,
  THREAD_BODY_MAX_LENGTH,
  THREAD_TITLE_MAX_LENGTH,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../lib/time.ts';
import { usePeople } from '../../lib/use-people.ts';
import { useMentionSuggest } from '../feed/mention-suggest.tsx';
import { mentionFieldProps } from './mention-field.ts';
import { FIELD, spacesKey, threadKey } from './spaces-model.ts';

/**
 * Changing your own words in a space: a thread's title and details, or a
 * reply. Cmd or Ctrl with Enter saves and Escape leaves it as it was, as
 * in a reply box. Whoever is newly @named hears of it; nobody else again.
 */

const QUIET_BUTTON = 'rounded-md px-2.5 py-1.5 text-sm text-muted hover:text-content';
const SAVE_BUTTON =
  'rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50';

/** "(edited)", with when on hover, after words someone changed. */
export function EditedMark({ at }: { at: string | null }) {
  const { t } = useT();
  if (!at) return null;
  return (
    <span
      className="ml-1.5 text-[0.625rem] text-faint"
      title={t('comment.editedAt', { when: formatExact(at) })}
    >
      {t('comment.edited')}
    </span>
  );
}

/** The server's reason, or a plain one in the reader's language. */
function failure(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Saves on Cmd or Ctrl with Enter, leaves on Escape. */
function editKeys(save: () => void, cancel: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  };
}

function EditButtons({
  pending,
  ready,
  onCancel,
}: {
  pending: boolean;
  ready: boolean;
  onCancel: () => void;
}) {
  const { t } = useT();
  return (
    <div className="mt-2 flex items-center gap-2">
      <button type="submit" disabled={pending || !ready} className={SAVE_BUTTON}>
        {pending ? t('space.saving') : t('releases.save')}
      </button>
      <button type="button" onClick={onCancel} className={QUIET_BUTTON}>
        {t('spaces.cancel')}
      </button>
    </div>
  );
}

export function ReplyEditor({
  workspaceId,
  threadId,
  replyId,
  words,
  me,
  onDone,
}: {
  workspaceId: string;
  threadId: string;
  replyId: string;
  words: string;
  me: string | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [body, setBody] = useState(words);
  const field = useRef<HTMLTextAreaElement>(null);
  const { list: members } = usePeople(workspaceId);
  const mention = useMentionSuggest({ field, value: body, onChange: setBody, members, me });
  const save = useMutation({
    mutationFn: () =>
      call(contracts['spaces.editReply'], {
        params: { workspaceId, replyId },
        body: { body: body.trim() },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) });
      onDone();
    },
  });
  const ready = body.trim() !== '';
  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (ready && !save.isPending) save.mutate();
  }
  return (
    <form onSubmit={submit} aria-label={t('reply.editYours')} className="relative mt-1.5">
      <textarea
        ref={field}
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by Edit, as a reply box is
        autoFocus
        aria-label={t('reply.yours')}
        className={`${FIELD} min-h-20 resize-y`}
        value={body}
        maxLength={SPACE_REPLY_MAX_LENGTH}
        {...mentionFieldProps(mention, setBody, editKeys(submit, onDone))}
      />
      {mention.menu}
      <EditButtons pending={save.isPending} ready={ready} onCancel={onDone} />
      {save.error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-soft">
          {failure(save.error, t('space.saveFailed'))}
        </p>
      ) : null}
    </form>
  );
}

export function ThreadEditor({
  workspaceId,
  thread,
  me,
  onDone,
}: {
  workspaceId: string;
  thread: { id: string; title: string; body: string };
  me: string | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [title, setTitle] = useState(thread.title);
  const [body, setBody] = useState(thread.body);
  const details = useRef<HTMLTextAreaElement>(null);
  const { list: members } = usePeople(workspaceId);
  const mention = useMentionSuggest({
    field: details,
    value: body,
    onChange: setBody,
    members,
    me,
  });
  const save = useMutation({
    mutationFn: () =>
      call(contracts['spaces.editThread'], {
        params: { workspaceId, threadId: thread.id },
        body: { title: title.trim(), body: body.trim() },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, thread.id) });
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      onDone();
    },
  });
  const ready = title.trim() !== '';
  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (ready && !save.isPending) save.mutate();
  }
  const keys = editKeys(submit, onDone);
  return (
    <form onSubmit={submit} aria-label={t('thread.editYours')} className="mt-2">
      <label className="block text-xs font-medium text-muted">
        {t('publish.title')}
        <input
          // biome-ignore lint/a11y/noAutofocus: opened on purpose by Edit
          autoFocus
          className={`${FIELD} mt-1`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={keys}
          maxLength={THREAD_TITLE_MAX_LENGTH}
          required
        />
      </label>
      <div className="relative mt-3">
        <label className="block text-xs font-medium text-muted">
          {t('threadComposer.details')}
          <textarea
            ref={details}
            className={`${FIELD} mt-1 min-h-28 resize-y`}
            value={body}
            maxLength={THREAD_BODY_MAX_LENGTH}
            {...mentionFieldProps(mention, setBody, keys)}
          />
        </label>
        {mention.menu}
      </div>
      <EditButtons pending={save.isPending} ready={ready} onCancel={onDone} />
      {save.error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-soft">
          {failure(save.error, t('space.saveFailed'))}
        </p>
      ) : null}
    </form>
  );
}
