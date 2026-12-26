'use client';

import { useState } from 'react';
import { CatchUpDeck } from '../../../../../components/catch-up-deck.tsx';
import { CatchUpStart } from '../../../../../components/catch-up-start.tsx';
import { InboxList } from '../../../../../components/inbox-list.tsx';
import { catchUpCards } from '../../../../../lib/catch-up-deck.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';
import { useInboxView } from '../../../../../lib/use-inbox-view.ts';

function Heading() {
  const { t } = useT();
  return (
    <h1 className="text-balance text-xl font-semibold tracking-tight text-content">
      {t('nav.inbox')}
    </h1>
  );
}

/**
 * The inbox as a page: on a phone it is the screen the Inbox tab opens,
 * rather than a panel over the page. The same list as the bell's panel
 * (components/inbox-list.tsx), with room and finger-sized targets.
 * Notifications span every workspace you belong to; each entry links back
 * into the one it came from. With anything unread, it offers to go through
 * it one card at a time (components/catch-up-deck.tsx).
 */
export default function InboxPage() {
  const { t } = useT();
  usePageTitle(t('nav.inbox'));
  const view = useInboxView(true);
  const [catchingUp, setCatchingUp] = useState(false);
  const unreadCards = catchUpCards(
    (view.inbox.data?.notifications ?? []).filter((one) => !view.held.has(one.id)),
  ).length;

  return (
    <div className="mx-auto w-full max-w-3xl pb-[max(2.5rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-4 sm:px-6 sm:pt-8">
      {view.inbox.data ? (
        <InboxList
          view={view}
          layout="page"
          heading={<Heading />}
          above={
            unreadCards > 0 || catchingUp ? (
              <CatchUpStart count={unreadCards} onStart={() => setCatchingUp(true)} />
            ) : null
          }
        />
      ) : (
        <InboxWaiting failed={view.inbox.isError} onRetry={() => void view.inbox.refetch()} />
      )}
      {catchingUp ? <CatchUpDeck view={view} onClose={() => setCatchingUp(false)} /> : null}
    </div>
  );
}

/** Before the list has come: a quiet line while it loads, or a way to ask again. */
function InboxWaiting({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useT();
  return (
    <div className="px-4 sm:px-0">
      <div className="flex min-h-11 items-center pb-3">
        <Heading />
      </div>
      {failed ? (
        <div role="alert" className="rounded-lg border border-line bg-raised px-4 py-6 text-center">
          <p className="text-sm text-muted">{t('inbox.loadFailed')}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:min-h-0 md:py-1.5"
          >
            {t('inbox.tryAgain')}
          </button>
        </div>
      ) : (
        <p role="status" className="py-6 text-center text-sm text-faint">
          {t('inbox.loading')}
        </p>
      )}
    </div>
  );
}
