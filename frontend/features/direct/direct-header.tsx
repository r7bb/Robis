'use client';

import { useEffect, useState } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reveal } from '../../lib/use-scroll-to-hash.ts';
import { PinsDialog } from '../chat/message-pins.tsx';
import { HuddleButton } from '../huddles/huddle-bar.tsx';
import { ConfirmButton } from './direct-dialog.tsx';
import type { Conversation } from './direct-model.ts';
import { useBlock, useDirectPins, useLeaveDirect, useMuteDirect } from './use-direct.ts';

const HEADER_BUTTON =
  'shrink-0 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * Over a conversation: back (on a phone), who it is with, and its actions
 * in a row that folds into More when narrow: pins, mute, block (a 1:1) and
 * leave.
 */
export function DirectHeader({
  workspaceId,
  conversationId,
  name,
  details,
  onBack,
  onLeft,
  open = false,
}: {
  workspaceId: string;
  conversationId: string;
  name: string;
  details: Conversation | undefined;
  onBack: () => void;
  /** Once you have left it: back to the list, as it is no longer yours. */
  onLeft: () => void;
  /** Open to new words, and so to a huddle. */
  open?: boolean;
}) {
  const { t } = useT();
  const mute = useMuteDirect(workspaceId, conversationId);
  return (
    <header className="flex items-center gap-2 border-b border-line px-4 py-3">
      <button
        type="button"
        onClick={onBack}
        className="rounded-md px-1.5 py-0.5 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:hidden"
        aria-label={t('direct.backToList')}
      >
        ‹
      </button>
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-content">{name || ' '}</h2>
      <div className="min-w-0 shrink">
        <OverflowBar label={t('direct.actions')} moreLabel={t('direct.moreActions')}>
          <HuddleButton place={open ? { kind: 'direct', id: conversationId } : null} label={name} />
          <DirectPins workspaceId={workspaceId} conversationId={conversationId} />
          {details ? (
            <button
              type="button"
              onClick={() => mute.mutate(!details.muted)}
              disabled={mute.isPending}
              aria-pressed={details.muted}
              title={t('direct.muteTip')}
              className={HEADER_BUTTON}
            >
              {details.muted ? t('direct.unmute') : t('direct.mute')}
            </button>
          ) : null}
          {details ? <BlockButton workspaceId={workspaceId} details={details} /> : null}
          {details ? (
            <LeaveButton
              workspaceId={workspaceId}
              conversationId={conversationId}
              onLeft={onLeft}
            />
          ) : null}
        </OverflowBar>
      </div>
    </header>
  );
}

/** A count when anything is pinned, opening the list; choosing one goes to it. */
function DirectPins({
  workspaceId,
  conversationId,
}: {
  workspaceId: string;
  conversationId: string;
}) {
  const { t } = useT();
  const pins = useDirectPins(workspaceId, conversationId);
  const [open, setOpen] = useState(false);
  // The pin chosen, gone to once the list has closed and handed focus back.
  const [goTo, setGoTo] = useState<string | null>(null);
  useEffect(() => {
    if (open || !goTo) return;
    const target = document.getElementById(`message-${goTo}`);
    if (target) reveal(target);
    setGoTo(null);
  }, [open, goTo]);
  const count = pins.data?.pins.length ?? 0;
  if (count === 0) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={HEADER_BUTTON}>
        {t('direct.pinnedCount', { count })}
      </button>
      {open && pins.data ? (
        <PinsDialog
          pins={pins.data.pins}
          title={t('direct.pinnedTitle')}
          onChoose={setGoTo}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** Leave, asked once more first: it is for good, as nothing brings the conversation back. */
function LeaveButton({
  workspaceId,
  conversationId,
  onLeft,
}: {
  workspaceId: string;
  conversationId: string;
  onLeft: () => void;
}) {
  const { t } = useT();
  const leave = useLeaveDirect(workspaceId, conversationId);
  return (
    <ConfirmButton
      label={t('direct.leave')}
      title={t('direct.leaveTitle')}
      body={t('direct.leaveBody')}
      confirmLabel={t('direct.leave')}
      onConfirm={async () => {
        await leave.mutateAsync();
        onLeft();
      }}
      className={HEADER_BUTTON}
    />
  );
}

/**
 * Block the other person of a 1:1, asked once more first. They are not
 * told; this conversation closes and neither of you can start another.
 */
function BlockButton({ workspaceId, details }: { workspaceId: string; details: Conversation }) {
  const { t } = useT();
  const block = useBlock(workspaceId);
  const other = details.people[0];
  if (details.isGroup || !other || other.left) return null;
  return (
    <ConfirmButton
      label={t('direct.block')}
      title={t('direct.blockTitle', { name: other.name })}
      body={t('direct.blockBody', { name: other.name })}
      confirmLabel={t('direct.block')}
      onConfirm={() => block.mutateAsync({ userId: other.id, blocked: true })}
      className={HEADER_BUTTON}
    />
  );
}
