'use client';

import { TargetIcon } from '@phosphor-icons/react';
import { can, contracts, INITIATIVE_NAME_MAX, type Role } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isPastTarget, sortInitiatives, targetLine } from './initiative-model.ts';
import { HealthTally, ProgressLine, StatusBadge } from './initiative-parts.tsx';
import {
  type Initiative,
  initiativeHref,
  initiativesKey,
  useInitiatives,
} from './use-initiatives.ts';

/** The name field, found by the empty state's button to put the caret in it. */
const NAME_FIELD = 'initiative-name';

/**
 * The workspace's initiatives: each a goal over several boards, with how
 * many of their issues are closed and how the boards say they are going.
 * Those who may change boards start one by naming it, and fill in the rest
 * on its page.
 */
export function InitiativesView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const initiatives = useInitiatives(workspaceId);
  const canEdit = Boolean(role) && can(role!, 'project:create');
  const list = sortInitiatives(initiatives.data?.initiatives ?? []);
  const today = localToday();

  return (
    <div className="space-y-6">
      {canEdit ? <NewInitiative workspaceId={workspaceId} /> : null}
      {initiatives.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('initiative.listFailed')}
        </p>
      ) : null}
      {initiatives.isPending ? <LoadingRows /> : null}
      {initiatives.isSuccess && list.length === 0 ? <NoInitiatives canEdit={canEdit} /> : null}
      {list.length > 0 ? (
        <ul className="space-y-2.5">
          {list.map((initiative) => (
            <li key={initiative.id}>
              <InitiativeRow workspaceId={workspaceId} initiative={initiative} today={today} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function InitiativeRow({
  workspaceId,
  initiative,
  today,
}: {
  workspaceId: string;
  initiative: Initiative;
  today: string;
}) {
  const { t, plural, locale } = useT();
  const finished = initiative.status === 'done' || initiative.status === 'dropped';
  const boards = plural('initiative.boards', initiative.projectCount);
  return (
    <Link
      href={initiativeHref(workspaceId, initiative.id)}
      className="group block rounded-xl border border-line/70 bg-raised px-4 py-3.5 shadow-card transition-[border-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.995] sm:px-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className={`block truncate text-sm font-medium group-hover:underline ${finished ? 'text-muted' : 'text-content'}`}
          >
            {initiative.name}
          </span>
          <span className="mt-0.5 block text-xs text-faint">
            {initiative.ownerName ?? t('initiative.noOwner')}
            {' · '}
            <span className={isPastTarget(initiative, today) ? 'text-amber-300' : ''}>
              {targetLine(initiative, today, locale)}
            </span>
            {' · '}
            {boards}
          </span>
        </div>
        <StatusBadge status={initiative.status} />
      </div>
      <div className="mt-3">
        <ProgressLine
          closed={initiative.issuesClosed}
          total={initiative.issuesTotal}
          muted={finished}
        />
      </div>
      <div className="mt-1.5">
        <HealthTally counts={initiative.health} />
      </div>
    </Link>
  );
}

/** Three quiet rows where the list will be, so the page does not jump as it fills. */
function LoadingRows() {
  return (
    <ul aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <li key={n} className="h-[7.25rem] rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </ul>
  );
}

/** What an initiative is for, and the way to start one for those who may. */
function NoInitiatives({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  return (
    <div
      data-empty="initiatives"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <TargetIcon size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{t('initiative.none')}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t('initiative.noneLead')}
      </p>
      {canEdit ? (
        <div className="mt-4 sm:mt-5">
          <Button
            variant="primary"
            onClick={() =>
              document.querySelector<HTMLElement>(`input[name="${NAME_FIELD}"]`)?.focus()
            }
          >
            {t('initiative.nameFirst')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Start an initiative by its name, then go to its page to add boards and the rest. */
function NewInitiative({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [name, setName] = useState('');
  const start = useMutation({
    mutationFn: () =>
      call(contracts['initiatives.create'], {
        params: { workspaceId },
        body: { name: name.trim() },
      }),
    onSuccess: async ({ initiative }) => {
      await queryClient.invalidateQueries({ queryKey: initiativesKey(workspaceId) });
      router.push(initiativeHref(workspaceId, initiative.id));
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !start.isPending) start.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('initiative.startLabel')}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={t('initiative.newName')}
        name={NAME_FIELD}
        autoComplete="off"
        placeholder={t('initiative.newPlaceholder')}
        maxLength={INITIATIVE_NAME_MAX}
        className="h-9 min-w-0 flex-1 basis-56 rounded-md border border-line bg-surface px-2.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <button
        type="submit"
        disabled={!name.trim() || start.isPending}
        className="h-9 whitespace-nowrap rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
      >
        {start.isPending ? t('initiative.starting') : t('initiative.start')}
      </button>
      {start.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(start.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
