'use client';

import { SignpostIcon } from '@phosphor-icons/react';
import { can, contracts, DECISION_STATES, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import {
  type DecisionFilters,
  decisionHref,
  isFiltered,
  listQuery,
  NO_FILTERS,
  newDecisionHref,
  revisitIsDue,
} from './decision-model.ts';
import { PRIMARY_LINK, StateBadge } from './decision-parts.tsx';
import { type DecisionSummary, useDecisions } from './use-decisions.ts';

const FIELD =
  'rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * A workspace's decisions: newest first, filtered by board, state, owner
 * and a revisit day that has come, and searched by their words. Each row
 * opens its decision; a member starts a new one.
 */
export function DecisionsView({ workspaceId, role }: { workspaceId: string; role?: Role }) {
  const { t } = useT();
  const [filters, setFilters] = useState<DecisionFilters>(NO_FILTERS);
  const searched = useDeferredValue(filters.q);
  const today = localToday();
  const list = useDecisions(workspaceId, listQuery({ ...filters, q: searched }, today));
  const decisions = list.data?.decisions ?? [];
  const mayPropose = Boolean(role) && can(role!, 'decision:propose');
  const set = (change: Partial<DecisionFilters>) => setFilters((now) => ({ ...now, ...change }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={filters.q}
          onChange={(event) => set({ q: event.target.value })}
          placeholder={t('decision.searchPlaceholder')}
          aria-label={t('decision.search')}
          maxLength={200}
          className={`${FIELD} min-w-0 flex-1 sm:max-w-xs`}
        />
        {mayPropose ? (
          <Link href={newDecisionHref(workspaceId)} className={PRIMARY_LINK}>
            {t('decision.new')}
          </Link>
        ) : null}
      </div>
      <Filters workspaceId={workspaceId} filters={filters} onChange={set} />
      {list.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('decision.listFailed')}
        </p>
      ) : null}
      {list.isPending ? <LoadingRows /> : null}
      {list.isSuccess && decisions.length === 0 ? (
        <NoDecisions
          filtered={isFiltered(filters)}
          onClear={() => setFilters(NO_FILTERS)}
          mayPropose={mayPropose}
          workspaceId={workspaceId}
        />
      ) : null}
      {decisions.length > 0 ? (
        <ul className="space-y-2.5" aria-busy={list.isFetching}>
          {decisions.map((decision) => (
            <li key={decision.id}>
              <DecisionRow workspaceId={workspaceId} decision={decision} today={today} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Filters({
  workspaceId,
  filters,
  onChange,
}: {
  workspaceId: string;
  filters: DecisionFilters;
  onChange: (change: Partial<DecisionFilters>) => void;
}) {
  const { t } = useT();
  const { list: members } = usePeople(workspaceId);
  const boards = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">{t('decision.filters')}</legend>
      <select
        aria-label={t('decision.filterState')}
        value={filters.status}
        onChange={(event) => onChange({ status: event.target.value as DecisionFilters['status'] })}
        className={FIELD}
      >
        <option value="">{t('decision.anyState')}</option>
        {DECISION_STATES.map((state) => (
          <option key={state} value={state}>
            {t(`decision.state.${state}`)}
          </option>
        ))}
      </select>
      <select
        aria-label={t('decision.filterBoard')}
        value={filters.projectId}
        onChange={(event) => onChange({ projectId: event.target.value })}
        className={FIELD}
      >
        <option value="">{t('decision.anyBoard')}</option>
        {(boards.data?.projects ?? []).map((board) => (
          <option key={board.id} value={board.id}>
            {board.name}
          </option>
        ))}
      </select>
      <select
        aria-label={t('decision.filterOwner')}
        value={filters.ownerId}
        onChange={(event) => onChange({ ownerId: event.target.value })}
        className={FIELD}
      >
        <option value="">{t('decision.anyOwner')}</option>
        {members
          .filter((member) => member.kind === 'human')
          .map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
      </select>
      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-1 text-sm text-muted">
        <input
          type="checkbox"
          checked={filters.revisitDue}
          onChange={(event) => onChange({ revisitDue: event.target.checked })}
          className="size-4 accent-[rgb(var(--accent))]"
        />
        {t('decision.revisitDueOnly')}
      </label>
    </fieldset>
  );
}

function DecisionRow({
  workspaceId,
  decision,
  today,
}: {
  workspaceId: string;
  decision: DecisionSummary;
  today: string;
}) {
  const { t } = useT();
  const standing = decision.status === 'decided' || decision.status === 'proposed';
  const due = standing && revisitIsDue(decision.revisitOn, today);
  return (
    <Link
      href={decisionHref(workspaceId, decision.id)}
      className="group block rounded-xl border border-line/70 bg-raised px-4 py-3.5 shadow-card transition-colors hover:border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-mono text-xs tabular-nums text-faint">{decision.key}</span>
        <StateBadge state={decision.status} />
        {due ? (
          <span className="text-xs font-medium text-amber-300">{t('decision.revisitDue')}</span>
        ) : null}
      </div>
      <p className="mt-1.5 text-pretty font-medium text-content">{decision.title}</p>
      <p className="mt-1 line-clamp-2 text-pretty text-sm text-muted">{decision.statement}</p>
      <p className="mt-2 text-xs text-faint">
        {decision.ownerName
          ? t('decision.ownedBy', { name: decision.ownerName })
          : t('decision.noOwner')}
        {' · '}
        {t(`decision.confidence.${decision.confidence}`)}
      </p>
    </Link>
  );
}

function LoadingRows() {
  return (
    <ul aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <li key={n} className="h-[6.5rem] rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </ul>
  );
}

function NoDecisions({
  filtered,
  onClear,
  mayPropose,
  workspaceId,
}: {
  filtered: boolean;
  onClear: () => void;
  mayPropose: boolean;
  workspaceId: string;
}) {
  const { t } = useT();
  if (filtered) {
    return (
      <div className="rounded-xl border border-dashed border-line px-5 py-8 text-center">
        <p className="text-sm text-muted">{t('decision.noneMatch')}</p>
        <Button variant="ghost" size="sm" className="mt-3" onClick={onClear}>
          {t('decision.clearFilters')}
        </Button>
      </div>
    );
  }
  return (
    <div
      data-empty="decisions"
      className="flex flex-col items-center rounded-xl border border-dashed border-line px-5 py-10 text-center"
    >
      <SignpostIcon aria-hidden="true" className="size-8 text-faint" weight="duotone" />
      <p className="mt-3 font-medium text-content">{t('decision.emptyTitle')}</p>
      <p className="mt-1 max-w-sm text-pretty text-sm text-muted">{t('decision.emptyLead')}</p>
      {mayPropose ? (
        <Link href={newDecisionHref(workspaceId)} className={`mt-4 ${PRIMARY_LINK}`}>
          {t('decision.new')}
        </Link>
      ) : null}
    </div>
  );
}
