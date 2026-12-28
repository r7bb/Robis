'use client';

import { MESSAGE_MAX_LENGTH, type MessageReaction } from '@robis/shared';
import { DeleteButton } from '../../components/delete-button.tsx';
import { InlineEdit } from '../../components/inline-edit.tsx';
import { ReactionChips, ReactionPicker } from '../../components/reactions.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { quotePreview } from '../../lib/quote-preview.ts';
import { NoAnswerButton } from '../reminders/no-answer.tsx';
import type { DirectMessage } from './direct-model.ts';
import type { useDirectChanges } from './use-direct.ts';

/**
 * What may be done with a direct message, as a room's message has it:
 * react, reply and pin for anyone in the conversation; edit and delete for
 * its author alone; mark unread and report for everyone else's. Hidden until focused, and opened by a right click, a
 * long press or the menu key (the chat's MessageMenu presses these).
 */

type Changes = ReturnType<typeof useDirectChanges>;

const TOOL =
  'rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export function DirectTools({
  workspaceId,
  message,
  mine,
  open,
  changes,
  onReply,
  onEdit,
  onReport,
  onMarkUnread,
}: {
  workspaceId: string;
  message: DirectMessage;
  /** Written by the reader. */
  mine: boolean;
  /** The conversation still takes new words. */
  open: boolean;
  changes: Changes;
  onReply: (message: DirectMessage) => void;
  onEdit: () => void;
  /** Someone else's message, to the admins. */
  onReport: () => void;
  /** Someone else's message: it and what follows count as unread again. */
  onMarkUnread: () => void;
}) {
  const { t } = useT();
  const pinned = message.pinnedAt !== null;
  return (
    <div
      data-message-actions
      // Over the side the bubble leaves empty: the left of your own, the right of theirs.
      className={`pointer-events-none absolute top-0 z-10 flex -translate-y-1/2 items-center gap-0.5 whitespace-nowrap rounded-md border border-line bg-raised px-0.5 opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 ${mine ? 'left-1' : 'right-1'}`}
    >
      {open ? (
        <>
          {/* The menu has its own row of reactions. */}
          <span data-proxy-skip className="contents">
            <ReactionPicker
              onPick={(reaction) =>
                changes.react.mutate({ messageId: message.id, reaction, on: true })
              }
            />
          </span>
          <button
            type="button"
            onClick={() => onReply(message)}
            aria-label={t('chat.replyTo', { name: message.authorName })}
            className={TOOL}
          >
            {t('chat.reply')}
          </button>
          {mine && message.body ? (
            <button type="button" onClick={onEdit} className={TOOL}>
              {t('chat.edit')}
            </button>
          ) : null}
          {mine ? (
            <NoAnswerButton workspaceId={workspaceId} place="direct" messageId={message.id} />
          ) : null}
          <button
            type="button"
            onClick={() => changes.pin.mutate({ messageId: message.id, pinned: !pinned })}
            disabled={changes.pin.isPending}
            className={TOOL}
          >
            {pinned ? t('chat.unpin') : t('chat.pin')}
          </button>
        </>
      ) : null}
      {mine ? null : (
        <>
          <button
            type="button"
            onClick={onMarkUnread}
            title={t('chat.markUnreadTip')}
            aria-label={t('chat.markUnreadFrom', { name: message.authorName })}
            className={TOOL}
          >
            {t('chat.markUnread')}
          </button>
          <button type="button" onClick={onReport} className={TOOL}>
            {t('direct.report')}
          </button>
        </>
      )}
      {/* Asked once more first. Taking back your own words is always yours, closed or not. */}
      <DeleteButton
        allowed={mine}
        kind="message"
        name={quotePreview(message.body || 'a picture')}
        onConfirm={async () => {
          await changes.remove.mutateAsync(message.id);
        }}
        menuLabel={t('chat.delete')}
        className="rounded px-1"
      />
    </div>
  );
}

/** What is on a message, each a toggle for you while the conversation is open. */
export function DirectReactions({
  message,
  open,
  changes,
}: {
  message: DirectMessage;
  open: boolean;
  changes: Changes;
}) {
  return (
    <ReactionChips
      reactions={message.reactions}
      canReact={open}
      pending={changes.react.isPending}
      onToggle={(reaction: MessageReaction, on: boolean) =>
        changes.react.mutate({ messageId: message.id, reaction, on })
      }
    />
  );
}

/** Your own message's words, changed in place. */
export function DirectEdit({
  message,
  changes,
  onDone,
}: {
  message: DirectMessage;
  changes: Changes;
  onDone: () => void;
}) {
  const { t } = useT();
  return (
    <InlineEdit
      initial={message.body}
      label={t('chat.editYours')}
      maxLength={MESSAGE_MAX_LENGTH}
      onDone={onDone}
      onSave={async (body) => {
        await changes.edit.mutateAsync({ messageId: message.id, body });
      }}
    />
  );
}
