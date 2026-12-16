'use client';

import { QuestionIcon } from '@phosphor-icons/react';
import { can, contracts, SPACE_DESCRIPTION_MAX_LENGTH, SPACE_NAME_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { spaceHref } from '../../lib/links.ts';
import { searchHref } from '../../lib/search-links.ts';
import { ago } from '../../lib/time.ts';
import { usePeople } from '../../lib/use-people.ts';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { MostHelpful } from './leaders.tsx';
import {
  FIELD,
  openAndArchived,
  type Space,
  sortedSpaceHref,
  spacesKey,
  tileTone,
} from './spaces-model.ts';

/**
 * Spaces: the workspace's topics, each a place to ask and to share what
 * worked, with the most helpful people beside them. Anyone who may post
 * on the feed may start one.
 */

function SpaceCard({ workspaceId, space }: { workspaceId: string; space: Space }) {
  const { t, plural } = useT();
  const waiting = space.unansweredCount > 0 && !space.archivedAt;
  // The whole card opens the space; the waiting line, above it, opens Unanswered.
  return (
    <article className="group relative flex h-full flex-col rounded-xl border border-line bg-raised p-4 shadow-sm transition-[border-color,transform,box-shadow] focus-within:ring-2 focus-within:ring-accent-soft hover:-translate-y-0.5 hover:border-accent-soft/50 hover:shadow-md">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-base font-semibold ${tileTone(space.id)}`}
        >
          {space.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-content group-hover:text-accent-soft">
            <Link
              href={spaceHref(workspaceId, space.id)}
              className="outline-none after:absolute after:inset-0 after:rounded-xl"
            >
              {space.name}
            </Link>
          </h3>
          <p className="text-xs text-faint">
            {plural('spaces.threads', space.threadCount)}
            {space.lastActivityAt
              ? ` · ${t('spaces.active', { when: ago(space.lastActivityAt) })}`
              : ''}
          </p>
        </div>
      </div>
      {space.description ? (
        <p className="mt-3 line-clamp-2 text-sm text-muted">{space.description}</p>
      ) : null}
      {waiting ? (
        <Link
          href={sortedSpaceHref(workspaceId, space.id, 'unanswered')}
          className="relative z-10 mt-auto flex w-fit items-center gap-1.5 rounded-md pt-3 text-xs font-medium text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <QuestionIcon aria-hidden="true" className="h-3.5 w-3.5" />
          {plural('spaces.waiting', space.unansweredCount)}
        </Link>
      ) : null}
    </article>
  );
}

function StartSpace({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { t } = useT();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const start = useMutation({
    mutationFn: () =>
      call(contracts['spaces.create'], {
        params: { workspaceId },
        body: { name: name.trim(), description: description.trim() || undefined },
      }),
    onSuccess: ({ space }) => {
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      onDone();
      router.push(spaceHref(workspaceId, space.id));
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) start.mutate();
  }
  return (
    <form
      onSubmit={submit}
      aria-label={t('spaces.start')}
      className="rounded-xl border border-line bg-raised p-4 shadow-sm"
    >
      <label className="block text-xs font-medium text-muted">
        {t('spaces.name')}
        <input
          className={`${FIELD} mt-1`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={SPACE_NAME_MAX_LENGTH}
          placeholder={t('spaces.namePlaceholder')}
          required
        />
      </label>
      <label className="mt-3 block text-xs font-medium text-muted">
        {t('spaces.purpose')}
        <input
          className={`${FIELD} mt-1`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={SPACE_DESCRIPTION_MAX_LENGTH}
          placeholder={t('spaces.purposePlaceholder')}
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={start.isPending || !name.trim()}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {start.isPending ? t('spaces.starting') : t('spaces.startIt')}
        </button>
        <button type="button" onClick={onDone} className="text-sm text-muted hover:text-content">
          {t('spaces.cancel')}
        </button>
      </div>
      {start.error ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {start.error instanceof ApiError ? start.error.message : t('spaces.failed')}
        </p>
      ) : null}
    </form>
  );
}

/** Search across every space's threads and replies, on the search page's Spaces tab. */
function SearchSpaces({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const { t } = useT();
  const [q, setQ] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (q.trim()) router.push(searchHref(workspaceId, q, 'thread'));
  }
  return (
    <search className="mt-4 block">
      <form onSubmit={submit} className="flex gap-2">
        <label className="sr-only" htmlFor="spaces-search">
          {t('spaces.searchLabel')}
        </label>
        <input
          id="spaces-search"
          type="search"
          name="q"
          autoComplete="off"
          className={FIELD}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('spaces.searchPlaceholder')}
        />
        <button
          type="submit"
          disabled={!q.trim()}
          className="shrink-0 rounded-lg border border-line px-3.5 py-2 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          {t('spaces.search')}
        </button>
      </form>
    </search>
  );
}

function SpaceGrid({ workspaceId, spaces }: { workspaceId: string; spaces: readonly Space[] }) {
  return (
    <ul className="mt-5 grid gap-3 sm:grid-cols-2">
      {spaces.map((space) => (
        <li key={space.id}>
          <SpaceCard workspaceId={workspaceId} space={space} />
        </li>
      ))}
    </ul>
  );
}

/** Open spaces, then archived ones folded away at the foot. */
function SpaceLists({ workspaceId, spaces }: { workspaceId: string; spaces: readonly Space[] }) {
  const { t } = useT();
  const { open, archived } = openAndArchived(spaces);
  return (
    <>
      {open.length > 0 ? <SpaceGrid workspaceId={workspaceId} spaces={open} /> : null}
      {archived.length > 0 ? (
        <details className="group mt-6">
          <summary className="cursor-pointer select-none text-sm text-muted hover:text-content">
            {t('spaces.archived', { count: archived.length })}
          </summary>
          <div className="opacity-80">
            <SpaceGrid workspaceId={workspaceId} spaces={archived} />
          </div>
        </details>
      ) : null}
    </>
  );
}

export function SpacesHome({ workspaceId }: { workspaceId: string }) {
  const { role } = useWorkspaceRole();
  const { people } = usePeople(workspaceId);
  const [starting, setStarting] = useState(false);
  const { t } = useT();
  const list = useQuery({
    queryKey: spacesKey(workspaceId),
    queryFn: () => call(contracts['spaces.list'], { params: { workspaceId } }),
  });
  const spaces = list.data?.spaces ?? [];
  const mayStart = role ? can(role, 'post:create') : false;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-balance text-lg font-semibold tracking-tight text-content">
              {t('spaces.title')}
            </h1>
            <p className="mt-1 max-w-[60ch] text-sm text-muted">{t('spaces.lead')}</p>
          </div>
          {mayStart && !starting ? (
            <button
              type="button"
              onClick={() => setStarting(true)}
              className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98]"
            >
              {t('spaces.start')}
            </button>
          ) : null}
        </div>
        {spaces.length > 0 ? <SearchSpaces workspaceId={workspaceId} /> : null}
        {starting ? (
          <div className="mt-4">
            <StartSpace workspaceId={workspaceId} onDone={() => setStarting(false)} />
          </div>
        ) : null}

        {list.isPending ? (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="h-28 animate-pulse rounded-xl border border-line bg-raised" />
            ))}
          </ul>
        ) : spaces.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-line p-8 text-center">
            <p className="text-sm font-medium text-content">{t('spaces.none')}</p>
            <p className="mx-auto mt-1 max-w-[42ch] text-sm text-muted">{t('spaces.noneLead')}</p>
          </div>
        ) : (
          <SpaceLists workspaceId={workspaceId} spaces={spaces} />
        )}
        {list.isError ? (
          <p role="alert" className="mt-3 text-sm text-muted">
            {t('spaces.unloaded')}
          </p>
        ) : null}
      </div>
      <aside className="lg:pt-1">
        <MostHelpful workspaceId={workspaceId} people={people} />
      </aside>
    </div>
  );
}
