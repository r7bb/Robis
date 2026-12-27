'use client';

import { contracts, plainWords } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { localInputValue, scheduleChoices, sendsLine } from './schedule-times.ts';

const scheduledKey = (workspaceId: string) => ['scheduled', workspaceId] as const;

/** Your messages waiting to be sent in this workspace, soonest first. */
function useScheduled(workspaceId: string) {
  return useQuery({
    queryKey: scheduledKey(workspaceId),
    queryFn: () => call(contracts['scheduledMessages.list'], { params: { workspaceId } }),
  });
}

/** Keep a message to send later in this room. */
export function useScheduleMessage(workspaceId: string, channelId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, at }: { body: string; at: Date }) =>
      call(contracts['scheduledMessages.create'], {
        params: { workspaceId, channelId: channelId as string },
        body: { body, sendAt: at.toISOString() },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduledKey(workspaceId) }),
  });
}

const MENU_ITEM =
  'block w-full rounded-md px-2.5 py-1.5 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:bg-surface focus-visible:outline-none';

/**
 * Send later, beside Send: the usual moments in a tap, or a time picked.
 * Opens upwards, from the foot of the chat; Escape or a press outside closes it.
 */
export function ScheduleMenu({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (at: Date) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const menuId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const { t, locale } = useT();
  const now = new Date();
  const pick = (at: Date) => {
    setOpen(false);
    onPick(at);
  };
  // Open, it closes on Escape or a press anywhere outside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPress = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);
  const customAt = custom ? new Date(custom) : null;
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((was) => !was)}
        title={t('chat.sendLater')}
        className="h-9 shrink-0 rounded-md border border-line px-2.5 text-xs text-muted transition-colors hover:border-accent-soft hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
      >
        {t('chat.later')}
      </button>
      {open ? (
        <div
          id={menuId}
          data-schedule-menu
          className="absolute bottom-full right-0 z-30 mb-2 w-60 rounded-lg border border-line bg-raised p-1.5 shadow-xl"
        >
          <p className="px-2.5 pb-1 pt-0.5 text-xs font-medium text-muted">{t('chat.sendLater')}</p>
          {scheduleChoices(now, locale).map((choice) => (
            <button
              key={choice.label}
              type="button"
              onClick={() => pick(choice.at)}
              className={MENU_ITEM}
            >
              {choice.label}
            </button>
          ))}
          <div className="mt-1 border-t border-line px-1 pt-2">
            <label className="block text-xs text-faint">
              {t('chat.pickTime')}
              <input
                type="datetime-local"
                name="send-at"
                value={custom}
                min={localInputValue(now)}
                onChange={(event) => setCustom(event.target.value)}
                className="mt-1 block w-full rounded-md border border-line bg-surface px-2 py-1 text-base text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:text-sm"
              />
            </label>
            <button
              type="button"
              disabled={!customAt || Number.isNaN(customAt.getTime())}
              onClick={() => customAt && pick(customAt)}
              className="mt-1.5 w-full rounded-md bg-accent px-2 py-1 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
            >
              {t('chat.schedule')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Your messages waiting to be sent in this room, above the box: when each
 * goes, its words, and Send now or Cancel. Nobody else sees them.
 */
export function ScheduledStrip({
  workspaceId,
  channelId,
}: {
  workspaceId: string;
  channelId: string | null;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const scheduled = useScheduled(workspaceId);
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: scheduledKey(workspaceId) });
    if (channelId)
      void queryClient.invalidateQueries({ queryKey: ['messages', workspaceId, channelId] });
  };
  const cancel = useMutation({
    mutationFn: (scheduledId: string) =>
      call(contracts['scheduledMessages.delete'], { params: { workspaceId, scheduledId } }),
    onSettled: settle,
  });
  const sendNow = useMutation({
    mutationFn: (scheduledId: string) =>
      call(contracts['scheduledMessages.sendNow'], { params: { workspaceId, scheduledId } }),
    onSettled: settle,
  });
  const here = (scheduled.data?.scheduled ?? []).filter((item) => item.channelId === channelId);
  if (here.length === 0) return null;
  const now = new Date();
  const busy = cancel.isPending || sendNow.isPending;
  return (
    <ul
      aria-label={t('chat.scheduled')}
      className="space-y-1 border-t border-line bg-raised px-4 pt-2"
    >
      {here.map((item) => (
        <li key={item.id} className="flex items-center gap-2 text-xs">
          <span className="shrink-0 text-accent-soft">
            {sendsLine(item.sendAt, now, formatTagInUse(), locale)}
          </span>
          <span className="min-w-0 flex-1 truncate text-muted">{plainWords(item.body)}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => sendNow.mutate(item.id)}
            className="shrink-0 rounded px-1.5 py-0.5 text-faint hover:text-content disabled:opacity-50"
          >
            {t('chat.sendNow')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => cancel.mutate(item.id)}
            className="shrink-0 rounded px-1.5 py-0.5 text-faint hover:text-danger-soft disabled:opacity-50"
          >
            {t('chat.cancel')}
          </button>
        </li>
      ))}
    </ul>
  );
}
