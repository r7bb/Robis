'use client';

import { LockSimpleIcon } from '@phosphor-icons/react';
import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { translatePlural } from '../../lib/i18n/translate.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { TOOL_BUTTON } from './board-classes.ts';
import { ACCESS_EVENT_KEYS, addablePeople, keptOnBoard, mayTakeOff } from './board-people-words.ts';
import { ToolDialog } from './tool-dialog.tsx';

type People = ResponseOf<(typeof contracts)['boardPeople.list']>;

/** "26 Dec", in the reader's language. */
const dayOf = (at: string | Date) =>
  dateFormat({ day: 'numeric', month: 'short' }).format(new Date(at));

const peopleKey = (workspaceId: string, projectId: string) => [
  'board-people',
  workspaceId,
  projectId,
];

/**
 * A board's People (private boards): whether it is private, who is on it,
 * adding and taking people off, an admin's switch to make it private or
 * open again, and the recent changes to who may read it, an admin adding
 * themselves among them. Anyone who can read the board can see this.
 */
export function BoardPeoplePanel({
  workspaceId,
  projectId,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** Whether the role is known yet: anyone who reads the board may see its people. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('boardPeople.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('boardPeople.title')}
          onClose={() => setOpen(false)}
          width="w-[min(32rem,calc(100%-2rem))]"
        >
          <PeopleBody workspaceId={workspaceId} projectId={projectId} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function PeopleBody({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const key = peopleKey(workspaceId, projectId);
  const people = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['boardPeople.list'], { params: { workspaceId, projectId } }),
  });
  /** A change answered with the board's people as they are now. */
  const settle = async (next: People) => {
    queryClient.setQueryData(key, next);
    await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
  };

  if (people.isError) return <InlineError>{t('boardPeople.failed')}</InlineError>;
  if (!people.data) return <p className="text-sm text-muted">{t('boardPeople.loading')}</p>;
  const data = people.data;

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-sm text-muted">
        {data.private ? (
          <LockSimpleIcon aria-hidden size={16} className="mt-0.5 shrink-0 text-accent-soft" />
        ) : null}
        {t(data.private ? 'boardPeople.privateLead' : 'boardPeople.openLead')}
      </p>
      {data.canChangePrivacy ? (
        <PrivacySwitch
          workspaceId={workspaceId}
          projectId={projectId}
          isPrivate={data.private}
          onDone={settle}
        />
      ) : null}
      <PeopleList workspaceId={workspaceId} projectId={projectId} data={data} onDone={settle} />
      {data.canManage ? (
        <AddPerson workspaceId={workspaceId} projectId={projectId} data={data} onDone={settle} />
      ) : null}
      <Changes data={data} />
    </div>
  );
}

function PeopleList({
  workspaceId,
  projectId,
  data,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  data: People;
  onDone: (next: People) => Promise<void>;
}) {
  const { t } = useT();
  const me = useMyId();
  const heading = useId();
  const remove = useMutation({
    mutationFn: (userId: string) =>
      call(contracts['boardPeople.remove'], { params: { workspaceId, projectId, userId } }),
    onSuccess: onDone,
  });

  return (
    <section aria-labelledby={heading}>
      <h3 id={heading} className="text-xs font-medium text-faint">
        {t('boardPeople.onBoard')}
      </h3>
      {data.people.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{t('boardPeople.empty')}</p>
      ) : (
        <ul className="mt-1 divide-y divide-line/60">
          {data.people.map((person) => (
            <PersonRow
              key={person.userId}
              person={person}
              isMe={person.userId === me}
              mayRemove={mayTakeOff(person, { id: me, canManage: data.canManage })}
              busy={remove.isPending}
              onRemove={() => remove.mutate(person.userId)}
            />
          ))}
        </ul>
      )}
      {remove.error ? <Failure error={remove.error} /> : null}
    </section>
  );
}

function PersonRow({
  person,
  isMe,
  mayRemove,
  busy,
  onRemove,
}: {
  person: People['people'][number];
  isMe: boolean;
  mayRemove: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  const { t } = useT();
  const badge =
    person.kind === 'agent'
      ? 'boardPeople.agent'
      : person.role === 'GUEST'
        ? 'boardPeople.guest'
        : null;
  return (
    <li className="flex min-h-10 items-center justify-between gap-3">
      <span className="min-w-0 truncate text-sm text-content">
        {person.name}
        {isMe ? <span className="text-faint"> ({t('boardPeople.you')})</span> : null}
        {badge ? (
          <span className="ml-2 rounded-full border border-line px-1.5 text-[0.6875rem] text-muted">
            {t(badge)}
          </span>
        ) : null}
      </span>
      {mayRemove ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label={
            isMe ? t('boardPeople.leave') : t('boardPeople.removeNamed', { name: person.name })
          }
          onClick={onRemove}
        >
          {t(isMe ? 'boardPeople.leave' : 'boardPeople.remove')}
        </Button>
      ) : null}
    </li>
  );
}

/** How someone reads in the list to add from: an agent or a guest says so. */
function choiceLabel(
  member: { name: string; kind: string; role: string },
  t: ReturnType<typeof useT>['t'],
) {
  if (member.kind === 'agent') return t('boardPeople.agentOption', { name: member.name });
  if (member.role === 'GUEST') return t('boardPeople.guestOption', { name: member.name });
  return member.name;
}

function AddPerson({
  workspaceId,
  projectId,
  data,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  data: People;
  onDone: (next: People) => Promise<void>;
}) {
  const { t } = useT();
  const { list } = usePeople(workspaceId);
  const [chosen, setChosen] = useState('');
  const fieldId = useId();
  const add = useMutation({
    mutationFn: (userId: string) =>
      call(contracts['boardPeople.add'], {
        params: { workspaceId, projectId },
        body: { userId },
      }),
    onSuccess: async (next) => {
      setChosen('');
      await onDone(next);
    },
  });
  const choices = addablePeople(list, data.people);
  if (choices.length === 0) return null;

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen) add.mutate(chosen);
      }}
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={fieldId} className="block text-xs font-medium text-faint">
          {t('boardPeople.addLabel')}
        </label>
        <select
          id={fieldId}
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
          className="mt-1 min-h-9 w-full rounded-md border border-line bg-surface px-2 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
        >
          <option value="">{t('boardPeople.choose')}</option>
          {choices.map((member) => (
            <option key={member.userId} value={member.userId}>
              {choiceLabel(member, t)}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" variant="primary" disabled={!chosen || add.isPending}>
        {t('boardPeople.add')}
      </Button>
      {add.error ? <Failure error={add.error} /> : null}
    </form>
  );
}

/**
 * An admin's switch. Making it private first shows who has worked on the
 * board and would lose it, each to keep with a tick; opening it again asks
 * once, as everyone will then read it.
 */
function PrivacySwitch({
  workspaceId,
  projectId,
  isPrivate,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  isPrivate: boolean;
  onDone: (next: People) => Promise<void>;
}) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const explainId = useId();
  const losing = useQuery({
    queryKey: ['board-would-lose', workspaceId, projectId],
    queryFn: () => call(contracts['boardPeople.wouldLose'], { params: { workspaceId, projectId } }),
    enabled: asking && !isPrivate,
  });
  const change = useMutation({
    mutationFn: (body: { private: boolean; keep: string[] }) =>
      call(contracts['boardPeople.setPrivacy'], { params: { workspaceId, projectId }, body }),
    onSuccess: async (next) => {
      setAsking(false);
      setTicked(new Set());
      await onDone(next);
    },
  });
  const offered = losing.data?.people ?? [];

  return (
    <div className="rounded-lg border border-line p-3">
      <label className="flex min-h-9 items-start gap-2 text-sm text-content">
        <input
          type="checkbox"
          checked={asking ? !isPrivate : isPrivate}
          disabled={change.isPending}
          onChange={() => setAsking(!asking)}
          aria-describedby={isPrivate ? undefined : explainId}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        {t('boardPeople.privateSwitch')}
      </label>
      {/* Once private, the panel's first line already says this. */}
      {isPrivate ? null : (
        <p id={explainId} className="text-xs text-faint">
          {t('boardPeople.privateExplain')}
        </p>
      )}
      {asking ? (
        <div className="mt-3 space-y-2">
          {isPrivate ? (
            <p className="text-sm text-muted">{t('boardPeople.confirmOpen')}</p>
          ) : (
            <MakingPrivate
              loading={losing.isPending}
              offered={offered}
              ticked={ticked}
              onTick={setTicked}
              open={losing.data?.openToAnyone ?? null}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={change.isPending || (!isPrivate && losing.isPending)}
              onClick={() =>
                change.mutate({ private: !isPrivate, keep: keptOnBoard(offered, ticked) })
              }
            >
              {t(isPrivate ? 'boardPeople.makeOpen' : 'boardPeople.makePrivate')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
              {t('boardPeople.cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      {change.error ? <Failure error={change.error} /> : null}
    </div>
  );
}

/** Before a board is made private: who would lose it, what stays open outside, and that you stay. */
function MakingPrivate({
  open,
  ...losing
}: Parameters<typeof WouldLose>[0] & { open: Open | null }) {
  const { t } = useT();
  return (
    <>
      <WouldLose {...losing} />
      {open ? <OpenToAnyone open={open} /> : null}
      <p className="text-xs text-faint">{t('boardPeople.youStay')}</p>
    </>
  );
}

/** Who has worked on the board and would lose it, each to keep with a tick. */
function WouldLose({
  loading,
  offered,
  ticked,
  onTick,
}: {
  loading: boolean;
  offered: readonly { userId: string; name: string }[];
  ticked: ReadonlySet<string>;
  onTick: (next: ReadonlySet<string>) => void;
}) {
  const { t } = useT();
  if (loading) return <p className="text-sm text-muted">{t('boardPeople.loading')}</p>;
  if (offered.length === 0) {
    return <p className="text-sm text-muted">{t('boardPeople.losingNone')}</p>;
  }
  return (
    <fieldset>
      <legend className="text-sm text-muted">{t('boardPeople.losingLead')}</legend>
      <ul className="mt-1 space-y-1">
        {offered.map((person) => (
          <li key={person.userId}>
            <label className="flex min-h-8 items-center gap-2 text-sm text-content">
              <input
                type="checkbox"
                checked={ticked.has(person.userId)}
                onChange={(event) => {
                  const next = new Set(ticked);
                  if (event.target.checked) next.add(person.userId);
                  else next.delete(person.userId);
                  onTick(next);
                }}
                className="h-4 w-4 shrink-0 accent-accent"
              />
              {t('boardPeople.keep', { name: person.name })}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

type Open = ResponseOf<(typeof contracts)['boardPeople.wouldLose']>['openToAnyone'];

/** What the board shows outside the workspace: what stays open, and the links that stop. */
function OpenToAnyone({ open }: { open: Open }) {
  const { t, locale } = useT();
  const lines = [
    open.ideaPage ? t('boardPeople.openIdeas') : null,
    open.requestForm ? t('boardPeople.openForm') : null,
    open.sharedDocuments > 0
      ? translatePlural(locale, 'boardPeople.openLinks', open.sharedDocuments)
      : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return (
    <div
      role="note"
      className="rounded-md border border-line bg-surface-deep p-2 text-sm text-content"
    >
      <p className="font-medium">{t('boardPeople.outsideLead')}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Changes({ data }: { data: People }) {
  const { t } = useT();
  const heading = useId();
  if (data.events.length === 0) return null;
  return (
    <section aria-labelledby={heading}>
      <h3 id={heading} className="text-xs font-medium text-faint">
        {t('boardPeople.changes')}
      </h3>
      <ul className="mt-1 space-y-1">
        {data.events.map((event) => (
          <li key={event.id} className="flex justify-between gap-3 text-sm text-muted">
            <span className="min-w-0">
              {t(ACCESS_EVENT_KEYS[event.kind], {
                actor: event.actorName ?? t('boardPeople.someone'),
                person: event.personName ?? t('boardPeople.someone'),
              })}
            </span>
            <span className="shrink-0 text-xs text-faint">{dayOf(event.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Failure({ error }: { error: Error }) {
  const { t } = useT();
  return (
    <div className="w-full">
      <InlineError>
        {error instanceof ApiError ? error.message : t('boardPeople.failed')}
      </InlineError>
    </div>
  );
}
