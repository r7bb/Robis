'use client';

import { DownloadSimpleIcon, PlusIcon, ShieldWarningIcon } from '@phosphor-icons/react';
import { can, type HeatCell, RISK_STANDING, RISK_STATUSES, type Role } from '@robis/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { usePeople } from '../../lib/use-people.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { risksCsv, risksCsvName } from './risk-csv.ts';
import { RiskForm } from './risk-form.tsx';
import { RiskHeatMap } from './risk-heat-map.tsx';
import {
  DEFAULT_FILTERS,
  isFiltered,
  listQuery,
  pressCell,
  type RiskFilters,
  riskHref,
  shownRisks,
} from './risk-model.ts';
import { RiskTable } from './risk-table.tsx';
import { useRisks } from './use-risks.ts';

const FIELD =
  'min-h-9 rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * The risk register: a heat map of the risks not closed above the list,
 * highest score first, filtered by status and owner and by a cell of the
 * map. Members, admins and owners add risks; anyone downloads what is
 * shown as CSV.
 */
export function RisksView({ workspaceId, role }: { workspaceId: string; role?: Role }) {
  const { t, plural, locale } = useT();
  const [filters, setFilters] = useState<RiskFilters>(DEFAULT_FILTERS);
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const list = useRisks(workspaceId, listQuery(filters));
  const risks = list.data?.risks ?? [];
  const shown = shownRisks(risks, filters.cell);
  const mayManage = Boolean(role) && can(role!, 'risk:manage');
  const today = localToday();
  const set = (change: Partial<RiskFilters>) => setFilters((now) => ({ ...now, ...change }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Filters workspaceId={workspaceId} filters={filters} onChange={set} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="min-h-9"
            disabled={shown.length === 0}
            onClick={() =>
              saveFile(risksCsvName(today), risksCsv(shown, locale), 'text/csv;charset=utf-8')
            }
          >
            <DownloadSimpleIcon aria-hidden="true" size={14} />
            {t('risks.csv')}
          </Button>
          {mayManage ? (
            <Button
              variant="primary"
              className="min-h-9"
              aria-haspopup="dialog"
              onClick={() => setAdding(true)}
            >
              <PlusIcon aria-hidden="true" size={14} weight="bold" />
              {t('risks.new')}
            </Button>
          ) : null}
        </div>
      </div>
      {list.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('risks.listFailed')}
        </p>
      ) : null}
      {list.isPending ? <Loading /> : null}
      {list.isSuccess && risks.length === 0 && !isFiltered(filters) ? (
        <Empty mayManage={mayManage} onAdd={() => setAdding(true)} />
      ) : null}
      {list.isSuccess && (risks.length > 0 || isFiltered(filters)) ? (
        <>
          <RiskHeatMap
            risks={risks}
            pressed={filters.cell}
            onPress={(cell) => set({ cell: pressCell(filters.cell, cell) })}
          />
          <section aria-label={t('risks.caption')} className="space-y-2">
            <CellNotice cell={filters.cell} onClear={() => set({ cell: null })} />
            <p aria-live="polite" className="text-xs tabular-nums text-muted">
              {plural('risks.count', shown.length)}
            </p>
            {shown.length > 0 ? (
              <RiskTable workspaceId={workspaceId} risks={shown} today={today} />
            ) : (
              <NoneMatch onClear={() => setFilters(DEFAULT_FILTERS)} />
            )}
          </section>
        </>
      ) : null}
      {adding ? (
        <ToolDialog
          title={t('risks.newTitle')}
          width="w-[min(34rem,calc(100%-2rem))]"
          onClose={() => setAdding(false)}
        >
          <RiskForm
            workspaceId={workspaceId}
            risk={null}
            onCancel={() => setAdding(false)}
            onDone={(risk) => {
              setAdding(false);
              router.push(riskHref(workspaceId, risk.id));
            }}
          />
        </ToolDialog>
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
  filters: RiskFilters;
  onChange: (change: Partial<RiskFilters>) => void;
}) {
  const { t } = useT();
  const { list: members } = usePeople(workspaceId);
  return (
    <fieldset className="flex min-w-0 flex-wrap items-center gap-2">
      <legend className="sr-only">{t('risks.filters')}</legend>
      <select
        aria-label={t('risks.filterStatus')}
        value={filters.status}
        onChange={(event) =>
          onChange({ status: event.target.value as RiskFilters['status'], cell: null })
        }
        className={`${FIELD} max-w-full`}
      >
        <option value={RISK_STANDING}>{t('risks.standing')}</option>
        <option value="">{t('risks.anyStatus')}</option>
        {RISK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {t(`risks.status.${status}`)}
          </option>
        ))}
      </select>
      <select
        aria-label={t('risks.filterOwner')}
        value={filters.ownerId}
        onChange={(event) => onChange({ ownerId: event.target.value, cell: null })}
        className={`${FIELD} max-w-full`}
      >
        <option value="">{t('risks.anyOwner')}</option>
        {members
          .filter((member) => member.kind === 'human')
          .map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
      </select>
    </fieldset>
  );
}

/** Which cell narrows the list, and the way back to all of it. */
function CellNotice({ cell, onClear }: { cell: HeatCell | null; onClear: () => void }) {
  const { t } = useT();
  if (!cell) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-content">
      {t('risks.heat.showing', { likelihood: cell.likelihood, impact: cell.impact })}
      <Button size="sm" variant="ghost" className="min-h-6" onClick={onClear}>
        {t('risks.heat.showAll')}
      </Button>
    </p>
  );
}

function Loading() {
  return (
    <div aria-hidden="true" className="space-y-3">
      <div className="h-64 rounded-xl border border-line/50 bg-raised/60" />
      <div className="h-40 rounded-xl border border-line/50 bg-raised/60" />
    </div>
  );
}

function NoneMatch({ onClear }: { onClear: () => void }) {
  const { t } = useT();
  return (
    <div className="rounded-xl border border-dashed border-line px-5 py-8 text-center">
      <p className="text-sm text-muted">{t('risks.noneMatch')}</p>
      <Button variant="ghost" size="sm" className="mt-3" onClick={onClear}>
        {t('risks.clearFilters')}
      </Button>
    </div>
  );
}

/** Nothing in the register yet: what a risk register is, in one sentence, and the way to start. */
function Empty({ mayManage, onAdd }: { mayManage: boolean; onAdd: () => void }) {
  const { t } = useT();
  return (
    <div
      data-empty="risks"
      className="flex flex-col items-center rounded-xl border border-dashed border-line px-5 py-10 text-center"
    >
      <ShieldWarningIcon aria-hidden="true" className="size-8 text-faint" weight="duotone" />
      <p className="mt-3 font-medium text-content">{t('risks.emptyTitle')}</p>
      <p className="mt-1 max-w-sm text-pretty text-sm text-muted">{t('risks.emptyLead')}</p>
      {mayManage ? (
        <Button variant="primary" className="mt-4" aria-haspopup="dialog" onClick={onAdd}>
          <PlusIcon aria-hidden="true" size={14} weight="bold" />
          {t('risks.new')}
        </Button>
      ) : (
        <p className="mt-3 text-xs text-faint">{t('risks.readOnly')}</p>
      )}
    </div>
  );
}
