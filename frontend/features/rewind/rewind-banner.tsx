'use client';

import { SealCheckIcon, WarningIcon } from '@phosphor-icons/react';
import type { contracts, ResponseOf } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { brokenLine, knownLine, momentLine } from './rewind-words.ts';

type Rewound = ResponseOf<(typeof contracts)['projects.rewind']>;

const PILL = 'inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-xs font-medium';

/**
 * What a rewound board says above it (R5): the moment in words, whether the
 * record it was rebuilt from verified (and if not, which event and why),
 * that it is read only, and what the record knows of the board then.
 * Compare with now and Back to now sit at its end. The moment is said
 * aloud as it changes.
 */
export function RewindBanner({
  rewound,
  compare,
  onCompare,
  compareSaid,
  onBack,
}: {
  rewound: Rewound;
  compare: boolean;
  onCompare: () => void;
  /** With Compare with now on, how many cards were added, moved and gone since. */
  compareSaid: string | null;
  onBack: () => void;
}) {
  const { t, plural } = useT();
  const known = knownLine(rewound.knownFrom, t);
  const { verify } = rewound;
  // Before the board's first change there is nothing to rebuild, or to check.
  const empty = verify.boardEvents === 0;
  return (
    <div
      data-rewind-banner=""
      className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-2 rounded-xl border border-line bg-raised px-3 py-2.5 shadow-card"
    >
      <div className="min-w-0 flex-1 basis-72">
        <div className="flex flex-wrap items-center gap-2">
          <p aria-live="polite" className="text-sm font-medium text-content">
            {t('rewind.asOf', { when: momentLine(rewound.at) })}
          </p>
          {empty ? null : <VerifyBadge verify={verify} />}
        </div>
        {verify.broken ? (
          <p className="mt-1 text-xs text-amber-200">{brokenLine(verify.broken, t)}</p>
        ) : null}
        {!empty && !verify.complete ? (
          <p
            data-rewind-partial=""
            title={t('rewind.partialTitle')}
            className="mt-1 text-xs text-muted"
          >
            {t('rewind.partial')}
            <span className="sr-only">. {t('rewind.partialTitle')}</span>
          </p>
        ) : null}
        <p className="mt-1 text-xs text-muted">
          {empty
            ? t('rewind.nothingYet')
            : `${t('rewind.readOnly')} ${plural('rewind.rebuiltFrom', verify.boardEvents, { count: verify.boardEvents })}`}
        </p>
        {known ? <p className="mt-0.5 text-xs text-muted">{known}</p> : null}
        <p aria-live="polite" className="text-xs text-muted">
          {compareSaid ?? ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={compare}
          onClick={onCompare}
          className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-3 text-sm text-content transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-pressed:border-content aria-pressed:bg-content aria-pressed:text-surface sm:min-h-8 sm:text-xs"
        >
          {t('rewind.compare')}
        </button>
        <button
          type="button"
          data-rewind-back=""
          onClick={onBack}
          className="inline-flex min-h-11 items-center rounded-full bg-accent px-3 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:min-h-8 sm:text-xs"
        >
          {t('rewind.backToNow')}
        </button>
      </div>
    </div>
  );
}

/**
 * Verified, or Could not verify: whether the signed record checked over the
 * events this view was rebuilt from (or, on a long stretch, its most
 * recent part, which the banner says). Its hint says just that, and is read
 * aloud with it, since a hint alone is not seen on a touch screen.
 */
function VerifyBadge({ verify }: { verify: Rewound['verify'] }) {
  const { t } = useT();
  const meaning = verify.ok ? t('rewind.verifiedTitle') : t('rewind.unverifiedTitle');
  return (
    <span
      data-rewind-verify={verify.ok ? 'ok' : 'broken'}
      title={meaning}
      className={`${PILL} ${verify.ok ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/15 text-amber-200'}`}
    >
      {verify.ok ? (
        <SealCheckIcon aria-hidden="true" size={13} weight="bold" />
      ) : (
        <WarningIcon aria-hidden="true" size={13} weight="bold" />
      )}
      {verify.ok ? t('rewind.verified') : t('rewind.unverified')}
      <span className="sr-only">. {meaning}</span>
    </span>
  );
}
