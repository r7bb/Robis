'use client';

import { changedSinceConfirmed } from '@robis/shared';
import { useState } from 'react';
import { Button, InlineError, Pill } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { OwnEntry, ReadEntry } from './interest-entry.tsx';
import { InterestForm } from './interest-form.tsx';
import { momentDay, splitRegister } from './interest-model.ts';
import { type RegisterPerson, useConfirmRegister, useInterestRegister } from './use-interests.ts';

const LIST =
  'divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card';

/**
 * The register of interests' page (organization mode), beside Seats: your
 * own entries first, to add to, change, remove and confirm; then
 * everyone else's, read only, by name. Nobody changes another's entries,
 * an owner or admin included. An owner or admin sees how many members
 * are due to confirm and a mark on each; anyone else sees only their own.
 */
export function InterestsView({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const register = useInterestRegister(workspaceId);
  if (register.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('interests.listFailed')}
      </p>
    );
  }
  if (register.isPending) return <LoadingRows />;
  const { me, others } = splitRegister(register.data.people, register.data.mine);
  const due = new Set(register.data.due);
  const dueCount = register.data.dueCount ?? 0;
  return (
    <div className="space-y-8">
      {me ? <MyRegister workspaceId={workspaceId} me={me} due={due.has(me.userId)} /> : null}
      <section aria-labelledby="interests-everyone" className="space-y-3">
        <h2 id="interests-everyone" className="text-sm font-semibold text-content">
          {t('interests.everyone')}
        </h2>
        {register.data.canManage ? (
          <p className="text-pretty text-xs text-muted">{t('interests.adminNote')}</p>
        ) : null}
        {dueCount > 0 ? (
          <p className="text-pretty text-xs text-muted">{plural('interests.dueCount', dueCount)}</p>
        ) : null}
        {others.length === 0 ? (
          <p className="text-sm text-muted">{t('interests.noOthers')}</p>
        ) : (
          <ul className="space-y-4">
            {others.map((person) => (
              <PersonRegister key={person.userId} person={person} due={due.has(person.userId)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** When someone last confirmed, or that they have not. */
function Confirmed({ at }: { at: string | null }) {
  const { t, locale } = useT();
  return (
    <span className="text-xs text-muted">
      {at
        ? t('interests.confirmedOn', { day: momentDay(at, locale) })
        : t('interests.notConfirmed')}
    </span>
  );
}

/** Your own entries, the form to add one, and the confirmation. */
function MyRegister({
  workspaceId,
  me,
  due,
}: {
  workspaceId: string;
  me: RegisterPerson;
  due: boolean;
}) {
  const { t } = useT();
  const [adding, setAdding] = useState(false);
  const confirm = useConfirmRegister(workspaceId);
  const at = me.confirmedAt;
  const changed = changedSinceConfirmed(me.entries, at);
  return (
    <section aria-labelledby="interests-mine" className="space-y-3">
      <div>
        <h2 id="interests-mine" className="text-sm font-semibold text-content">
          {t('interests.mine')}
        </h2>
        <p className="mt-0.5 text-pretty text-xs text-muted">{t('interests.mineLead')}</p>
      </div>
      {me.entries.length === 0 ? (
        <p className="text-sm text-muted">{t('interests.noneMine')}</p>
      ) : (
        <ul className={LIST}>
          {me.entries.map((entry) => (
            <OwnEntry key={entry.id} workspaceId={workspaceId} entry={entry} />
          ))}
        </ul>
      )}
      {adding ? (
        <InterestForm workspaceId={workspaceId} onDone={() => setAdding(false)} />
      ) : (
        <Button onClick={() => setAdding(true)}>{t('interests.add')}</Button>
      )}
      <div className="space-y-2 rounded-xl border border-line/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Confirmed at={at} />
          {due ? <DueMark /> : null}
          {changed ? <Pill tone="accent">{t('interests.changedSince')}</Pill> : null}
        </div>
        <p className="text-pretty text-xs text-faint">{t('interests.confirmNote')}</p>
        <Button variant="primary" disabled={confirm.isPending} onClick={() => confirm.mutate()}>
          {t(confirm.isPending ? 'interests.confirming' : 'interests.confirm')}
        </Button>
        {confirm.isError ? <InlineError>{t('interests.confirmFailed')}</InlineError> : null}
      </div>
    </section>
  );
}

/** That someone is due to confirm: never, a year or more ago, or an entry changed since. */
function DueMark() {
  const { t } = useT();
  return <Pill tone="accent">{t('interests.due')}</Pill>;
}

/**
 * Someone else's register: their name, when they confirmed, whether they
 * are due to confirm (shown to an owner or admin), and their entries.
 */
function PersonRegister({ person, due }: { person: RegisterPerson; due: boolean }) {
  const { t } = useT();
  return (
    <li>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h3 className="text-sm font-medium text-content">{person.name}</h3>
        <Confirmed at={person.confirmedAt} />
        {due ? <DueMark /> : null}
      </div>
      {person.entries.length === 0 ? (
        <p className="mt-1 text-sm text-faint">{t('interests.nothingDeclared')}</p>
      ) : (
        <ul className={`mt-2 ${LIST}`}>
          {person.entries.map((entry) => (
            <ReadEntry key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </li>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-14 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}
