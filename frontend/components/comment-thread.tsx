'use client';

import {
  COMMENT_MAX_LENGTH,
  contracts,
  isAudioType,
  splitDecisionKeys,
  splitMentions,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ClipboardEvent,
  type FormEvent,
  Fragment,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Summarise } from '../features/assist/summarise.tsx';
import { isEditLastKey, lastOwnMessage } from '../features/chat/chat-place.ts';
import { DecisionKeyLink } from '../features/decisions/decision-key-link.tsx';
import { useMentionSuggest } from '../features/feed/mention-suggest.tsx';
import { AttachmentFiles } from '../features/issues/attachment-files.tsx';
import { type Attachment, uploadable } from '../features/issues/attachments.tsx';
import { PinnedComment, PinnedMark, PinToggle } from '../features/issues/pinned-comment.tsx';
import { quoteForReply } from '../features/issues/quote-reply.ts';
import { useOnIssueKey } from '../features/issues/use-issue-keys.ts';
import { ReplyPicker } from '../features/replies/reply-picker.tsx';
import { usePutReply } from '../features/replies/use-put-reply.ts';
import { StatusEmoji } from '../features/status/status-emoji.tsx';
import {
  speechLang,
  useVoiceRecorder,
  type VoiceDraft,
  type VoiceRecorder,
} from '../features/voice/use-voice-recorder.ts';
import { commentWords, secondsFromName, voiceNoteName } from '../features/voice/voice-note.ts';
import { VoicePlayer } from '../features/voice/voice-player.tsx';
import { VoiceButton, VoicePanel } from '../features/voice/voice-recorder.tsx';
import { BASE_URL, type CommentMention, call } from '../lib/api.ts';
import { fileBadge } from '../lib/attachable.ts';
import { combineSuggest } from '../lib/emoji/combine-suggest.tsx';
import { useEmojiSuggest } from '../lib/emoji/use-emoji-suggest.tsx';
import { formatDateTime } from '../lib/i18n/format.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { commentDraftBox } from '../lib/kept-draft.ts';
import { meQuery } from '../lib/me-query.ts';
import { personTitle } from '../lib/person-title.ts';
import { quotePreview } from '../lib/quote-preview.ts';
import { remembered } from '../lib/remembered.ts';
import { isSubmitKey } from '../lib/submit-key.ts';
import { useKeptDraft } from '../lib/use-kept-draft.ts';
import { useMemberAvatars, useMemberFacts, useMemberStatuses } from '../lib/use-member-avatars.ts';
import { usePendingComments } from '../lib/use-pending-comments.ts';
import { useMyId, usePeople } from '../lib/use-people.ts';
import { useScrollToHash } from '../lib/use-scroll-to-hash.ts';
import { CommentReactions } from './comment-reactions.tsx';
import { CopyCommentLink, CopyCommentText } from './copy-comment-link.tsx';
import { DeleteButton } from './delete-button.tsx';
import { EmptyView } from './empty-view.tsx';
import { InlineEdit } from './inline-edit.tsx';
import { LinkedText } from './linked-text.tsx';
import { OverflowBar } from './overflow-bar.tsx';
import { Avatar } from './ui/avatar.tsx';
import { Kbd, useModKey } from './ui/kbd.tsx';
import { AgentBadge } from './ui/primitives.tsx';

/** A thread this long is worth a summary (D3), where assistance is on. */
const SUMMARY_FROM = 3;

/**
 * Comments on an issue.
 *
 * `@handle` in the body is picked up by the worker and turned into a
 * notification for that person, so the composer hints at it. Resolution
 * happens server-side against workspace members -- the client deliberately
 * does not autocomplete, because an unresolvable handle is harmless and
 * pretending otherwise would mean shipping the member list to render a textbox.
 */
export function CommentThread({
  workspaceId,
  issueId,
  canComment,
  canPin = false,
}: {
  workspaceId: string;
  issueId: string;
  canComment: boolean;
  /** Whoever may change the issue may pin one comment to its top. */
  canPin?: boolean;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const [body, setBody] = useState('');
  // Half a comment survives a reload or a look at another issue.
  useKeptDraft(canComment ? commentDraftBox(issueId) : null, body, setBody);
  // Teammates suggested while an @name is being written, as in a feed post.
  const field = useRef<HTMLTextAreaElement>(null);
  const { list: people } = usePeople(workspaceId);
  const myId = useMyId();
  const mod = useModKey();
  const mentions = useMentionSuggest({
    field,
    value: body,
    onChange: setBody,
    members: people,
    me: myId,
  });
  const emoji = useEmojiSuggest({ field, value: body, onChange: setBody });
  // People by @name and emoji by :name, on the one box.
  const mention = combineSuggest(mentions, emoji);
  /** A saved reply, put in where the caret is. */
  const putReply = usePutReply(field, body, setBody);
  // R on the issue: to the box, with whatever words are selected quoted.
  useOnIssueKey('reply', () => {
    if (!canComment) return;
    const next = quoteForReply(body, selectedOnIssue(field.current));
    setBody(next);
    requestAnimationFrame(() => {
      const box = field.current;
      box?.focus();
      box?.setSelectionRange(next.length, next.length);
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    });
  });
  // The comment of yours whose words are open to change, if any.
  const [editing, setEditing] = useState<string | null>(null);
  // Images pasted into the comment box, attached once the comment exists.
  const [drafts, setDrafts] = useState<File[]>([]);
  // A voice note, its words typed out in the language the page is in.
  const voice = useVoiceRecorder(speechLang(locale));

  const avatars = useMemberAvatars();
  const statuses = useMemberStatuses();
  const facts = useMemberFacts();
  const key = ['comments', workspaceId, issueId] as const;
  const path = `/workspaces/${workspaceId}/issues/${issueId}/comments`;

  const me = useQuery({
    ...meQuery(),
    retry: false,
  });

  // Kept on the device, so the thread reads with no network (C8).
  const comments = useQuery({
    queryKey: key,
    queryFn: remembered(`comments:${issueId}`, () =>
      call(contracts['comments.list'], { params: { workspaceId, issueId } }),
    ),
  });
  // A link to one comment opens the issue at it, once the comments are drawn.
  useScrollToHash(comments.isSuccess);

  const attachmentsKey = ['attachments', workspaceId, issueId] as const;
  const attachments = useQuery({
    queryKey: attachmentsKey,
    queryFn: remembered(`attachments:${issueId}`, () =>
      call(contracts['attachments.list'], { params: { workspaceId, issueId } }),
    ),
  });
  const offline = usePendingComments(workspaceId, issueId);

  /*
   * A comment and its images are separate requests. If an image fails after
   * the comment is posted, the comment is kept (`posted`) and only the images
   * still waiting are retried, so trying again never posts the words twice.
   */
  const [posted, setPosted] = useState<string | null>(null);

  const post = useMutation({
    mutationFn: async (typed: string) => {
      const note = voice.draft;
      // Words alone are queued like a board write, so they are kept with no
      // network and sent once it is back (C8). Pictures and voice notes need
      // the comment's id to attach to, so a comment with them still goes straight.
      if (drafts.length === 0 && !note && !posted) {
        await offline.queue(typed);
        setBody('');
        return;
      }
      const text = wordsToPost(typed, voice, t('voice.note'));
      let commentId = posted;
      if (!commentId) {
        const created = await call(contracts['comments.create'], {
          params: { workspaceId, issueId },
          body: { body: text },
        });
        commentId = created.comment.id;
        setPosted(commentId);
        setBody('');
        queryClient.invalidateQueries({ queryKey: key });
      }

      // Comments need a connection anyway, so their images upload directly
      // rather than through the offline queue the issue's own images use.
      for (const file of drafts) {
        const image = await uploadable(file, locale);
        const response = await fetch(
          `${BASE_URL}${path.replace(/\/comments$/, '')}/attachments?commentId=${commentId}`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': image.type },
            body: image,
          },
        );
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          throw new Error(
            t('comment.imageFailed', { reason: String(payload?.message ?? response.status) }),
          );
        }
        setDrafts((current) => current.filter((draft) => draft !== file));
        queryClient.invalidateQueries({ queryKey: attachmentsKey });
      }
      if (note) {
        await attachVoice(commentId, note);
        voice.discard();
        queryClient.invalidateQueries({ queryKey: attachmentsKey });
      }
    },
    onSuccess: () => {
      setPosted(null);
      setDrafts([]);
      queryClient.invalidateQueries({ queryKey: attachmentsKey });
    },
  });

  /** Send a voice note to its comment, under a name that says how long it is. */
  async function attachVoice(commentId: string, note: VoiceDraft) {
    const name = voiceNoteName(note.seconds, note.type);
    const response = await fetch(
      `${BASE_URL}/workspaces/${workspaceId}/issues/${issueId}/attachments?commentId=${commentId}&name=${encodeURIComponent(name)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': note.type },
        body: note.blob,
      },
    );
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(
        t('voice.failedUpload', { reason: String(payload?.message ?? response.status) }),
      );
    }
  }

  function onPasteImage(event: ClipboardEvent<HTMLTextAreaElement>) {
    const images = [...event.clipboardData.items]
      .filter((item) => item.type.startsWith('image/'))
      .flatMap((item) => item.getAsFile() ?? []);
    if (images.length === 0) return;
    event.preventDefault();
    setDrafts((current) => [...current, ...images]);
  }

  const remove = useMutation({
    mutationFn: (commentId: string) =>
      call(contracts['comments.delete'], { params: { workspaceId, commentId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  const pinning = useMutation({
    mutationFn: ({ commentId, on }: { commentId: string; on: boolean }) =>
      call(contracts[on ? 'comments.pin' : 'comments.unpin'], {
        params: { workspaceId, commentId },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // After a partial failure the words are already posted; only images remain.
    if (canSend(body, posted, voice)) post.mutate(body.trim());
  }

  const items = comments.data?.comments ?? [];
  const pinned = items.find((comment) => comment.pinnedAt);
  const submitLabel = t(submitKey(posted, voice));

  return (
    <section className="mt-8 sm:mt-12">
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-semibold text-content">
          {t('comment.heading')}
          {items.length > 0 && (
            <span className="ml-2 font-normal tabular-nums text-faint">{items.length}</span>
          )}
        </h2>
        {items.length >= SUMMARY_FROM ? (
          <span className="ml-auto">
            <Summarise
              workspaceId={workspaceId}
              kind="issue"
              id={issueId}
              sourceHref={(source) => (source === issueId ? '#' : `#comment-${source}`)}
            />
          </span>
        ) : null}
      </div>

      <PinnedComment
        comment={pinned}
        onUnpin={
          canPin && pinned ? () => pinning.mutate({ commentId: pinned.id, on: false }) : undefined
        }
        unpinning={pinning.isPending}
      />

      <ul className="mt-3 space-y-3">
        {items.map((comment) => (
          <li
            key={comment.id}
            id={`comment-${comment.id}`}
            className="scroll-mt-16 rounded-lg border border-line bg-raised p-4"
          >
            {/* Centred, not on the baseline: the Agent badge's own box moved
                an agent's line, and the time with it, out of step with the rest. */}
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <Avatar
                  name={comment.authorName}
                  seed={comment.authorId}
                  avatar={avatars.get(comment.authorId) ?? null}
                  size="sm"
                />
                <span
                  className="truncate text-sm font-medium text-content"
                  // What they do, their bio and their local time on a hover, as in chat.
                  title={personTitle(
                    comment.authorName,
                    facts.get(comment.authorId) ?? {},
                    new Date(),
                    locale,
                  )}
                >
                  {comment.authorName}
                </span>
                <StatusEmoji status={statuses.get(comment.authorId)} />
                {comment.authorKind === 'agent' && <AgentBadge />}
              </span>

              <span className="flex min-w-0 flex-1 items-center justify-end gap-3">
                <PinnedMark pinnedAt={comment.pinnedAt} />
                {/* The time is the comment's own link, as on GitHub. */}
                <a
                  href={`#comment-${comment.id}`}
                  className="shrink-0 whitespace-nowrap rounded text-xs text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
                </a>
                {/* As many as fit beside the name and time; the rest in More. */}
                <OverflowBar label={t('comment.actions')} moreLabel={t('comment.moreActions')}>
                  <CopyCommentText body={comment.body} />
                  <CopyCommentLink
                    workspaceId={workspaceId}
                    issueId={issueId}
                    commentId={comment.id}
                  />
                  <PinToggle
                    allowed={canPin}
                    pinned={Boolean(comment.pinnedAt)}
                    busy={pinning.isPending}
                    onToggle={() =>
                      pinning.mutate({ commentId: comment.id, on: !comment.pinnedAt })
                    }
                  />
                  {/* Own comments only; the API also refuses others unless you
                      are an admin, so this just avoids offering a dead control. */}
                  {me.data?.user.id === comment.authorId && editing !== comment.id ? (
                    <button
                      type="button"
                      onClick={() => setEditing(comment.id)}
                      className="-my-1 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                      aria-label={t('comment.editYours')}
                    >
                      {t('comment.edit')}
                    </button>
                  ) : null}
                </OverflowBar>
                {/* The slot stays when Delete does not, so every row ends in the same place. */}
                <span className="flex w-6 shrink-0 justify-end">
                  <DeleteButton
                    allowed={me.data?.user.id === comment.authorId}
                    kind="comment"
                    name={quotePreview(comment.body)}
                    onConfirm={() => remove.mutateAsync(comment.id)}
                    className="-my-1"
                  />
                </span>
              </span>
            </div>

            {/* A voice note comes first; its words, typed out, read under it. */}
            <CommentVoice
              items={(attachments.data?.attachments ?? []).filter(
                (a) => a.commentId === comment.id,
              )}
            />
            {editing === comment.id ? (
              <InlineEdit
                initial={comment.body}
                label={t('comment.editYours')}
                maxLength={COMMENT_MAX_LENGTH}
                onDone={() => setEditing(null)}
                onSave={async (words) => {
                  await call(contracts['comments.update'], {
                    params: { workspaceId, commentId: comment.id },
                    body: { body: words },
                  });
                  await queryClient.invalidateQueries({ queryKey: key });
                }}
              />
            ) : (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">
                <Mentions
                  workspaceId={workspaceId}
                  text={comment.body}
                  mentions={comment.mentions ?? []}
                />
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

            <CommentImages
              items={(attachments.data?.attachments ?? []).filter(
                (a) => a.commentId === comment.id,
              )}
            />
            <CommentReactions
              workspaceId={workspaceId}
              issueId={issueId}
              commentId={comment.id}
              reactions={comment.reactions ?? []}
              canReact={canComment}
            />
          </li>
        ))}
      </ul>

      {offline.pending.length > 0 ? (
        <ul className="mt-3 space-y-3" aria-label={t('comment.notSentList')}>
          {offline.pending.map((waiting) => (
            <li
              key={waiting.id}
              data-pending-comment
              className="rounded-lg border border-dashed border-line bg-raised p-4"
            >
              <span className="text-xs text-faint">{t('comment.notSentYet')}</span>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">
                {waiting.body}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {offline.refused.map((refused) => (
        <div
          key={refused.id}
          role="alert"
          className="mt-3 rounded-lg border border-danger/40 bg-raised p-4 text-sm"
        >
          <p className="text-danger-soft">{t('comment.notSent', { reason: refused.reason })}</p>
          <p className="mt-2 whitespace-pre-wrap break-words text-muted">{refused.body}</p>
          <div className="mt-3 flex gap-3">
            {canComment ? (
              <button
                type="button"
                className="text-xs text-accent-soft hover:underline"
                onClick={() => {
                  setBody(refused.body);
                  void offline.dismiss(refused.id);
                }}
              >
                {t('comment.putBack')}
              </button>
            ) : null}
            <button
              type="button"
              className="text-xs text-muted hover:text-content"
              onClick={() => void offline.dismiss(refused.id)}
            >
              {t('comment.dismiss')}
            </button>
          </div>
        </div>
      ))}

      {items.length === 0 && offline.pending.length === 0 && comments.isSuccess && (
        <div className="mt-3">
          <EmptyView view="comments" canFill={canComment} />
        </div>
      )}

      {canComment && (
        <form onSubmit={onSubmit} className="mt-4">
          <div className="relative">
            <textarea
              ref={field}
              value={body}
              // What the empty thread's Write the first finds it by: its name follows the language.
              data-comment-box=""
              data-unsaved={body.trim() ? 'true' : undefined}
              onChange={(event) => {
                setBody(event.target.value);
                mention.track();
              }}
              onKeyDown={(event) => {
                if (mention.onKeyDown(event)) return;
                // Up in the empty box edits your last comment here, as in chat.
                if (isEditLastKey(event, body)) {
                  const last = lastOwnMessage(items, me.data?.user.id ?? null);
                  if (last) {
                    event.preventDefault();
                    setEditing(last);
                  }
                  return;
                }
                if (isSubmitKey(event.nativeEvent)) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              onKeyUp={(event) => {
                if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
                  mention.track();
                }
              }}
              onClick={mention.track}
              onBlur={() => requestAnimationFrame(mention.track)}
              aria-autocomplete="list"
              {...mention.field}
              onPaste={onPasteImage}
              placeholder={t('comment.placeholder')}
              rows={3}
              aria-label={t('comment.new')}
              className="w-full resize-none rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            />
            {mention.menu}
          </div>

          {drafts.length > 0 ? (
            <DraftImages
              files={drafts}
              onRemove={(index) => setDrafts((current) => current.filter((_, i) => i !== index))}
            />
          ) : null}
          <VoicePanel voice={voice} />

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-xs text-faint">
              <ReplyPicker onPick={putReply} />
              <VoiceButton voice={voice} />
              <span className="min-w-0">
                {t('comment.hintMention')} <Kbd>{mod}</Kbd> <Kbd>Enter</Kbd> {t('comment.hintSend')}
              </span>
            </span>

            <button
              type="submit"
              disabled={post.isPending || !canSend(body, posted, voice)}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
            >
              {submitLabel}
            </button>
          </div>
        </form>
      )}

      {post.isError && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(post.error as Error).message}
        </p>
      )}
    </section>
  );
}

/**
 * Highlight each `@handle` that meant someone, as written, and say who it
 * is now when they have changed their name since.
 *
 * The split comes from `@robis/shared` rather than a regex here, and only
 * handles the server resolved when the comment was written are marked, so
 * what is highlighted is exactly who was notified.
 */
/**
 * The words selected on this issue (its page, or its peek over the board),
 * or none: a selection in the chat or the board behind is not what R answers.
 */
function selectedOnIssue(box: HTMLElement | null): string {
  const selection = window.getSelection();
  const issue = box?.closest('[data-peek]') ?? box?.closest('main');
  if (!selection || selection.isCollapsed || !issue) return '';
  const inside = (node: Node | null) => node !== null && issue.contains(node);
  return inside(selection.anchorNode) && inside(selection.focusNode) ? selection.toString() : '';
}

/**
 * A comment's words with its `@handles` marked, and each decision key
 * (DEC-12) a link to the decision: on an issue, and on a document.
 */
export function Mentions({
  workspaceId,
  text,
  mentions,
}: {
  workspaceId: string;
  text: string;
  mentions: readonly CommentMention[];
}) {
  const { t } = useT();
  const byHandle = new Map(mentions.map((mention) => [mention.handle, mention]));
  const nowHandle = (name: string) => t('comment.nowHandle', { name });
  const withKeys = (words: string) =>
    splitDecisionKeys(words).map((piece, index) =>
      'decisionKey' in piece ? (
        <DecisionKeyLink
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          key={index}
          workspaceId={workspaceId}
          decisionKey={piece.decisionKey}
        />
      ) : (
        piece.text
      ),
    );
  // Web addresses first, so a handle inside one stays part of it.
  return (
    <LinkedText text={text} renderText={(words) => marked(words, byHandle, nowHandle, withKeys)} />
  );
}

function marked(
  text: string,
  byHandle: ReadonlyMap<string, CommentMention>,
  nowHandle: (name: string) => string,
  withKeys: (words: string) => ReactNode,
) {
  return (
    <>
      {splitMentions(text).map((segment, index) => {
        const mention = segment.handle ? byHandle.get(segment.handle) : undefined;
        if (!mention) {
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          return <Fragment key={index}>{withKeys(segment.text)}</Fragment>;
        }
        const renamed = mention.username !== mention.handle;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          <span key={index} className="rounded bg-accent/15 px-1 text-accent-soft">
            {segment.text}
            {renamed ? (
              <span className="ml-1 text-xs text-muted">{nowHandle(mention.username)}</span>
            ) : null}
          </span>
        );
      })}
    </>
  );
}

/** A comment's own images, small, each opening full size in a new tab. */
function CommentImages({ items }: { items: Attachment[] }) {
  const { t } = useT();
  if (items.length === 0) return null;
  const images = items.filter((item) => item.name === null);
  // A PDF or text file on a comment (one added through the API) downloads like one on the issue.
  // A voice note has its own player (`CommentVoice`).
  const files = items.flatMap((item) =>
    item.name === null || isAudioType(item.contentType)
      ? []
      : [
          {
            id: item.id,
            name: item.name,
            bytes: item.bytes,
            url: item.url,
            badge: fileBadge(item.contentType),
          },
        ],
  );
  return (
    <>
      {images.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {images.map((item) => (
            <li key={item.id}>
              <a
                href={`${BASE_URL}${item.url}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block h-20 w-20 overflow-hidden rounded-md border border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                aria-label={t('files.openImage')}
              >
                {/* biome-ignore lint/performance/noImgElement: served by the API with the session cookie */}
                <img
                  src={`${BASE_URL}${item.url}`}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <AttachmentFiles rows={files} />
    </>
  );
}

/** Whether the box has something to send: words, a voice note, or files still to attach. */
function canSend(body: string, posted: string | null, voice: VoiceRecorder): boolean {
  if (voice.busy) return false;
  return body.trim().length > 0 || posted !== null || voice.draft !== null;
}

/** What the send button says: Comment, or what is left to retry after the words went. */
function submitKey(posted: string | null, voice: VoiceRecorder) {
  if (!posted) return 'comment.submit' as const;
  return voice.draft ? ('voice.retry' as const) : ('comment.retryImages' as const);
}

/** A voice note's words are the comment, after anything typed in the box. */
function wordsToPost(typed: string, voice: VoiceRecorder, fallback: string): string {
  return voice.draft ? commentWords(typed, voice.words, fallback) : typed;
}

/** A comment's voice notes, each with a player; the comment's words are what was said. */
function CommentVoice({ items }: { items: Attachment[] }) {
  const { t } = useT();
  const notes = items.filter((item) => isAudioType(item.contentType));
  if (notes.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {notes.map((item) => (
        <li key={item.id}>
          <VoicePlayer
            source={{ url: item.url }}
            seconds={secondsFromName(item.name)}
            label={t('voice.note')}
          />
        </li>
      ))}
    </ul>
  );
}

/** Pasted images waiting for the comment to be posted. */
function DraftImages({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  const { t } = useT();
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    const made = files.map((file) => URL.createObjectURL(file));
    setUrls(made);
    return () => {
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [files]);

  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {urls.map((url, index) => (
        <li key={url} className="relative">
          {/* biome-ignore lint/performance/noImgElement: a local object URL */}
          <img src={url} alt="" className="h-16 w-16 rounded-md border border-line object-cover" />
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={t('comment.removePasted')}
            // The mark stays small; an unseen margin makes it a finger's width to press.
            className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-surface text-xs text-muted ring-1 ring-line after:absolute after:-inset-2 after:rounded-full after:content-[''] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
