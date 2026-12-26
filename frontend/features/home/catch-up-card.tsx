'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useInbox } from '../../lib/use-inbox.ts';
import { type CatchUpGroup, type CatchUpLine, catchUpGroups, sinceSaying } from './catch-up.ts';
import { CardLoading, HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';

/** Lines each group shows before Show more: enough to read the gist, short enough to see every group. */
const GROUP_SHOWN = 4;

import { useCatchUp } from './use-catch-up.ts';

/**
 * Catch me up: in one card, what others did since you last looked, across
 * every workspace you are in. Issues filed, moved or finished; new comments
 * on issues you watch or are assigned; where you were mentioned; and the
 * rooms with messages waiting. Each line opens what it is about.
 */
export function CatchUpCard({
  userId,
  workspaceNames,
}: {
  userId: string | undefined;
  workspaceNames: ReadonlyMap<string, string>;
}) {
  const { since, query, caughtUp } = useCatchUp(userId);
  const inbox = useInbox();
  const { t, locale } = useT();
  const groups = query.data
    ? catchUpGroups(query.data, inbox.data?.notifications ?? [], workspaceNames, locale)
    : [];

  return (
    <HomeCard
      id="home-catch-up"
      tint={WIDGET_TINTS['catch-up']}
      title={t('catchUp.title')}
      aside={
        groups.length > 0 ? (
          <button
            type="button"
            onClick={caughtUp}
            // Its words end on the card's edge, as the counts below do; a
            // finger's height on a phone without making the title row taller.
            className="-my-2.5 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-medium underline-offset-2 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current sm:my-0 sm:min-h-0 sm:py-1"
          >
            {t('catchUp.markSeen')}
          </button>
        ) : null
      }
    >
      {since === null || query.isPending ? (
        <CardLoading />
      ) : query.isError ? (
        <p role="alert" className="text-sm text-faint">
          {t('catchUp.loadFailed')}{' '}
          <button
            type="button"
            onClick={() => query.refetch()}
            className="underline underline-offset-2 hover:text-content"
          >
            {t('inbox.tryAgain')}
          </button>
        </p>
      ) : groups.length === 0 ? (
        <p className="text-sm leading-relaxed text-faint">{t('catchUp.upToDate')}</p>
      ) : (
        <>
          <p className="text-xs text-faint">{sinceSaying(query.data.since, new Date(), locale)}</p>
          <div className="mt-2 space-y-4">
            {groups.map((group) => (
              <CatchUpSection key={group.id} group={group} />
            ))}
          </div>
        </>
      )}
    </HomeCard>
  );
}

/** One group: its name, how many, and its first lines, the rest on asking. */
function CatchUpSection({ group }: { group: CatchUpGroup }) {
  const headingId = `home-catch-up-${group.id}`;
  const [all, setAll] = useState(false);
  const lines = all ? group.lines : group.lines.slice(0, GROUP_SHOWN);
  return (
    <section aria-labelledby={headingId}>
      <h3
        id={headingId}
        className="flex items-baseline justify-between text-xs font-medium text-muted"
      >
        {group.title}
        <span className="tabular-nums text-faint">{group.lines.length}</span>
      </h3>
      {/* Rows reach out by their own padding, so their words share the card's edge. */}
      <ul className="-mx-3 mt-1 space-y-0.5">
        {lines.map((line) => (
          <li key={line.id}>
            <CatchUpRow line={line} />
          </li>
        ))}
      </ul>
      {group.lines.length > GROUP_SHOWN ? (
        <MoreToggle
          open={all}
          more={group.lines.length - GROUP_SHOWN}
          onToggle={() => setAll((was) => !was)}
        />
      ) : null}
    </section>
  );
}

/** One change, read in a line and opened with one click. */
function CatchUpRow({ line }: { line: CatchUpLine }) {
  return (
    <Link
      href={line.href}
      className="block rounded-lg px-3 py-2 text-sm transition-colors hover:bg-content/5 focus-visible:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <span className="flex min-w-0 items-baseline gap-2">
        {line.subject ? (
          <span className="shrink-0 font-mono text-xs text-faint">{line.subject}</span>
        ) : null}
        <span className="min-w-0 truncate text-content">{line.label}</span>
      </span>
      <span className="mt-0.5 flex min-w-0 items-baseline gap-2 text-xs text-muted">
        <span className="min-w-0 truncate">{line.detail}</span>
        {line.place ? <span className="ml-auto shrink-0 text-faint">{line.place}</span> : null}
      </span>
    </Link>
  );
}
