'use client';

import { can, isUuid, type Role } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { DissentList } from './decision-dissent.tsx';
import { DecisionForm } from './decision-form.tsx';
import { sourceFromParam } from './decision-model.ts';
import { useDecision } from './use-decisions.ts';

/**
 * The page's parameters read into what the form starts from: a source, or
 * the decided decision it corrects (looked up for its key and title),
 * whose recorded dissent is then shown first, above the form.
 */
export function NewDecision({
  workspaceId,
  role,
  from,
  supersede,
  reverse,
}: {
  workspaceId: string;
  role?: Role;
  from: string | null;
  supersede: string | null;
  reverse: string | null;
}) {
  const { t } = useT();
  const targetId = [supersede, reverse].find((id) => id !== null && isUuid(id)) ?? null;
  const how = targetId && targetId === reverse ? 'reverse' : 'supersede';
  const target = useDecision(workspaceId, targetId ?? '', targetId !== null);
  if (role && !can(role, 'decision:propose')) {
    return <p className="text-sm text-muted">{t('decision.mayNotPropose')}</p>;
  }
  if (targetId && !target.data) {
    return target.isError ? (
      <p role="alert" className="text-sm text-danger-soft">
        {t('decision.loadFailed')}
      </p>
    ) : (
      <div aria-hidden="true" className="h-40 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  const replaced = target.data?.decision;
  const dissent = target.data?.dissent ?? [];
  const form = (
    <DecisionForm
      workspaceId={workspaceId}
      from={sourceFromParam(from)}
      replaces={
        targetId && replaced
          ? { id: replaced.id, key: replaced.key, title: replaced.title, how }
          : null
      }
    />
  );
  if (!replaced || dissent.length === 0) return form;
  // Revisiting a decision starts from what was said against it.
  return (
    <>
      <section aria-labelledby="replaced-dissent" className="mb-6">
        <h2 id="replaced-dissent" className="mb-2 text-sm font-semibold text-content">
          {t('decision.dissentOn', { key: replaced.key })}
        </h2>
        <DissentList dissent={dissent} />
      </section>
      {form}
    </>
  );
}
