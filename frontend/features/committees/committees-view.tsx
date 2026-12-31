'use client';

import { COMMITTEE_MEMBERS_MAX, COMMITTEES_MAX, can, type Role } from '@robis/shared';
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { CommitteeCard } from './committee-card.tsx';
import { CommitteeForm } from './committee-form.tsx';
import { yourCommittees } from './committee-model.ts';
import { type Register, useCommittees } from './use-committees.ts';

const COUNT = 'ml-1.5 font-normal tabular-nums text-muted';

/**
 * The register of board committees' page (organization mode), beside
 * Seats: each committee in the order added, one column at any width, the
 * ones you sit on marked. Owners and admins add, change and remove
 * committees. A guest is told the register is for members.
 */
export function CommitteesView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const register = useCommittees(workspaceId, member);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('committees.guest')}</p>;
  if (register.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('committees.listFailed')}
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
  const room = data.committees.length < COMMITTEES_MAX;
  const yours = yourCommittees(data.committees);
  // A link to a committee lands on it.
  useScrollToHash(data.committees.length > 0);
  return (
    <section aria-labelledby="committees-register" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="committees-register"
          ref={heading}
          tabIndex={-1}
          className="rounded text-sm font-semibold text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('committees.register')}
          <span className="sr-only">: </span>
          <span className={COUNT}>{data.committees.length}</span>
        </h2>
        {data.canManage && room && !adding ? (
          <Button variant="primary" onClick={() => setAdding(true)}>
            {t('committees.add')}
          </Button>
        ) : null}
      </div>
      {data.canManage ? (
        <p className="max-w-[60ch] text-pretty text-xs text-muted">
          {t(room ? 'committees.manageLead' : 'committees.full', {
            max: COMMITTEES_MAX,
            members: COMMITTEE_MEMBERS_MAX,
          })}
        </p>
      ) : null}
      {yours.length > 0 ? (
        <p className="max-w-[60ch] break-words text-sm text-content">
          {t('committees.yours', { names: yours.join(', ') })}
        </p>
      ) : null}
      {adding ? <CommitteeForm workspaceId={workspaceId} onDone={() => setAdding(false)} /> : null}
      {data.committees.length === 0 ? (
        <p className="text-sm text-muted">{t('committees.noneYet')}</p>
      ) : (
        <ul className="space-y-2.5">
          {data.committees.map((committee) => (
            <CommitteeCard
              key={committee.id}
              workspaceId={workspaceId}
              committee={committee}
              canManage={data.canManage}
              onRemoved={() => heading.current?.focus()}
            />
          ))}
        </ul>
      )}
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
