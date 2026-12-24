'use client';

import { can, contracts, isClosed, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { WordedDate } from '../../components/ui/worded-date.tsx';
import { call } from '../../lib/api.ts';
import { dayLine } from '../../lib/i18n/format.ts';
import { boardHref, issueHref } from '../../lib/links.ts';
import { useMyId } from '../../lib/use-people.ts';
import { ChangelogSwitch } from './changelog-switch.tsx';
import { PublishPanel } from './publish-panel.tsx';
import { ReleaseForecast } from './release-forecast.tsx';
import { type Release, releasesKey, useReleases } from './use-releases.ts';

/** What an empty day field says: the day is a hope, and can be left out. */
const AIM_WORDS = 'Aim for a day';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** "Aimed at Tue 15 Dec", "Shipped Tue 15 Dec", or "No day set". */
function whenLine(release: Release): string {
  if (release.shippedAt) return `Shipped ${dayLine(release.shippedAt.slice(0, 10))}`;
  return release.targetOn ? `Aimed at ${dayLine(release.targetOn)}` : 'No day set';
}

/**
 * Releases: versions of the work gathered from every board. Each shows
 * how much of it is done; opened, its issues by board, and Ship it, which
 * stamps it and writes its notes from what was done.
 */
export function ReleasesView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const releases = useReleases(workspaceId);
  const [opened, setOpened] = useState<string | null>(null);
  const canPlan = Boolean(role) && can(role!, 'issue:update');
  const list = releases.data?.releases ?? [];

  return (
    <div className="space-y-6">
      <ChangelogSwitch workspaceId={workspaceId} role={role} />
      {canPlan ? <NewRelease workspaceId={workspaceId} /> : null}
      {releases.isSuccess && list.length === 0 ? (
        <p className="text-sm text-faint">
          No releases yet. Plan one, then put issues from any board in it from the issue’s Release
          field.
        </p>
      ) : null}
      <ul className="space-y-2">
        {list.map((release) => (
          <li key={release.id} className="rounded-xl border border-line/70 bg-raised shadow-card">
            <ReleaseRow
              release={release}
              open={opened === release.id}
              onToggle={() => setOpened(opened === release.id ? null : release.id)}
            />
            {opened === release.id ? (
              <ReleaseDetail workspaceId={workspaceId} release={release} role={role} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReleaseRow({
  release,
  open,
  onToggle,
}: {
  release: Release;
  open: boolean;
  onToggle: () => void;
}) {
  const counted = release.total - release.canceled;
  const share = counted > 0 ? Math.round((release.done / counted) * 100) : 0;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="block w-full rounded-lg px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-content">{release.name}</span>
        <span className="text-xs tabular-nums text-faint">
          {whenLine(release)} · {release.done} of {counted} done
        </span>
      </span>
      <span aria-hidden="true" className="mt-2 block h-1 rounded-full bg-surface">
        <span
          className={`block h-full rounded-full ${release.shippedAt ? 'bg-muted' : 'bg-accent'}`}
          style={{ width: `${share}%` }}
        />
      </span>
    </button>
  );
}

function ReleaseIssues({
  workspaceId,
  releaseId,
  issues,
}: {
  workspaceId: string;
  releaseId: string;
  issues: readonly {
    id: string;
    key: string;
    title: string;
    status: string;
    projectId: string;
    projectName: string;
  }[];
}) {
  return (
    <ul className="space-y-1">
      {issues.map((issue) => (
        <li key={issue.id} className="flex items-baseline gap-2 text-sm">
          <Link
            href={issueHref(workspaceId, issue.id)}
            className={`min-w-0 truncate hover:underline ${
              isClosed(issue.status) ? 'text-faint line-through' : 'text-content'
            }`}
          >
            <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
            {issue.title}
          </Link>
          <Link
            href={boardHref(workspaceId, issue.projectId, { filter: { releaseId } })}
            className="ml-auto shrink-0 text-[11px] text-faint hover:text-content hover:underline"
          >
            {issue.projectName}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ReleaseDetail({
  workspaceId,
  release,
  role,
}: {
  workspaceId: string;
  release: Release;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const me = useMyId();
  const detail = useQuery({
    queryKey: ['release', workspaceId, release.id],
    queryFn: () =>
      call(contracts['releases.get'], { params: { workspaceId, releaseId: release.id } }),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: releasesKey(workspaceId) });
  const ship = useMutation({
    mutationFn: () =>
      call(contracts['releases.ship'], {
        params: { workspaceId, releaseId: release.id },
        body: {},
      }),
    onSuccess: refresh,
  });
  const takeAway = useMutation({
    mutationFn: () =>
      call(contracts['releases.remove'], { params: { workspaceId, releaseId: release.id } }),
    onSuccess: refresh,
  });
  const canShip = Boolean(role) && can(role!, 'issue:update') && !release.shippedAt;
  const mayTakeAway = Boolean(role) && (can(role!, 'project:delete') || release.createdBy === me);
  const issues = detail.data?.issues ?? [];
  const failed = ship.error ?? takeAway.error;
  const open = release.total - release.done - release.canceled;

  return (
    <div className="space-y-3 border-t border-line/60 px-4 py-3">
      {issues.length > 0 ? (
        <ReleaseIssues workspaceId={workspaceId} releaseId={release.id} issues={issues} />
      ) : null}
      {detail.isSuccess && issues.length === 0 ? (
        <p className="text-xs text-faint">Nothing in it yet.</p>
      ) : null}
      {release.shippedAt ? null : (
        <ReleaseForecast workspaceId={workspaceId} releaseId={release.id} open={open} />
      )}
      {release.notes ? <ReleaseNotes notes={release.notes} /> : null}
      {release.shippedAt ? (
        <PublishPanel workspaceId={workspaceId} releaseId={release.id} role={role} />
      ) : null}
      {canShip ? <EditRelease workspaceId={workspaceId} release={release} /> : null}
      <div className="flex items-center justify-end gap-2">
        {failed ? (
          <p role="alert" className="mr-auto text-xs text-danger-soft">
            {(failed as Error).message}
          </p>
        ) : null}
        <DeleteButton
          name={release.name}
          kind="release"
          cascade={
            release.notes
              ? 'Its issues stay where they are, in no release. Its release notes, and any public page of them, go with it.'
              : 'Its issues stay where they are, in no release.'
          }
          allowed={mayTakeAway}
          onConfirm={async () => {
            await takeAway.mutateAsync();
          }}
        />
        {canShip ? (
          <ShipButton name={release.name} onShip={() => ship.mutate()} busy={ship.isPending} />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Ship it, asked twice: shipping happens once and cannot be undone, so the
 * first press says what it will do and the second does it.
 */
function ShipButton({ name, onShip, busy }: { name: string; onShip: () => void; busy: boolean }) {
  const [asking, setAsking] = useState(false);
  const notYet = useRef<HTMLButtonElement>(null);
  // The question replaces the button: focus goes to its safe answer, as a dialog's would.
  useEffect(() => {
    if (asking) notYet.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover"
      >
        Ship it
      </button>
    );
  }
  return (
    <fieldset className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      <legend className="sr-only">Ship {name}</legend>
      <span aria-live="polite" className="min-w-0 flex-1 basis-60 text-right text-xs text-muted">
        Ship {name} now? Its notes are written and it takes no more issues.
      </span>
      <span className="flex shrink-0 gap-2">
        <button
          ref={notYet}
          type="button"
          onClick={() => setAsking(false)}
          className="whitespace-nowrap rounded-md px-2 py-1 text-xs text-faint hover:text-content"
        >
          Not yet
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onShip}
          className="whitespace-nowrap rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          Ship now
        </button>
      </span>
    </fieldset>
  );
}

/** Rename a release still to ship, or move or clear its day. */
function EditRelease({ workspaceId, release }: { workspaceId: string; release: Release }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(release.name);
  const [targetOn, setTargetOn] = useState(release.targetOn ?? '');
  const save = useMutation({
    mutationFn: () =>
      call(contracts['releases.update'], {
        params: { workspaceId, releaseId: release.id },
        body: { name: name.trim(), targetOn: targetOn || null },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: releasesKey(workspaceId) });
      setEditing(false);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) save.mutate();
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setName(release.name);
          setTargetOn(release.targetOn ?? '');
          setEditing(true);
        }}
        className="rounded px-1 text-xs text-muted hover:text-content"
      >
        Rename or move its day
      </button>
    );
  }
  return (
    <form
      onSubmit={submit}
      aria-label={`Change ${release.name}`}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Release name"
        name="release-name"
        autoComplete="off"
        maxLength={80}
        // A row of its own on a phone, rather than squeezed beside the date.
        className={`${FIELD} min-w-0 basis-full sm:basis-0 sm:flex-1`}
      />
      <WordedDate
        box="flex-1 sm:flex-none"
        value={targetOn}
        words={AIM_WORDS}
        onChange={(event) => setTargetOn(event.target.value)}
        aria-label="Aimed at"
        className={FIELD}
      />
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="text-xs text-faint hover:text-content"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={!name.trim() || save.isPending}
        className="whitespace-nowrap rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
      >
        Save
      </button>
      {save.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}

function ReleaseNotes({ notes }: { notes: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section
      aria-label="Release notes"
      className="rounded-lg border border-line/60 bg-surface/60 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-content">Release notes</h2>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(notes).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
          className="rounded px-1.5 text-[11px] text-muted hover:text-content"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs text-muted">
        {notes}
      </pre>
    </section>
  );
}

function NewRelease({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [targetOn, setTargetOn] = useState('');
  const plan = useMutation({
    mutationFn: () =>
      call(contracts['releases.create'], {
        params: { workspaceId },
        body: {
          name: name.trim(),
          targetOn: targetOn || null,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    onSuccess: () => {
      setName('');
      setTargetOn('');
      return queryClient.invalidateQueries({ queryKey: releasesKey(workspaceId) });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) plan.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Plan a release"
      className="flex flex-wrap items-center gap-2"
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Release name"
        name="release-name"
        autoComplete="off"
        placeholder="Version 2.0"
        maxLength={80}
        // A row of its own on a phone, rather than squeezed beside the date.
        // One height for the three, since a date field sets its own otherwise.
        className={`${FIELD} h-9 min-w-0 basis-full sm:basis-0 sm:flex-1`}
      />
      <WordedDate
        box="flex-1 sm:flex-none"
        value={targetOn}
        words={AIM_WORDS}
        onChange={(event) => setTargetOn(event.target.value)}
        aria-label="Aimed at"
        className={`${FIELD} h-9`}
      />
      <button
        type="submit"
        disabled={!name.trim() || plan.isPending}
        className="h-9 whitespace-nowrap rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
      >
        Plan release
      </button>
      {plan.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(plan.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
