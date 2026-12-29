'use client';

import { contracts, DECISION_STATEMENT_MAX, DECISION_TITLE_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { describeEvent } from '../../lib/audit-events.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { formatExact } from '../../lib/time.ts';
import { usePeople } from '../../lib/use-people.ts';
import { SeatOwnerField } from '../seats/seat-owner-field.tsx';
import { DissentSection } from './decision-dissent.tsx';
import {
  CONFIDENCE_WORDS,
  decisionHref,
  dissentPlacement,
  HIDDEN_WORDS,
  SOURCE_WORDS,
  sourceHref,
  verifyWords,
} from './decision-model.ts';
import { PRIMARY_LINK, QUIET_LINK, RevisitDayEdit, StateBadge } from './decision-parts.tsx';
import { type DecisionDetail, decisionsKey, useDecision } from './use-decisions.ts';

const BACK =
  'inline-flex items-center gap-1 rounded text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * One decision: what was chosen and why, what was weighed and set aside,
 * where it came from (only what the reader may read), who owns it, its
 * history, and whether its words still match what was decided. Its owner
 * or an admin decides it; once decided a member may supersede or reverse
 * it with a new one, and anyone may follow it.
 */
export function DecisionView({
  workspaceId,
  decisionId,
}: {
  workspaceId: string;
  decisionId: string;
}) {
  const { t } = useT();
  const detail = useDecision(workspaceId, decisionId);
  usePageTitle(detail.data?.decision.title, t('nav.decisions'));
  const listHref = `/workspaces/${workspaceId}/decisions`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href={listHref} className={BACK}>
        <span aria-hidden="true">←</span> {t('decision.all')}
      </Link>
      {detail.error instanceof ApiError && detail.error.status === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('decision.gone')}</p>
      ) : detail.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('decision.loadFailed')}
        </p>
      ) : !detail.data ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-2/3 rounded-md bg-raised" />
          <div className="mt-8 h-32 rounded-xl border border-line/50 bg-raised/60" />
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} detail={detail.data} />
      )}
    </div>
  );
}

function Loaded({ workspaceId, detail }: { workspaceId: string; detail: DecisionDetail }) {
  const { t } = useT();
  const { decision, options, may } = detail;
  const [editing, setEditing] = useState(false);
  const dissentAt = dissentPlacement(detail.dissent.length, may.dissent);
  return (
    <article className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm tabular-nums text-faint">{decision.key}</span>
        <StateBadge state={decision.status} />
      </div>
      {editing ? (
        <EditWords workspaceId={workspaceId} detail={detail} onDone={() => setEditing(false)} />
      ) : (
        <>
          <h1 className="mt-2 text-balance break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
            {decision.title}
          </h1>
          {dissentAt === 'first' ? (
            <DissentSection workspaceId={workspaceId} detail={detail} first />
          ) : null}
          <p
            className={`${dissentAt === 'first' ? 'mt-6' : 'mt-3'} max-w-[65ch] whitespace-pre-wrap text-pretty text-base leading-relaxed text-content`}
          >
            {decision.statement}
          </p>
        </>
      )}
      <Verification detail={detail} />
      <Actions workspaceId={workspaceId} detail={detail} onEdit={() => setEditing(true)} />
      {dissentAt === 'actions' ? (
        <DissentSection workspaceId={workspaceId} detail={detail} first={false} />
      ) : null}
      <Replacements workspaceId={workspaceId} detail={detail} />
      {decision.rationale && !editing ? (
        <section aria-labelledby="decision-why" className="mt-7">
          <h2 id="decision-why" className="mb-1.5 text-sm font-semibold text-content">
            {t('decision.whyHeading')}
          </h2>
          <p className="max-w-[65ch] whitespace-pre-wrap text-pretty text-sm leading-relaxed text-muted">
            {decision.rationale}
          </p>
        </section>
      ) : null}
      {options.length > 0 ? (
        <section aria-labelledby="decision-options" className="mt-7">
          <h2 id="decision-options" className="mb-2 text-sm font-semibold text-content">
            {t('decision.optionsHeading')}
          </h2>
          <ul className="space-y-2">
            {options.map((option) => (
              <li
                key={option.id}
                className={`rounded-lg border px-3 py-2.5 ${option.chosen ? 'border-accent/40 bg-accent/5' : 'border-line/70 bg-raised'}`}
              >
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-content">
                  {option.label}
                  <span
                    className={`text-xs font-normal ${option.chosen ? 'text-content' : 'text-faint'}`}
                  >
                    {option.chosen ? t('decision.chosen') : t('decision.setAside')}
                  </span>
                </p>
                {option.reason ? (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{option.reason}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Facts
        workspaceId={workspaceId}
        detail={detail}
        mayOwner={may.changeOwner}
        mayRevisit={may.changeRevisit}
      />
      <Sources workspaceId={workspaceId} detail={detail} />
      <History detail={detail} />
    </article>
  );
}

/** Whether the words still say what was decided, and if not, which event they differ from. */
function Verification({ detail }: { detail: DecisionDetail }) {
  const { t } = useT();
  const words = verifyWords(detail.verification.state);
  if (!words) return null;
  const event = detail.verification.event;
  const vars = {
    seq: event?.seq ?? '',
    when: event ? formatExact(event.at) : '',
  };
  return (
    <p
      role={words.warn ? 'alert' : undefined}
      className={`mt-4 rounded-lg px-3 py-2 text-sm ${words.warn ? 'bg-amber-500/10 text-amber-200 ring-1 ring-inset ring-amber-400/30' : 'text-faint'}`}
    >
      {t(words.key, vars)}
    </p>
  );
}

function Actions({
  workspaceId,
  detail,
  onEdit,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  onEdit: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { decision, may, following } = detail;
  const params = { workspaceId, decisionId: decision.id };
  const refresh = () => queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
  const decide = useMutation({
    mutationFn: () => call(contracts['decisions.decide'], { params }),
    onSuccess: refresh,
  });
  const follow = useMutation({
    mutationFn: (next: boolean) =>
      call(contracts['decisions.follow'], { params, body: { following: next } }),
    onSuccess: refresh,
  });
  const failed = decide.error ?? follow.error;
  const newBase = `/workspaces/${workspaceId}/decisions/new`;
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        {may.decide ? (
          <Button variant="primary" onClick={() => decide.mutate()} disabled={decide.isPending}>
            {decide.isPending ? t('decision.deciding') : t('decision.decide')}
          </Button>
        ) : null}
        {may.edit && decision.status === 'proposed' ? (
          <Button onClick={onEdit}>{t('decision.edit')}</Button>
        ) : null}
        {may.supersede ? (
          <>
            <Link href={`${newBase}?supersede=${decision.id}`} className={PRIMARY_LINK}>
              {t('decision.supersede')}
            </Link>
            <Link href={`${newBase}?reverse=${decision.id}`} className={QUIET_LINK}>
              {t('decision.reverse')}
            </Link>
          </>
        ) : null}
        {may.follow ? (
          <Button
            variant="ghost"
            aria-pressed={following}
            onClick={() => follow.mutate(!following)}
            disabled={follow.isPending}
          >
            {following ? t('decision.following') : t('decision.follow')}
          </Button>
        ) : null}
      </div>
      {decision.status === 'proposed' && !may.decide ? (
        <p className="mt-2 text-xs text-faint">{t('decision.whoDecides')}</p>
      ) : null}
      {failed ? (
        <InlineError>
          {failed instanceof ApiError ? failed.message : t('decision.saveFailed')}
        </InlineError>
      ) : null}
    </div>
  );
}

function Replacements({ workspaceId, detail }: { workspaceId: string; detail: DecisionDetail }) {
  const { t } = useT();
  const { replaces, replacedBy, status } = detail.decision;
  if (!replaces && !replacedBy) return null;
  return (
    <ul className="mt-4 space-y-1 text-sm text-muted">
      {replaces ? (
        <li>
          {t(replaces.how === 'reverse' ? 'decision.reverses' : 'decision.supersedes')}{' '}
          <Link
            href={decisionHref(workspaceId, replaces.id)}
            className="text-content underline-offset-2 hover:underline"
          >
            {replaces.key} {replaces.title}
          </Link>
        </li>
      ) : null}
      {replacedBy ? (
        <li>
          {t(status === 'reversed' ? 'decision.reversedBy' : 'decision.supersededBy')}{' '}
          <Link
            href={decisionHref(workspaceId, replacedBy.id)}
            className="text-content underline-offset-2 hover:underline"
          >
            {replacedBy.key} {replacedBy.title}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

/** Who owns it, how sure it was, and when it is looked at again: the owner and day change any time. */
function Facts({
  workspaceId,
  detail,
  mayOwner,
  mayRevisit,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  /** Its owner or an admin hands it on; whoever proposed it names a first owner. */
  mayOwner: boolean;
  mayRevisit: boolean;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { list: members } = usePeople(workspaceId);
  const { decision } = detail;
  const patch = useMutation({
    mutationFn: (body: { ownerId?: string | null; revisitOn?: string | null }) =>
      call(contracts['decisions.update'], {
        params: { workspaceId, decisionId: decision.id },
        body,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) }),
  });
  const SELECT =
    'w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm text-content hover:border-line focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
  return (
    <dl className="mt-7 grid gap-x-6 gap-y-3 border-t border-line/60 pt-5 sm:grid-cols-2">
      <div>
        <dt className="text-xs text-faint">{t('decision.ownerLabel')}</dt>
        <dd className="mt-0.5">
          {mayOwner ? (
            <select
              aria-label={t('decision.ownerLabel')}
              value={decision.ownerId ?? ''}
              onChange={(event) => patch.mutate({ ownerId: event.target.value || null })}
              className={SELECT}
            >
              <option value="">{t('decision.noOwner')}</option>
              {decision.ownerId && !members.some((m) => m.userId === decision.ownerId) ? (
                <option value={decision.ownerId}>
                  {decision.ownerName ?? t('decision.formerMember')}
                </option>
              ) : null}
              {members
                .filter((member) => member.kind === 'human')
                .map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
            </select>
          ) : (
            <span className="text-sm text-content">
              {decision.ownerName ?? t('decision.noOwner')}
            </span>
          )}
        </dd>
      </div>
      <DecisionSeat workspaceId={workspaceId} detail={detail} mayOwner={mayOwner} />
      <div>
        <dt className="text-xs text-faint">{t('decision.revisitLabel')}</dt>
        <dd className="mt-0.5">
          <RevisitDayEdit
            // A day saved elsewhere starts the field afresh.
            key={decision.revisitOn ?? ''}
            saved={decision.revisitOn}
            mayEdit={mayRevisit}
            onSave={(revisitOn) => patch.mutate({ revisitOn })}
            className={SELECT}
          />
        </dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('decision.confidenceLabel')}</dt>
        <dd className="mt-0.5 text-sm text-content">{t(CONFIDENCE_WORDS[decision.confidence])}</dd>
      </div>
      <div>
        <dt className="text-xs text-faint">{t('decision.proposedByLabel')}</dt>
        <dd className="mt-0.5 text-sm text-content">
          {decision.proposedByName ?? t('decision.formerMember')}
        </dd>
      </div>
      {decision.decidedAt ? (
        <div className="sm:col-span-2">
          <dt className="text-xs text-faint">{t('decision.decidedLabel')}</dt>
          <dd className="mt-0.5 text-sm text-content">
            {t('decision.decidedBy', {
              name: decision.decidedByName ?? t('decision.formerMember'),
              when: formatExact(decision.decidedAt),
            })}
          </dd>
        </div>
      ) : null}
      {patch.error ? (
        <div className="sm:col-span-2">
          <InlineError>
            {patch.error instanceof ApiError ? patch.error.message : t('decision.saveFailed')}
          </InlineError>
        </div>
      ) : null}
    </dl>
  );
}

/** Where it came from: a link for each the reader may read, a plain line for the rest. */
function Sources({ workspaceId, detail }: { workspaceId: string; detail: DecisionDetail }) {
  const { t } = useT();
  if (detail.sources.length === 0) return null;
  return (
    <section aria-labelledby="decision-sources" className="mt-7">
      <h2 id="decision-sources" className="mb-2 text-sm font-semibold text-content">
        {t('decision.sourcesHeading')}
      </h2>
      <ul className="space-y-1.5">
        {detail.sources.map((source, index) => {
          const href = sourceHref(workspaceId, source);
          return (
            // A hidden source has no id to key on; its place in the list is stable.
            // biome-ignore lint/suspicious/noArrayIndexKey: hidden and gone sources carry no id.
            <li key={`${source.kind}-${source.refId ?? index}`} className="text-sm">
              {source.state === 'hidden' ? (
                <span className="text-faint">{t(HIDDEN_WORDS[source.kind])}</span>
              ) : source.state === 'gone' ? (
                <span className="text-faint">
                  {t('decision.sourceGone', { what: t(SOURCE_WORDS[source.kind]) })}
                </span>
              ) : (
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs text-faint">{t(SOURCE_WORDS[source.kind])}</span>
                  {href ? (
                    <Link
                      href={href}
                      className="truncate text-content underline-offset-2 hover:underline"
                    >
                      {source.title ?? t(SOURCE_WORDS[source.kind])}
                    </Link>
                  ) : (
                    <span className="truncate text-content">{source.title}</span>
                  )}
                  {source.excerpt ? (
                    <span className="line-clamp-2 text-muted">{source.excerpt}</span>
                  ) : null}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function History({ detail }: { detail: DecisionDetail }) {
  const { t, locale } = useT();
  if (detail.history.length === 0) return null;
  return (
    <section aria-labelledby="decision-history" className="mt-7">
      <h2 id="decision-history" className="mb-2 text-sm font-semibold text-content">
        {t('decision.historyHeading')}
      </h2>
      <ol className="space-y-1 border-l border-line/70 pl-4">
        {detail.history.map((entry) => (
          <li key={entry.seq} className="text-sm text-muted">
            <span className="text-content">{entry.actorName ?? t('decision.formerMember')}</span>{' '}
            {describeEvent(entry.eventType, {}, locale)}{' '}
            <span className="text-faint">
              · <time dateTime={new Date(entry.at).toISOString()}>{formatExact(entry.at)}</time>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A proposed decision's title and words, changed in place before it is decided. */
function EditWords({
  workspaceId,
  detail,
  onDone,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  onDone: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { decision } = detail;
  const [title, setTitle] = useState(decision.title);
  const [statement, setStatement] = useState(decision.statement);
  const [rationale, setRationale] = useState(decision.rationale ?? '');
  const save = useMutation({
    mutationFn: () =>
      call(contracts['decisions.update'], {
        params: { workspaceId, decisionId: decision.id },
        body: {
          title: title.trim(),
          statement: statement.trim(),
          rationale: rationale.trim() || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
      onDone();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() && statement.trim()) save.mutate();
  }
  return (
    <form onSubmit={submit} className="mt-2 space-y-3" aria-label={t('decision.edit')}>
      <input
        aria-label={t('decision.titleLabel')}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={DECISION_TITLE_MAX}
        className={`${FIELD} text-lg font-semibold`}
      />
      <textarea
        aria-label={t('decision.statementLabel')}
        value={statement}
        onChange={(event) => setStatement(event.target.value)}
        maxLength={DECISION_STATEMENT_MAX}
        rows={3}
        className={`${FIELD} resize-y`}
      />
      <textarea
        aria-label={t('decision.whyLabel')}
        value={rationale}
        onChange={(event) => setRationale(event.target.value)}
        rows={4}
        className={`${FIELD} resize-y`}
      />
      {save.error ? (
        <InlineError>
          {save.error instanceof ApiError ? save.error.message : t('decision.saveFailed')}
        </InlineError>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={save.isPending}>
          {t('decision.save')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('decision.cancel')}
        </Button>
      </div>
    </form>
  );
}

/**
 * The seat that owns it (O1), shown as the seat and who holds it today,
 * beside its owner; changed by whoever keeps the decision. Nothing where
 * the workspace has no seats and it has none.
 */
function DecisionSeat({
  workspaceId,
  detail,
  mayOwner,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  mayOwner: boolean;
}) {
  const { t } = useT();
  const { decision } = detail;
  return (
    <SeatOwnerField
      workspaceId={workspaceId}
      kind="decision"
      itemId={decision.id}
      owner={decision.ownerSeat}
      canEdit={mayOwner}
      className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm text-content hover:border-line focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      wrap={(field) => (
        <div>
          <dt className="text-xs text-faint">{t('seatOwner.label')}</dt>
          <dd className="mt-0.5">{field}</dd>
        </div>
      )}
    />
  );
}
