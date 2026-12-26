'use client';

import {
  type BodyOf,
  can,
  contracts,
  INITIATIVE_STATUSES,
  type InitiativeStatus,
  type Role,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { pickerName } from '../../lib/time-off.ts';
import { usePeople } from '../../lib/use-people.ts';
import { VALUE_FIELD, VALUE_SELECT } from '../issues/property-look.ts';
import { InitiativeBoards } from './initiative-boards.tsx';
import { DescriptionField, EditableName } from './initiative-fields.tsx';
import { isPastTarget, progressShare, statusWord, targetLine } from './initiative-model.ts';
import { HealthTally, ProgressLine, StatusBadge } from './initiative-parts.tsx';
import { type Initiative, initiativesKey, useInitiative } from './use-initiatives.ts';

type Patch = BodyOf<(typeof contracts)['initiatives.update']>;

/** A day as typed in full in this century or the next few, worth saving as it is typed. */
const WHOLE_DAY = /^2\d{3}-\d{2}-\d{2}$/;

const BACK =
  'rounded text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One initiative: its name and what it is for, changed in place, who owns
 * it, the day it is aimed at and where it stands; how far along its boards
 * are together and how they say they are going; then each board, and the
 * way to add or remove one.
 */
export function InitiativeView({
  workspaceId,
  initiativeId,
  role,
}: {
  workspaceId: string;
  initiativeId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const detail = useInitiative(workspaceId, initiativeId);
  const queryClient = useQueryClient();
  const router = useRouter();
  const canEdit = Boolean(role) && can(role!, 'project:update');
  const listHref = `/workspaces/${workspaceId}/initiatives`;
  const update = useMutation({
    mutationFn: (patch: Patch) =>
      call(contracts['initiatives.update'], {
        params: { workspaceId, initiativeId },
        body: patch,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: initiativesKey(workspaceId) }),
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['initiatives.delete'], { params: { workspaceId, initiativeId } }),
    onSuccess: async () => {
      // Dropped first, so the page does not ask again for what is gone.
      queryClient.removeQueries({ queryKey: [...initiativesKey(workspaceId), initiativeId] });
      router.push(listHref);
      await queryClient.invalidateQueries({ queryKey: initiativesKey(workspaceId) });
    },
  });
  usePageTitle(detail.data?.initiative.name, t('nav.initiatives'));

  const back = (
    <Link href={listHref} className={BACK}>
      <span aria-hidden="true">← </span>
      {t('initiative.all')}
    </Link>
  );

  if (detail.isError) {
    const gone = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <Frame>
        {back}
        <p role="alert" className="mt-6 text-sm text-muted">
          {gone ? t('initiative.gone') : t('initiative.failed')}
        </p>
      </Frame>
    );
  }
  if (!detail.data) {
    return (
      <Frame>
        {back}
        <div aria-hidden="true" className="mt-6 h-8 w-2/3 rounded-md bg-raised" />
        <div
          aria-hidden="true"
          className="mt-8 h-32 rounded-xl border border-line/50 bg-raised/60"
        />
      </Frame>
    );
  }

  const { initiative, projects } = detail.data;
  return (
    <Frame>
      {back}
      <div className="mt-4 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <EditableName
            name={initiative.name}
            canEdit={canEdit}
            onSave={(name) => update.mutate({ name })}
          />
        </div>
        <div className="pt-1.5">
          <StatusBadge status={initiative.status} />
        </div>
      </div>
      <div className="mt-2">
        <DescriptionField
          description={initiative.description}
          canEdit={canEdit}
          onSave={(description) => update.mutateAsync({ description })}
        />
      </div>

      <Properties
        workspaceId={workspaceId}
        initiative={initiative}
        canEdit={canEdit}
        onPatch={(patch) => update.mutate(patch)}
      />
      {update.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(update.error as Error).message}
        </p>
      ) : null}

      <Together initiative={initiative} />

      <InitiativeBoards
        workspaceId={workspaceId}
        initiativeId={initiative.id}
        boards={projects}
        canEdit={canEdit}
      />

      {canEdit ? (
        <div className="mt-12 flex items-center justify-end gap-3 border-t border-line/60 pt-4">
          {remove.isError ? (
            <p role="alert" className="mr-auto text-xs text-danger-soft">
              {(remove.error as Error).message}
            </p>
          ) : null}
          <DeleteButton
            name={initiative.name}
            kind="initiative"
            cascade={t('initiative.deleteCascade')}
            onConfirm={async () => {
              await remove.mutateAsync();
            }}
          />
        </div>
      ) : null}
    </Frame>
  );
}

/** The page's width and spacing, as the workspace's other pages have. */
function Frame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">{children}</div>;
}

/** How far along the boards are together, and how they say they are going. */
function Together({ initiative }: { initiative: Initiative }) {
  const { t, plural } = useT();
  const finished = initiative.status === 'done' || initiative.status === 'dropped';
  const boards = initiative.projectCount;
  return (
    <section
      aria-label={t('initiative.progress')}
      className="mt-6 rounded-xl border border-line/70 bg-raised px-4 py-4 shadow-card sm:px-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-2xl font-semibold tabular-nums tracking-tight text-content">
          {progressShare(initiative.issuesClosed, initiative.issuesTotal)}%
          <span className="ml-2 text-xs font-normal tracking-normal text-muted">
            {t('initiative.closed')}
          </span>
        </p>
        <p className="text-xs tabular-nums text-faint">{plural('initiative.across', boards)}</p>
      </div>
      <div className="mt-3">
        <ProgressLine
          closed={initiative.issuesClosed}
          total={initiative.issuesTotal}
          muted={finished}
        />
      </div>
      <div className="mt-2">
        <HealthTally counts={initiative.health} empty={t('initiative.addToSee')} />
      </div>
    </section>
  );
}

/** Where it stands, who owns it and the day it is aimed at, each changed where it stands. */
function Properties({
  workspaceId,
  initiative,
  canEdit,
  onPatch,
}: {
  workspaceId: string;
  initiative: Initiative;
  canEdit: boolean;
  onPatch: (patch: Patch) => void;
}) {
  const { t, locale } = useT();
  const { list: members } = usePeople(workspaceId);
  const today = localToday();
  const [day, setDay] = useState<string | null>(null);
  const shownDay = day ?? initiative.targetOn ?? '';
  const past = isPastTarget(initiative, today);

  return (
    <dl className="mt-6 grid gap-x-6 gap-y-1 sm:grid-cols-3">
      <Property label={t('initiative.status')}>
        {canEdit ? (
          <select
            aria-label={t('initiative.status')}
            value={initiative.status}
            onChange={(event) => onPatch({ status: event.target.value as InitiativeStatus })}
            className={VALUE_SELECT}
          >
            {INITIATIVE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusWord(status, locale)}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-content">{statusWord(initiative.status, locale)}</p>
        )}
      </Property>
      <Property label={t('initiative.owner')}>
        {canEdit ? (
          <select
            aria-label={t('initiative.owner')}
            value={initiative.ownerId ?? ''}
            onChange={(event) => onPatch({ ownerId: event.target.value || null })}
            className={VALUE_SELECT}
          >
            <option value="">{t('initiative.noOwner')}</option>
            {initiative.ownerId &&
            !members.some((member) => member.userId === initiative.ownerId) ? (
              // Someone who has since left still shows as the owner until changed.
              <option value={initiative.ownerId}>
                {initiative.ownerName ?? t('initiative.formerMember')}
              </option>
            ) : null}
            {members
              .filter((member) => member.kind === 'human')
              .map((member) => (
                <option key={member.userId} value={member.userId}>
                  {pickerName(member, today)}
                </option>
              ))}
          </select>
        ) : (
          <p className="text-sm text-content">{initiative.ownerName ?? t('initiative.noOwner')}</p>
        )}
      </Property>
      <Property label={t('initiative.target')}>
        {canEdit ? (
          <WordedDate
            value={shownDay}
            words={t('initiative.aimFor')}
            aria-label={t('initiative.targetDay')}
            onChange={(event) => {
              const next = event.target.value;
              setDay(next);
              if (WHOLE_DAY.test(next) && next !== initiative.targetOn) onPatch({ targetOn: next });
            }}
            onBlur={() => {
              // A day cleared by hand is saved once the field is left.
              if (day === '' && initiative.targetOn !== null) onPatch({ targetOn: null });
              setDay(null);
            }}
            className={`${VALUE_FIELD} w-full ${past ? 'text-amber-300' : ''}`}
          />
        ) : (
          <p className={`text-sm ${past ? 'text-amber-300' : 'text-content'}`}>
            {targetLine(initiative, today, locale)}
          </p>
        )}
      </Property>
    </dl>
  );
}

/** One property: its name above its value, three to a line where there is room. */
function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-2 sm:block">
      <dt className="text-xs text-muted sm:mb-0.5 sm:px-2">{label}</dt>
      <dd className="min-w-0 [&>p]:flex [&>p]:min-h-8 [&>p]:items-center [&>p]:px-2">{children}</dd>
    </div>
  );
}
