'use client';

import {
  BREAKDOWN_MEASURES,
  BREAKDOWN_PERIODS,
  BREAKDOWN_SLICES,
  DASHBOARD_WIDGETS_MAX,
  type DashboardWidget,
  type Role,
  widgetKindsFor,
} from '@robis/shared';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { MEASURE_NAMES, PERIOD_NAMES, SLICE_NAMES } from '../insights/breakdown-model.ts';
import { Picker } from '../insights/breakdown-view.tsx';
import {
  FIRST_CHOICES,
  takesBoard,
  WIDGET_NAMES,
  type WidgetChoices,
  widgetOf,
} from './dashboard-model.ts';

/** Every board, by its empty value. */
const ALL = '';

/**
 * Add a view to a dashboard: which one, then the few choices it takes (a
 * board, a breakdown's measure, slice and period), then Add. Offers only
 * the views the reader's role sees on Insights.
 */
export function WidgetPicker({
  role,
  boards,
  full,
  busy,
  onAdd,
}: {
  role: Role;
  boards: readonly { id: string; name: string }[];
  /** The dashboard holds as many views as it can. */
  full: boolean;
  busy: boolean;
  onAdd: (widget: DashboardWidget) => void;
}) {
  const { t } = useT();
  const [choices, setChoices] = useState<WidgetChoices>(FIRST_CHOICES);
  const choose = (patch: Partial<WidgetChoices>) =>
    setChoices((before) => ({ ...before, ...patch }));

  if (full) {
    return (
      <p className="text-xs text-muted">
        {t('dashboards.full', { max: String(DASHBOARD_WIDGETS_MAX) })}
      </p>
    );
  }

  const add = (event: FormEvent) => {
    event.preventDefault();
    onAdd(widgetOf(choices));
  };

  return (
    <form
      onSubmit={add}
      aria-label={t('dashboards.addView')}
      className="rounded-xl border border-dashed border-line px-4 py-4"
    >
      <p className="text-sm font-medium text-content">{t('dashboards.addView')}</p>
      <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2">
        <Picker
          label={t('dashboards.view')}
          value={choices.kind}
          options={widgetKindsFor(role).map((value) => ({ value, name: t(WIDGET_NAMES[value]) }))}
          onChange={(kind) => choose({ kind })}
        />
        {takesBoard(choices.kind) ? (
          <Picker
            label={t('dashboards.board')}
            value={choices.projectId}
            options={[
              { value: ALL, name: t('dashboards.allBoards') },
              ...boards.map((board) => ({ value: board.id, name: board.name })),
            ]}
            onChange={(projectId) => choose({ projectId })}
          />
        ) : null}
        {choices.kind === 'breakdown' ? (
          <>
            <Picker
              label={t('insights.breakdown.measure')}
              value={choices.measure}
              options={BREAKDOWN_MEASURES.map((value) => ({
                value,
                name: t(MEASURE_NAMES[value]),
              }))}
              onChange={(measure) => choose({ measure })}
            />
            <Picker
              label={t('insights.breakdown.slice')}
              value={choices.slice}
              options={BREAKDOWN_SLICES.map((value) => ({ value, name: t(SLICE_NAMES[value]) }))}
              onChange={(slice) => choose({ slice })}
            />
            <Picker
              label={t('insights.breakdown.period')}
              value={choices.period}
              options={BREAKDOWN_PERIODS.map((value) => ({ value, name: t(PERIOD_NAMES[value]) }))}
              onChange={(period) => choose({ period })}
            />
          </>
        ) : null}
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          {t('dashboards.add')}
        </Button>
      </div>
    </form>
  );
}
