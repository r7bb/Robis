'use client';

import type { DecisionSourceKind, DecisionState } from '@robis/shared';
import Link from 'next/link';
import { type ComponentPropsWithRef, useState } from 'react';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { decisionHref, newDecisionHref, STATE_TONES, STATE_WORDS } from './decision-model.ts';
import { useLinkedDecisions } from './use-decisions.ts';

/** A link that does what a primary button does, styled as one. */
export const PRIMARY_LINK =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast shadow-card transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** A quiet link for a header or a card's row of actions. */
export const QUIET_LINK =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** A day (`YYYY-MM-DD`) in the words the decision's history uses. */
export function revisitWords(day: string): string {
  return formatDay(`${day}T12:00:00`);
}

/**
 * The revisit day as a date field written in the app's own words, as the
 * history beside it is, not the browser's "01/20/2027"; the browser's
 * calendar still opens from it. A day half typed is never sent.
 */
export function RevisitDayField({
  value,
  onDay,
  className,
  inset,
  ...field
}: Omit<ComponentPropsWithRef<'input'>, 'type' | 'value' | 'onChange'> & {
  value: string;
  onDay: (day: string) => void;
  inset?: string;
}) {
  const { t } = useT();
  return (
    <WordedDate
      {...field}
      value={value}
      words={t('decision.noRevisit')}
      shown={value ? revisitWords(value) : undefined}
      inset={inset}
      className={className}
      onChange={(event) => {
        if (!event.target.value && event.target.validity.badInput) return;
        onDay(event.target.value);
      }}
    />
  );
}

/**
 * The revisit day on a decision's page: for whoever may change it, a field
 * saved when it is left with a new day; for anyone else, the day in words.
 */
export function RevisitDayEdit({
  saved,
  mayEdit,
  onSave,
  className,
}: {
  saved: string | null;
  mayEdit: boolean;
  onSave: (day: string | null) => void;
  className: string;
}) {
  const { t } = useT();
  const [day, setDay] = useState(saved ?? '');
  if (!mayEdit) {
    return (
      <span className="text-sm text-content">
        {saved ? revisitWords(saved) : t('decision.noRevisit')}
      </span>
    );
  }
  return (
    <RevisitDayField
      aria-label={t('decision.revisitLabel')}
      value={day}
      onDay={setDay}
      inset="px-1"
      onBlur={() => {
        const next = day || null;
        if (next !== saved) onSave(next);
      }}
      className={className}
    />
  );
}

/** A decision's state as a small badge. */
export function StateBadge({ state }: { state: DecisionState }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ring-inset ${STATE_TONES[state]}`}
    >
      {t(STATE_WORDS[state])}
    </span>
  );
}

/**
 * The decisions an issue, document, meeting or thread is a source of, as
 * a short section of its page, with a way to record a new one from it.
 * Says nothing at all when there are none and the reader cannot record one.
 */
export function LinkedDecisions({
  workspaceId,
  kind,
  refId,
  mayRecord,
  heading,
  compact = false,
}: {
  workspaceId: string;
  kind: DecisionSourceKind;
  refId: string;
  mayRecord: boolean;
  /** The section's name where Decisions says less than it could, as a meeting's Decided here. */
  heading?: string;
  /** On a card: a small h3 under the card's title, the list and the link. */
  compact?: boolean;
}) {
  const { t } = useT();
  const linked = useLinkedDecisions(workspaceId, kind, refId);
  const decisions = linked.data?.decisions ?? [];
  if (decisions.length === 0 && !mayRecord) return null;
  const headingId = `decisions-${kind}-${refId}`;
  const Heading = compact ? 'h3' : 'h2';
  return (
    <section aria-labelledby={headingId} className={compact ? 'mt-3' : 'mt-6'}>
      <div className="mb-2 flex items-center justify-between gap-2">
        {/* On a card the card's title is the h2, so its part is an h3. */}
        <Heading
          id={headingId}
          className={
            compact ? 'text-xs font-medium text-muted' : 'text-sm font-semibold text-content'
          }
        >
          {heading ?? t('decision.linkedHeading')}
        </Heading>
        {mayRecord ? (
          <Link href={newDecisionHref(workspaceId, { kind, refId })} className={QUIET_LINK}>
            {t('decision.recordFromHere')}
          </Link>
        ) : null}
      </div>
      {decisions.length > 0 ? (
        <ul className="space-y-1.5">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <Link
                href={decisionHref(workspaceId, decision.id)}
                className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {decision.key}
                </span>
                <span className="min-w-0 truncate">{decision.title}</span>
                <span className="ml-auto shrink-0">
                  <StateBadge state={decision.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : compact ? null : (
        <p className="text-sm text-faint">{t('decision.noneLinked')}</p>
      )}
    </section>
  );
}

/**
 * "Record as decision" on a room message or a Space thread: opens a new
 * decision with this as its first source. A link, so the chat's message
 * menu offers it beside the message's other actions.
 */
export function RecordDecisionLink({
  workspaceId,
  kind,
  refId,
  className = QUIET_LINK,
}: {
  workspaceId: string;
  kind: DecisionSourceKind;
  refId: string;
  className?: string;
}) {
  const { t } = useT();
  return (
    <Link
      href={newDecisionHref(workspaceId, { kind, refId })}
      data-menu-label={t('decision.recordAs')}
      className={className}
    >
      {t('decision.recordAs')}
    </Link>
  );
}
