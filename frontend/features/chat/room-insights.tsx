'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { reveal } from '../../lib/use-scroll-to-hash.ts';

type Insights = ResponseOf<(typeof contracts)['channels.insights']>;

/** "Mon 1 Dec", for a day's bar, in the reader's own way of writing dates. */
function dayName(day: string): string {
  return dateFormat({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

/**
 * How a room has been going, as Slack shows a channel's insights: its last
 * two weeks a bar a day, the messages people reacted to most, and who
 * writes there most. Opened from the room's header; a message chosen is
 * gone to, as a pin is.
 */
export function RoomInsights({
  workspaceId,
  channelId,
}: {
  workspaceId: string;
  channelId: string | null;
}) {
  const [open, setOpen] = useState(false);
  // The message chosen, gone to once the panel has closed and handed focus back.
  const [goTo, setGoTo] = useState<string | null>(null);
  const { t } = useT();
  useEffect(() => {
    if (open || !goTo) return;
    const target = document.getElementById(`message-${goTo}`);
    if (target) reveal(target);
    setGoTo(null);
  }, [open, goTo]);
  if (!channelId) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('nav.insights')}
      </button>
      {open ? (
        <InsightsDialog
          workspaceId={workspaceId}
          channelId={channelId}
          onChoose={setGoTo}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function InsightsDialog({
  workspaceId,
  channelId,
  onChoose,
  onClose,
}: {
  workspaceId: string;
  channelId: string;
  onChoose: (messageId: string) => void;
  onClose: () => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const { t } = useT();
  const insights = useQuery({
    queryKey: ['room-insights', workspaceId, channelId],
    queryFn: () => call(contracts['channels.insights'], { params: { workspaceId, channelId } }),
  });
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      data-room-insights
      className="palette m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(30rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {t('chat.insights.title')}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('chat.close')}
        </button>
      </div>
      {insights.data ? (
        <InsightsBody
          insights={insights.data}
          onChoose={(id) => {
            onChoose(id);
            leave();
          }}
        />
      ) : (
        <p className="px-5 py-6 text-sm text-faint">
          {insights.isError ? t('chat.insights.failed') : t('chat.loading')}
        </p>
      )}
    </dialog>
  );
}

const SECTION = 'text-sm font-medium text-muted';

function InsightsBody({
  insights,
  onChoose,
}: {
  insights: Insights;
  onChoose: (messageId: string) => void;
}) {
  const { t, plural } = useT();
  const total = insights.days.reduce((sum, d) => sum + d.count, 0);
  const most = Math.max(1, ...insights.days.map((d) => d.count));
  return (
    <div className="space-y-5 px-5 py-4">
      <section>
        <h3 className={SECTION}>{t('chat.insights.weeks')}</h3>
        <p className="mt-1 text-sm text-muted">
          {total === 0 ? t('chat.noMessagesYet') : plural('chat.messageCount', total)}
        </p>
        <div aria-hidden="true" className="mt-2 flex h-16 items-end gap-1">
          {insights.days.map((d) => (
            <span
              key={d.day}
              title={t('chat.insights.onDay', { count: d.count, day: dayName(d.day) })}
              className="flex-1 rounded-t-sm bg-accent/70"
              style={{
                height: `${Math.max(d.count === 0 ? 4 : 12, (d.count / most) * 100)}%`,
                opacity: d.count === 0 ? 0.2 : 1,
              }}
            />
          ))}
        </div>
      </section>
      <section>
        <h3 className={SECTION}>{t('chat.insights.mostReacted')}</h3>
        {insights.top.length === 0 ? (
          <p className="mt-1 text-sm text-faint">{t('chat.insights.noReactions')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
            {insights.top.map((top) => (
              <li key={top.messageId}>
                <button
                  type="button"
                  onClick={() => onChoose(top.messageId)}
                  className="block w-full px-3 py-2 text-left transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                >
                  <span className="block text-xs text-faint">
                    <span className="font-medium text-content">{top.authorName}</span> ·{' '}
                    {plural('chat.reactionCount', top.reactions)}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-muted">
                    {top.excerpt || t('chat.aPicture')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3 className={SECTION}>{t('chat.insights.whoWrites')}</h3>
        {insights.people.length === 0 ? (
          <p className="mt-1 text-sm text-faint">{t('chat.insights.nobody')}</p>
        ) : (
          <ol className="mt-2 space-y-1 text-sm">
            {insights.people.map((p) => (
              <li key={p.userId} className="flex items-baseline justify-between gap-3">
                <span className="text-content">{p.name}</span>
                <span className="text-xs tabular-nums text-faint">
                  {plural('chat.messageCount', p.messages)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
