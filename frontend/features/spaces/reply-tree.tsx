'use client';

import { contracts, SPACE_REPLY_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { ApiError, call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { replyDraftBox } from '../../lib/kept-draft.ts';
import { replyHref } from '../../lib/links.ts';
import { factsOf, personTitle } from '../../lib/person-title.ts';
import { ago } from '../../lib/time.ts';
import { useKeptDraft } from '../../lib/use-kept-draft.ts';
import { usePeople } from '../../lib/use-people.ts';
import type { Reaction } from '../feed/feed-model.ts';
import { useMentionSuggest } from '../feed/mention-suggest.tsx';
import { MentionText } from '../feed/mention-text.tsx';
import { ReactionBar } from '../feed/reaction-bar.tsx';
import { CopySpaceLink } from './copy-space-link.tsx';
import { mentionFieldProps } from './mention-field.ts';
import { descendants, type ReplyNode, threadKey } from './spaces-model.ts';
import { EditedMark, ReplyEditor } from './word-edit.tsx';

/**
 * A thread's replies as a tree: each reply with its reactions, Reply, and
 * for whoever asked a question, Mark as the answer. A branch can be hidden.
 * A reply taken down keeps its place, so the replies under it still read.
 */

const QUIET =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export type TreeContext = {
  workspaceId: string;
  threadId: string;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  /** May mark the answer: the asker of a question, or an admin. */
  mayMark: boolean;
  /** May take down anyone's reply. */
  mayModerate: boolean;
  /** May reply at all. */
  mayReply: boolean;
  solvedReplyId: string | null;
  /** Reply boxes with a kept draft on this device, by box name. */
  drafts: ReadonlySet<string>;
};

export function ReplyBox({
  ctx,
  parentId,
  onDone,
  autoFocus = false,
  label,
}: {
  ctx: TreeContext;
  parentId?: string;
  onDone?: () => void;
  autoFocus?: boolean;
  label: string;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [body, setBody] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  // A half-written reply waits on this device, even when its box is closed.
  useKeptDraft(ctx.mayReply ? replyDraftBox(ctx.threadId, parentId) : null, body, setBody);
  const { list: members } = usePeople(ctx.workspaceId);
  // @name suggests a teammate, who hears of the reply as a mention.
  const mention = useMentionSuggest({ field, value: body, onChange: setBody, members, me: ctx.me });
  const send = useMutation({
    mutationFn: () =>
      call(contracts['spaces.reply'], {
        params: { workspaceId: ctx.workspaceId, threadId: ctx.threadId },
        body: { body: body.trim(), ...(parentId ? { parentId } : {}) },
      }),
    onSuccess: () => {
      setBody('');
      void queryClient.invalidateQueries({ queryKey: threadKey(ctx.workspaceId, ctx.threadId) });
      onDone?.();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.trim() && !send.isPending) send.mutate();
  }
  // Cmd or Ctrl with Enter sends, as in chat; Escape closes a nested box.
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit(event);
    if (event.key === 'Escape' && onDone) onDone();
  }
  return (
    <form onSubmit={submit} aria-label={label} className="relative space-y-2">
      <textarea
        ref={field}
        aria-label={label}
        // biome-ignore lint/a11y/noAutofocus: opened by pressing Reply, so focus belongs in it
        autoFocus={autoFocus}
        value={body}
        {...mentionFieldProps(mention, setBody, keys)}
        maxLength={SPACE_REPLY_MAX_LENGTH}
        placeholder={t('reply.placeholder')}
        className="min-h-20 w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      {mention.menu}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={send.isPending || !body.trim()}
          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {send.isPending ? t('reply.sending') : t('reply.reply')}
        </button>
        {onDone ? (
          <button type="button" onClick={onDone} className={QUIET}>
            {t('spaces.cancel')}
          </button>
        ) : null}
        <span className="ml-auto text-[0.6875rem] text-faint">{t('reply.keys')}</span>
      </div>
      {send.error ? (
        <p role="alert" className="text-xs text-danger-soft">
          {send.error instanceof ApiError ? send.error.message : t('reply.failed')}
        </p>
      ) : null}
    </form>
  );
}

function useReplyActions(ctx: TreeContext) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: threadKey(ctx.workspaceId, ctx.threadId) });
  const react = useMutation({
    mutationFn: ({ id, reaction, on }: { id: string; reaction: Reaction; on: boolean }) =>
      call(contracts[on ? 'spaces.react' : 'spaces.unreact'], {
        params: { workspaceId: ctx.workspaceId, targetId: id, reaction },
      }),
    onSettled: refresh,
  });
  const mark = useMutation({
    mutationFn: (replyId: string | null) =>
      call(contracts['spaces.solve'], {
        params: { workspaceId: ctx.workspaceId, threadId: ctx.threadId },
        body: { replyId },
      }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (replyId: string) =>
      call(contracts['spaces.deleteReply'], {
        params: { workspaceId: ctx.workspaceId, replyId },
      }),
    onSettled: refresh,
  });
  return { react, mark, remove };
}

function ReplyHeader({ node, ctx }: { node: ReplyNode; ctx: TreeContext }) {
  const { t, locale } = useT();
  if (node.deleted) return <p className="text-xs text-faint">{t('reply.takenDown')}</p>;
  const author = ctx.people.get(node.authorId);
  const name = author?.name ?? t('spaces.someone');
  return (
    <div className="flex items-center gap-2 text-xs">
      <Avatar name={name} seed={node.authorId} avatar={author?.avatar ?? null} size="sm" />
      <span
        className="font-medium text-content"
        title={personTitle(name, factsOf(author), new Date(), locale)}
      >
        {name}
      </span>
      <span className="text-faint">{ago(node.createdAt)}</span>
      {ctx.solvedReplyId === node.id ? (
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6875rem] font-medium text-emerald-300">
          {t('reply.theAnswer')}
        </span>
      ) : null}
    </div>
  );
}

/** Reply, Mark as the answer, and Take down, each for whoever may. */
function ReplyActions({
  node,
  ctx,
  onReply,
  onEdit,
}: {
  node: ReplyNode;
  ctx: TreeContext;
  onReply: () => void;
  onEdit: () => void;
}) {
  const { mark, remove } = useReplyActions(ctx);
  const { t } = useT();
  const isAnswer = ctx.solvedReplyId === node.id;
  const mine = ctx.me === node.authorId;
  const mayRemove = mine || ctx.mayModerate;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-0.5">
      {ctx.mayReply ? (
        <button type="button" className={QUIET} onClick={onReply}>
          {t('reply.reply')}
          {ctx.drafts.has(replyDraftBox(ctx.threadId, node.id)) ? (
            <span className="ml-1 text-[0.625rem] text-accent-soft">{t('reply.draft')}</span>
          ) : null}
        </button>
      ) : null}
      <CopySpaceLink href={replyHref(ctx.workspaceId, ctx.threadId, node.id)} />
      {mine && ctx.mayReply ? (
        <button type="button" className={QUIET} onClick={onEdit}>
          {t('rules.edit')}
        </button>
      ) : null}
      {ctx.mayMark ? (
        <button
          type="button"
          className={QUIET}
          disabled={mark.isPending}
          onClick={() => mark.mutate(isAnswer ? null : node.id)}
        >
          {isAnswer ? t('reply.notTheAnswer') : t('reply.markAnswer')}
        </button>
      ) : null}
      {mayRemove ? (
        <button
          type="button"
          className={QUIET}
          disabled={remove.isPending}
          onClick={() => remove.mutate(node.id)}
        >
          {t('reply.takeDown')}
        </button>
      ) : null}
    </div>
  );
}

function ReplyBody({
  node,
  ctx,
  onReply,
}: {
  node: ReplyNode;
  ctx: TreeContext;
  onReply: () => void;
}) {
  const { react } = useReplyActions(ctx);
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <ReplyEditor
        workspaceId={ctx.workspaceId}
        threadId={ctx.threadId}
        replyId={node.id}
        words={node.body}
        me={ctx.me}
        onDone={() => setEditing(false)}
      />
    );
  }
  return (
    <>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-content">
        <MentionText
          text={node.body}
          workspaceId={ctx.workspaceId}
          people={ctx.people}
          me={ctx.me}
        />
        <EditedMark at={node.editedAt} />
      </p>
      <div className="mt-2">
        <ReactionBar
          reactions={node.reactions}
          people={ctx.people}
          me={ctx.me}
          pending={react.isPending}
          onToggle={(reaction, on) => react.mutate({ id: node.id, reaction, on })}
          only={['helpful', 'thanks', 'insightful', 'celebrate']}
        />
      </div>
      <ReplyActions node={node} ctx={ctx} onReply={onReply} onEdit={() => setEditing(true)} />
    </>
  );
}

/** The replies under a reply, behind Hide and Show. */
function Branch({ node, ctx }: { node: ReplyNode; ctx: TreeContext }) {
  const [hidden, setHidden] = useState(false);
  const { t, plural } = useT();
  const under = descendants(node);
  if (under === 0) return null;
  return (
    <div className="ml-4 border-l border-line pl-3 sm:ml-6 sm:pl-4">
      <button
        type="button"
        aria-expanded={!hidden}
        onClick={() => setHidden(!hidden)}
        className="mb-1 mt-0.5 text-[0.6875rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {hidden
          ? plural('reply.showMore', under, { count: String(under) })
          : t('reply.hideReplies')}
      </button>
      {hidden ? null : <ReplyList nodes={node.children} ctx={ctx} />}
    </div>
  );
}

function ReplyItem({ node, ctx }: { node: ReplyNode; ctx: TreeContext }) {
  const [replying, setReplying] = useState(false);
  const { t } = useT();
  const isAnswer = ctx.solvedReplyId === node.id;
  const name = ctx.people.get(node.authorId)?.name ?? t('spaces.someone');
  return (
    <li id={`reply-${node.id}`} className="scroll-mt-24">
      <div
        className={`rounded-xl p-3 ${isAnswer ? 'bg-emerald-500/10 ring-1 ring-emerald-400/40' : ''}`}
      >
        <ReplyHeader node={node} ctx={ctx} />
        {node.deleted ? null : (
          <ReplyBody node={node} ctx={ctx} onReply={() => setReplying(true)} />
        )}
        {replying ? (
          <div className="mt-2">
            <ReplyBox
              ctx={ctx}
              parentId={node.id}
              autoFocus
              onDone={() => setReplying(false)}
              label={t('reply.replyToName', { name })}
            />
          </div>
        ) : null}
      </div>
      <Branch node={node} ctx={ctx} />
    </li>
  );
}

export function ReplyList({ nodes, ctx }: { nodes: ReplyNode[]; ctx: TreeContext }) {
  return (
    <ul className="space-y-1">
      {nodes.map((node) => (
        <ReplyItem key={node.id} node={node} ctx={ctx} />
      ))}
    </ul>
  );
}
