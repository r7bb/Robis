'use client';

import { can, type Role, reviewIsDue } from '@robis/shared';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { usePeople } from '../../lib/use-people.ts';
import { reviewDay, reviewedDay } from '../documents/review-model.ts';
import { RiskForm } from './risk-form.tsx';
import { RiskIssues } from './risk-issues.tsx';
import { RiskScore, RiskStatusBadge } from './risk-parts.tsx';
import { type Risk, type RiskPage, useRisk } from './use-risks.ts';

const BACK =
  'inline-flex items-center gap-1 rounded text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One risk: its key, title, score, owner, status and review day, what
 * could happen and what is being done, and the issues that reduce it.
 * Members, admins and owners edit it in place and link issues; everyone
 * else reads it.
 */
export function RiskDetail({
  workspaceId,
  riskId,
  role,
}: {
  workspaceId: string;
  riskId: string;
  role?: Role;
}) {
  const { t } = useT();
  const one = useRisk(workspaceId, riskId);
  const risk = one.data?.risk;
  usePageTitle(risk ? `${risk.key} ${risk.title}` : null, t('nav.risks'));
  const mayManage = Boolean(role) && can(role!, 'risk:manage');

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <Link href={`/workspaces/${workspaceId}/risks`} className={BACK}>
        <span aria-hidden="true">←</span> {t('risks.all')}
      </Link>
      {one.error instanceof ApiError && one.error.status === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('risks.gone')}</p>
      ) : one.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('risks.loadFailed')}
        </p>
      ) : !risk ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-2/3 rounded-md bg-raised" />
          <div className="mt-8 h-32 rounded-xl border border-line/50 bg-raised/60" />
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} risk={risk} mayManage={mayManage} />
      )}
    </div>
  );
}

function Loaded({
  workspaceId,
  risk,
  mayManage,
}: {
  workspaceId: string;
  risk: RiskPage;
  mayManage: boolean;
}) {
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <div className="mt-5 rounded-xl border border-line/70 bg-raised p-4 shadow-card">
        <p className="mb-3 font-mono text-sm tabular-nums text-faint">{risk.key}</p>
        <RiskForm
          workspaceId={workspaceId}
          risk={risk}
          onCancel={() => setEditing(false)}
          onDone={() => setEditing(false)}
        />
      </div>
    );
  }
  return (
    <article className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm tabular-nums text-faint">{risk.key}</span>
        <RiskStatusBadge status={risk.status} />
      </div>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 flex-1 basis-64 text-balance break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
          {risk.title}
        </h1>
        {mayManage ? (
          <Button size="sm" className="min-h-9" onClick={() => setEditing(true)}>
            {t('risks.edit')}
          </Button>
        ) : null}
      </div>
      <Facts risk={risk} />
      <Words heading={t('risks.field.description')} text={risk.description} />
      <Words heading={t('risks.field.mitigation')} text={risk.mitigation} />
      <RiskIssues workspaceId={workspaceId} risk={risk} mayManage={mayManage} />
      <Dates workspaceId={workspaceId} risk={risk} />
    </article>
  );
}

/** Score, owner and review day, side by side where there is room. */
function Facts({ risk }: { risk: Risk }) {
  const { t } = useT();
  const due = reviewIsDue(risk, localToday());
  return (
    <dl className="mt-5 grid gap-3 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card sm:grid-cols-3">
      <Fact term={t('risks.col.score')}>
        <RiskScore likelihood={risk.likelihood} impact={risk.impact} />
      </Fact>
      <Fact term={t('risks.col.owner')}>
        <span className="break-words">{risk.ownerName ?? t('risks.noOwner')}</span>
      </Fact>
      <Fact term={t('risks.field.reviewOn')}>
        {risk.reviewOn ? (
          <span className={due ? 'font-medium' : ''}>
            {reviewDay(risk.reviewOn)}
            {due ? <span className="ml-1.5 text-xs">{t('risks.reviewDue')}</span> : null}
          </span>
        ) : (
          <span className="text-faint">{t('risks.noReview')}</span>
        )}
      </Fact>
    </dl>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted">{term}</dt>
      <dd className="mt-1 text-sm text-content">{children}</dd>
    </div>
  );
}

function Words({ heading, text }: { heading: string; text: string | null }) {
  const { t } = useT();
  return (
    <section className="mt-6">
      <h2 className="mb-1.5 text-sm font-semibold text-content">{heading}</h2>
      {text ? (
        <p className="max-w-[65ch] whitespace-pre-wrap break-words text-pretty text-sm leading-relaxed text-muted">
          {text}
        </p>
      ) : (
        <p className="text-sm text-faint">{t('risks.nothingYet')}</p>
      )}
    </section>
  );
}

/** Who added it and when, when it last changed, and when it was closed. */
function Dates({ workspaceId, risk }: { workspaceId: string; risk: Risk }) {
  const { t } = useT();
  const { people } = usePeople(workspaceId);
  const by = risk.createdById ? people.get(risk.createdById)?.name : undefined;
  const added = reviewedDay(risk.createdAt);
  return (
    <p className="mt-7 text-xs text-faint">
      {by ? t('risks.addedBy', { name: by, day: added }) : t('risks.addedOn', { day: added })}{' '}
      {t('risks.changedOn', { day: reviewedDay(risk.updatedAt) })}
      {risk.closedAt ? ` ${t('risks.closedOn', { day: reviewedDay(risk.closedAt) })}` : ''}
    </p>
  );
}
