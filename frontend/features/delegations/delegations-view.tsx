'use client';

import { can, DELEGATIONS_MAX, type Role } from '@robis/shared';
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { DelegationCard } from './delegation-card.tsx';
import { DelegationForm } from './delegation-form.tsx';
import { delegationGroups } from './delegation-model.ts';
import { type Register, useRegister } from './use-delegations.ts';

const COUNT = 'ml-1.5 font-normal tabular-nums text-muted';

/**
 * The register of delegated authority's page (organization mode), beside
 * Seats: in force today first, then not yet started, then ended, one
 * column at any width. Owners and admins add, change and end delegations.
 * A guest is told the register is for members.
 */
export function DelegationsView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const register = useRegister(workspaceId, member);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('delegations.guest')}</p>;
  if (register.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('delegations.listFailed')}
      </p>
    );
  }
  if (register.isPending) return <LoadingRows />;
  return <RegisterBody workspaceId={workspaceId} data={register.data} />;
}

function RegisterBody({ workspaceId, data }: { workspaceId: string; data: Register }) {
  const { t } = useT();
  const [adding, setAdding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const groups = delegationGroups(data.delegations);
  // Only those not yet ended count: ending one frees its place.
  const room =
    data.delegations.filter((delegation) => delegation.standing !== 'ended').length <
    DELEGATIONS_MAX;
  // A link from the inbox or Your day lands on its delegation.
  useScrollToHash(data.delegations.length > 0);
  return (
    <section aria-labelledby="delegations-register" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="delegations-register"
          ref={heading}
          tabIndex={-1}
          className="rounded text-sm font-semibold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('delegations.register')}
          <span className="sr-only">: </span>
          <span className={COUNT}>{data.delegations.length}</span>
        </h2>
        {data.canManage && room && !adding ? (
          <Button variant="primary" onClick={() => setAdding(true)}>
            {t('delegations.add')}
          </Button>
        ) : null}
      </div>
      {data.canManage ? (
        <p className="max-w-[60ch] text-pretty text-xs text-muted">
          {t(room ? 'delegations.manageLead' : 'delegations.full', { max: DELEGATIONS_MAX })}
        </p>
      ) : null}
      {adding ? (
        <DelegationForm
          workspaceId={workspaceId}
          today={data.today}
          onDone={() => setAdding(false)}
        />
      ) : null}
      {groups.length === 0 ? (
        <p className="text-sm text-muted">{t('delegations.noneYet')}</p>
      ) : null}
      {groups.map((group) => (
        <section
          key={group.standing}
          aria-labelledby={`delegations-${group.standing}`}
          className="space-y-2.5"
        >
          <h3 id={`delegations-${group.standing}`} className="text-xs font-medium text-muted">
            {t(`delegations.group.${group.standing}`)}
            <span className="sr-only">: </span>
            <span className={COUNT}>{group.items.length}</span>
          </h3>
          <ul className="space-y-2.5">
            {group.items.map((delegation) => (
              <DelegationCard
                key={delegation.id}
                workspaceId={workspaceId}
                delegation={delegation}
                today={data.today}
                canManage={data.canManage}
                onEnded={() => heading.current?.focus()}
              />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-24 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}
