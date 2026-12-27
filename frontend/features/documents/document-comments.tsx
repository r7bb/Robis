'use client';

import { COMMENT_MAX_LENGTH, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { Mentions } from '../../components/comment-thread.tsx';
import { DeleteButton } from '../../components/delete-button.tsx';
import { InlineEdit } from '../../components/inline-edit.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { combineSuggest } from '../../lib/emoji/combine-suggest.tsx';
import { useEmojiSuggest } from '../../lib/emoji/use-emoji-suggest.tsx';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { quotePreview } from '../../lib/quote-preview.ts';
import { isSubmitKey } from '../../lib/submit-key.ts';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { isEditLastKey, lastOwnMessage } from '../chat/chat-place.ts';
import { useMentionSuggest } from '../feed/mention-suggest.tsx';

type DocumentComment = ResponseOf<(typeof contracts)['documentComments.list']>['comments'][number];

/** Where a document's thread is kept, so a live change can make it stale. */
const documentCommentsKey = (workspaceId: string, documentId: string) =>
  ['document-comments', workspaceId, documentId] as const;

/**
 * The comments at the foot of a document: a thread about it, as an issue
 * has, never inside its text. Built from the issue thread's own parts (the
 * @name and emoji suggestions, the marked mentions, the inline edit and the
 * delete button), so the two read and behave alike.
 */
export function DocumentComments({
  workspaceId,
  documentId,
  canComment,
  canRemoveAny,
}: {
  workspaceId: string;
  documentId: string;
  canComment: boolean;
  /** An admin may remove anyone's comment, as on an issue. */
  canRemoveAny: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const myId = useMyId();
  const avatars = useMemberAvatars();
  const [editing, setEditing] = useState<string | null>(null);
  const key = documentCommentsKey(workspaceId, documentId);

  const comments = useQuery({
    queryKey: key,
    queryFn: () =>
      call(contracts['documentComments.list'], { params: { workspaceId, documentId } }),
  });
  // A link to one comment (from the inbox or an email) opens the document at it.
  useScrollToHash(comments.isSuccess);
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const remove = useMutation({
    mutationFn: (commentId: string) =>
      call(contracts['documentComments.delete'], { params: { workspaceId, commentId } }),
    onSuccess: refresh,
  });

  const items = comments.data?.comments ?? [];

  return (
    <section data-print-hide="" className="mt-10 sm:mt-12" aria-labelledby="doc-comments-heading">
      <h2 id="doc-comments-heading" className="text-sm font-semibold text-content">
        {t('comment.heading')}
        {items.length > 0 ? (
          <span className="ml-2 font-normal tabular-nums text-faint">{items.length}</span>
        ) : null}
      </h2>

      {items.length > 0 ? (
        <ul className="mt-3 space-y-3">
          {items.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              workspaceId={workspaceId}
              avatar={avatars.get(comment.authorId) ?? null}
              mine={comment.authorId === myId}
              canRemove={comment.authorId === myId || canRemoveAny}
              editing={editing === comment.id}
              onEdit={() => setEditing(comment.id)}
              onDoneEditing={() => setEditing(null)}
              onSaved={refresh}
              onRemove={async () => {
                await remove.mutateAsync(comment.id);
              }}
            />
          ))}
        </ul>
      ) : comments.isSuccess ? (
        <p className="mt-3 text-sm text-faint">{t('doc.comments.empty')}</p>
      ) : null}

      {canComment ? (
        <Composer
          workspaceId={workspaceId}
          documentId={documentId}
          onPosted={refresh}
          onEditLast={() => {
            const last = lastOwnMessage(items, myId);
            if (last) setEditing(last);
          }}
        />
      ) : null}
    </section>
  );
}

function CommentItem({
  comment,
  workspaceId,
  avatar,
  mine,
  canRemove,
  editing,
  onEdit,
  onDoneEditing,
  onSaved,
  onRemove,
}: {
  comment: DocumentComment;
  workspaceId: string;
  avatar: Parameters<typeof Avatar>[0]['avatar'];
  mine: boolean;
  canRemove: boolean;
  editing: boolean;
  onEdit: () => void;
  onDoneEditing: () => void;
  onSaved: () => Promise<unknown>;
  onRemove: () => Promise<void>;
}) {
  const { t } = useT();
  return (
    <li
      id={`doc-comment-${comment.id}`}
      data-doc-comment=""
      className="scroll-mt-16 rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <Avatar name={comment.authorName} seed={comment.authorId} avatar={avatar} size="sm" />
          <span className="truncate text-sm font-medium text-content">{comment.authorName}</span>
          {comment.authorKind === 'agent' ? <AgentBadge /> : null}
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {/* The time is the comment's own link, as on an issue. */}
          <a
            href={`#doc-comment-${comment.id}`}
            className="whitespace-nowrap rounded text-xs text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
          </a>
          {mine && !editing ? (
            <button
              type="button"
              onClick={onEdit}
              className="-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              aria-label={t('comment.editYours')}
            >
              {t('comment.edit')}
            </button>
          ) : null}
          <DeleteButton
            allowed={canRemove}
            kind="comment"
            name={quotePreview(comment.body)}
            onConfirm={onRemove}
            className="-my-1"
          />
        </span>
      </div>

      {editing ? (
        <InlineEdit
          initial={comment.body}
          label={t('comment.editYours')}
          maxLength={COMMENT_MAX_LENGTH}
          onDone={onDoneEditing}
          onSave={async (words) => {
            await call(contracts['documentComments.update'], {
              params: { workspaceId, commentId: comment.id },
              body: { body: words },
            });
            await onSaved();
          }}
        />
      ) : (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">
          <Mentions workspaceId={workspaceId} text={comment.body} mentions={comment.mentions} />
          {comment.editedAt ? (
            <span
              className="ml-1.5 text-xs text-faint"
              title={t('comment.editedAt', { when: formatDateTime(comment.editedAt) })}
            >
              {t('comment.edited')}
            </span>
          ) : null}
        </p>
      )}
    </li>
  );
}

/** The box a new comment is written in, with @name and :emoji suggestions. */
function Composer({
  workspaceId,
  documentId,
  onPosted,
  onEditLast,
}: {
  workspaceId: string;
  documentId: string;
  onPosted: () => Promise<unknown>;
  /** Up in the empty box edits your last comment, as in chat and on an issue. */
  onEditLast: () => void;
}) {
  const { t } = useT();
  const mod = useModKey();
  const [body, setBody] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const { list: people } = usePeople(workspaceId);
  const myId = useMyId();
  const mentions = useMentionSuggest({
    field,
    value: body,
    onChange: setBody,
    members: people,
    me: myId,
  });
  const emoji = useEmojiSuggest({ field, value: body, onChange: setBody });
  const suggest = combineSuggest(mentions, emoji);

  const post = useMutation({
    mutationFn: (text: string) =>
      call(contracts['documentComments.create'], {
        params: { workspaceId, documentId },
        body: { body: text },
      }),
    onSuccess: async () => {
      setBody('');
      await onPosted();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (text && !post.isPending) post.mutate(text);
  }

  return (
    <form onSubmit={onSubmit} className="mt-4">
      <div className="relative">
        <textarea
          ref={field}
          value={body}
          data-doc-comment-box=""
          data-unsaved={body.trim() ? 'true' : undefined}
          maxLength={COMMENT_MAX_LENGTH}
          onChange={(event) => {
            setBody(event.target.value);
            suggest.track();
          }}
          onKeyDown={(event) => {
            if (suggest.onKeyDown(event)) return;
            if (isEditLastKey(event, body)) {
              event.preventDefault();
              onEditLast();
              return;
            }
            if (isSubmitKey(event.nativeEvent)) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          onKeyUp={(event) => {
            if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
              suggest.track();
            }
          }}
          onClick={suggest.track}
          onBlur={() => requestAnimationFrame(suggest.track)}
          aria-autocomplete="list"
          {...suggest.field}
          placeholder={t('doc.comments.placeholder')}
          rows={3}
          aria-label={t('comment.new')}
          className="w-full resize-none rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        />
        {suggest.menu}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="min-w-0 text-xs text-faint">
          {t('comment.hintMention')} <Kbd>{mod}</Kbd> <Kbd>Enter</Kbd> {t('comment.hintSend')}
        </span>
        <button
          type="submit"
          disabled={post.isPending || !body.trim()}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {t('comment.submit')}
        </button>
      </div>

      {post.isError ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(post.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
