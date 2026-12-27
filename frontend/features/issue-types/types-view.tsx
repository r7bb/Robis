'use client';

import { ArrowDownIcon, ArrowUpIcon } from '@phosphor-icons/react';
import { contracts, movedTypeOrder, typesInOrder } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button, ErrorState, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TypeForm } from './type-form.tsx';
import { TypeIcon } from './type-icon.tsx';
import { type IssueType, issueTypesKey, useIssueTypes } from './use-issue-types.ts';

/**
 * The workspace's issue types: in use, in their order, then those
 * archived. Whoever sets up boards adds, renames, orders, archives and puts
 * them back; everyone else reads. The first time such a person opens it in
 * a workspace with none, the starting three (Task, Bug, Feature) are made;
 * no issue is given one.
 */
export function TypesView({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const { t, locale } = useT();
  const { types, query } = useIssueTypes(workspaceId);
  useStartingTypes(workspaceId, canEdit, query.isSuccess && types.length === 0);
  if (query.error) return <ErrorState message={(query.error as Error).message} locale={locale} />;
  if (!query.data) return <p className="text-sm text-muted">{t('types.loading')}</p>;
  const inUse = typesInOrder(types.filter((type) => !type.archived));
  const archived = typesInOrder(types.filter((type) => type.archived));
  return (
    <div className="space-y-6">
      {canEdit ? <NewType workspaceId={workspaceId} /> : null}
      {types.length === 0 ? (
        <p className="text-sm text-muted">{canEdit ? t('types.starting') : t('types.noneYet')}</p>
      ) : (
        <TypeList
          workspaceId={workspaceId}
          list={inUse}
          all={types}
          canEdit={canEdit}
          empty={t('types.allArchived')}
        />
      )}
      {archived.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted">{t('types.archivedHeading')}</h2>
          <p className="text-xs text-faint">{t('types.archivedHint')}</p>
          <TypeList
            workspaceId={workspaceId}
            list={archived}
            all={types}
            canEdit={canEdit}
            empty=""
          />
        </section>
      ) : null}
    </div>
  );
}

/** Once, for whoever may: a workspace with no types gets the starting three. */
function useStartingTypes(workspaceId: string, canEdit: boolean, none: boolean) {
  const queryClient = useQueryClient();
  const { locale } = useT();
  const asked = useRef(false);
  const start = useMutation({
    mutationFn: () =>
      call(contracts['issueTypes.start'], { params: { workspaceId }, body: { locale } }),
    onSuccess: (answer) => queryClient.setQueryData(issueTypesKey(workspaceId), answer),
  });
  useEffect(() => {
    if (!canEdit || !none || asked.current) return;
    asked.current = true;
    start.mutate();
  }, [canEdit, none, start]);
}

function TypeList({
  workspaceId,
  list,
  all,
  canEdit,
  empty,
}: {
  workspaceId: string;
  list: readonly IssueType[];
  /** Every type, archived too: an order sent names them all. */
  all: readonly IssueType[];
  canEdit: boolean;
  empty: string;
}) {
  if (list.length === 0) return empty ? <p className="text-sm text-faint">{empty}</p> : null;
  return (
    <ul className="divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
      {list.map((type, index) => (
        <TypeRow
          key={type.id}
          workspaceId={workspaceId}
          type={type}
          all={all}
          canEdit={canEdit}
          first={index === 0}
          last={index === list.length - 1}
        />
      ))}
    </ul>
  );
}

const MOVE =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-30 sm:min-h-8 sm:min-w-8';

function TypeRow({
  workspaceId,
  type,
  all,
  canEdit,
  first,
  last,
}: {
  workspaceId: string;
  type: IssueType;
  all: readonly IssueType[];
  canEdit: boolean;
  first: boolean;
  last: boolean;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: issueTypesKey(workspaceId) });
  const archive = useMutation({
    mutationFn: (archived: boolean) =>
      call(contracts['issueTypes.update'], {
        params: { workspaceId, typeId: type.id },
        body: { archived },
      }),
    onSettled: refresh,
  });
  const move = useMutation({
    mutationFn: (by: -1 | 1) =>
      call(contracts['issueTypes.reorder'], {
        params: { workspaceId },
        body: { typeIds: movedTypeOrder(all, type.id, by) },
      }),
    onSuccess: (answer) => queryClient.setQueryData(issueTypesKey(workspaceId), answer),
    onError: refresh,
  });
  if (editing) {
    return (
      <li className="px-4 py-3">
        <TypeForm workspaceId={workspaceId} type={type} onDone={() => setEditing(false)} />
      </li>
    );
  }
  const error = archive.error ?? move.error;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5">
          <TypeIcon type={type} size={16} />
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-content">
            <span className="font-medium">{type.name}</span>
            <span className="text-xs tabular-nums text-faint">
              {plural('types.issues', type.issues)}
            </span>
          </p>
          <p className="mt-0.5 text-sm text-muted">
            {type.description ?? <span className="text-faint">{t('types.noDescription')}</span>}
          </p>
          {error ? <InlineError>{(error as Error).message}</InlineError> : null}
        </div>
      </div>
      {canEdit ? (
        <div className="flex shrink-0 items-center gap-1">
          {type.archived ? null : (
            <>
              <button
                type="button"
                className={MOVE}
                disabled={first || move.isPending}
                onClick={() => move.mutate(-1)}
                aria-label={t('types.moveUp', { name: type.name })}
              >
                <ArrowUpIcon size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={MOVE}
                disabled={last || move.isPending}
                onClick={() => move.mutate(1)}
                aria-label={t('types.moveDown', { name: type.name })}
              >
                <ArrowDownIcon size={14} aria-hidden="true" />
              </button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            {t('types.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={archive.isPending}
            onClick={() => archive.mutate(!type.archived)}
          >
            {type.archived ? t('types.restore') : t('types.archive')}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** A new type: a button, then its name, icon, colour and what it is for. */
function NewType({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!open) {
    return (
      <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
        {t('types.new')}
      </Button>
    );
  }
  return (
    <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <TypeForm workspaceId={workspaceId} onDone={() => setOpen(false)} />
    </div>
  );
}
