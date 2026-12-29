'use client';

import { REIMBURSEMENT_STATES } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { meQuery } from '../../lib/me-query.ts';
import { FIELD, Field } from './field.tsx';
import { ReimbursementForm } from './reimbursement-form.tsx';
import { ReimbursementList } from './reimbursement-list.tsx';
import { STATE_LABELS } from './reimbursement-model.ts';
import { ReimbursementSettingsEditor } from './reimbursement-settings.tsx';
import {
  downloadCsv,
  type ListFilters,
  type ListView,
  useReimbursements,
} from './use-reimbursements.ts';

const VIEWS: readonly { view: ListView; label: MessageKey; empty: MessageKey }[] = [
  { view: 'mine', label: 'reimburse.view.mine', empty: 'reimburse.empty.mine' },
  { view: 'queue', label: 'reimburse.view.queue', empty: 'reimburse.empty.queue' },
  { view: 'all', label: 'reimburse.view.all', empty: 'reimburse.empty.all' },
];

/**
 * The Reimbursements page (organization mode): file a request, follow
 * your own, decide those waiting for you, and, as a treasurer or an
 * admin, read every request you may with filters and download the
 * approved and paid ones as CSV. Admins set who approves. No money moves
 * through Robis, and the page says so.
 */
export function ReimbursementsView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const me = useQuery(meQuery());
  const [view, setView] = useState<ListView>('mine');
  const [filters, setFilters] = useState<ListFilters>({});
  const [filing, setFiling] = useState(false);
  const shown = useReimbursements(workspaceId, view, view === 'all' ? filters : {});
  const queue = useReimbursements(workspaceId, 'queue');
  const waiting = queue.data?.requests.length ?? 0;
  const current = VIEWS.find((entry) => entry.view === view)!;

  return (
    <div className="space-y-6">
      <p className="max-w-[60ch] text-pretty text-sm text-muted">{t('reimburse.noMoney')}</p>
      {filing ? (
        <ReimbursementForm workspaceId={workspaceId} onDone={() => setFiling(false)} />
      ) : (
        <Button variant="primary" onClick={() => setFiling(true)}>
          {t('reimburse.new')}
        </Button>
      )}
      <fieldset className="flex min-w-0 flex-wrap gap-1.5">
        <legend className="sr-only">{t('reimburse.view.label')}</legend>
        {VIEWS.map((entry) => (
          <Button
            key={entry.view}
            size="sm"
            variant={entry.view === view ? 'secondary' : 'ghost'}
            aria-pressed={entry.view === view}
            onClick={() => setView(entry.view)}
          >
            {t(entry.label)}
            {entry.view === 'queue' && waiting > 0 ? (
              <span className="tabular-nums text-accent-soft">{waiting}</span>
            ) : null}
          </Button>
        ))}
      </fieldset>
      {view === 'all' ? (
        <Filters workspaceId={workspaceId} filters={filters} onChange={setFilters} />
      ) : null}
      {shown.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('reimburse.listFailed')}
        </p>
      ) : shown.isPending ? (
        <div aria-hidden="true" className="h-24 rounded-xl border border-line/50 bg-raised/60" />
      ) : (
        <ReimbursementList
          workspaceId={workspaceId}
          requests={shown.data.requests}
          meId={me.data?.user.id ?? null}
          empty={t(current.empty)}
        />
      )}
      {shown.data?.mayManage ? (
        <details className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
          <summary className="cursor-pointer text-sm font-medium text-content">
            {t('reimburse.settings.open')}
          </summary>
          <div className="mt-4">
            <ReimbursementSettingsEditor workspaceId={workspaceId} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** A treasurer's filters, by status and the day spent, and the CSV of what they find. */
function Filters({
  workspaceId,
  filters,
  onChange,
}: {
  workspaceId: string;
  filters: ListFilters;
  onChange: (next: ListFilters) => void;
}) {
  const { t } = useT();
  const id = useId();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: ListFilters) => onChange({ ...filters, ...patch });
  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await downloadCsv(workspaceId, filters);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('reimburse.filter.state')} id={`${id}-state`}>
          <select
            id={`${id}-state`}
            value={filters.state ?? ''}
            onChange={(event) =>
              set({ state: (event.target.value || undefined) as ListFilters['state'] })
            }
            className={FIELD}
          >
            <option value="">{t('reimburse.filter.anyState')}</option>
            {REIMBURSEMENT_STATES.filter((state) => state !== 'draft').map((state) => (
              <option key={state} value={state}>
                {t(STATE_LABELS[state])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('reimburse.filter.from')} id={`${id}-from`}>
          <input
            id={`${id}-from`}
            type="date"
            value={filters.from ?? ''}
            onChange={(event) => set({ from: event.target.value || undefined })}
            className={FIELD}
          />
        </Field>
        <Field label={t('reimburse.filter.to')} id={`${id}-to`}>
          <input
            id={`${id}-to`}
            type="date"
            value={filters.to ?? ''}
            onChange={(event) => set({ to: event.target.value || undefined })}
            className={FIELD}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={download}>
          {t(busy ? 'reimburse.csv.preparing' : 'reimburse.csv.download')}
        </Button>
        <p className="text-xs text-faint">{t('reimburse.csv.note')}</p>
      </div>
      {failed ? <InlineError>{t('reimburse.csv.failed')}</InlineError> : null}
    </div>
  );
}
