'use client';

import {
  can,
  cleanPublicText,
  contracts,
  PUBLIC_NOTES_MAX,
  PUBLIC_TITLE_MAX,
  type Role,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { draftProblem, noteBlocks } from '../release-notes/note-blocks.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const PRIMARY =
  'whitespace-nowrap rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';
const QUIET =
  'min-h-6 whitespace-nowrap rounded-md px-2 py-1 text-xs text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/** How long Copied shows before Copy comes back. */
const COPIED_MS = 2000;

const publicationKey = (workspaceId: string, releaseId: string) => [
  'release-publication',
  workspaceId,
  releaseId,
];

/**
 * A shipped release's public page: its address to copy, and for an admin,
 * the words to publish, change or take down. What goes public starts as the
 * done issues' titles alone and is shown as the page will show it before
 * anything is published.
 */
export function PublishPanel({
  workspaceId,
  releaseId,
  role,
}: {
  workspaceId: string;
  releaseId: string;
  role: Role | undefined;
}) {
  const key = publicationKey(workspaceId, releaseId);
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['releases.publication'], { params: { workspaceId, releaseId } }),
  });
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // A form or a question closing leaves focus on the section, not lost to the page.
  const backToSection = () => requestAnimationFrame(() => heading.current?.focus());
  const canPublish = role !== undefined && can(role, 'release:publish');
  const settled = () => queryClient.invalidateQueries({ queryKey: key });
  const takeDown = useMutation({
    mutationFn: () => call(contracts['releases.unpublish'], { params: { workspaceId, releaseId } }),
    onSettled: settled,
    onSuccess: backToSection,
  });

  if (!state.data) return null;
  const { publication, draft } = state.data;
  if (!publication && !canPublish) return null;

  return (
    <section
      aria-label="Public page"
      className="space-y-2 rounded-lg border border-line/60 bg-surface/60 px-3 py-2"
    >
      <h3 ref={heading} tabIndex={-1} className="text-xs font-medium text-content outline-none">
        Public page
      </h3>
      {editing ? (
        <PublishForm
          workspaceId={workspaceId}
          releaseId={releaseId}
          start={publication ?? draft}
          republishing={Boolean(publication)}
          onDone={(published) => {
            setEditing(false);
            if (published) void settled();
            backToSection();
          }}
        />
      ) : publication ? (
        <Published
          path={publication.path}
          canPublish={canPublish}
          onEdit={() => setEditing(true)}
          onTakeDown={() => takeDown.mutate()}
          busy={takeDown.isPending}
          onBack={backToSection}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-xs text-muted">
            Not public. Publish its notes on a page anyone with the address can read, without an
            account.
          </p>
          <button type="button" onClick={() => setEditing(true)} className={PRIMARY}>
            Publish notes…
          </button>
        </div>
      )}
      {takeDown.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(takeDown.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}

/** Live: the address to share, and for an admin, change or take down (asked twice). */
function Published({
  path,
  canPublish,
  onEdit,
  onTakeDown,
  busy,
  onBack,
}: {
  path: string;
  canPublish: boolean;
  onEdit: () => void;
  onTakeDown: () => void;
  busy: boolean;
  onBack: () => void;
}) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copy !== 'copied') return;
    const reset = setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => clearTimeout(reset);
  }, [copy]);
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  const address = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs text-muted">
        Anyone with this address can read the page. It is not listed anywhere.
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          readOnly
          value={address}
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          className={`${FIELD} min-w-0 flex-1 font-mono text-xs`}
        />
        <button
          type="button"
          className={QUIET}
          aria-label="Copy the address"
          onClick={() =>
            navigator.clipboard.writeText(address).then(
              () => setCopy('copied'),
              () => setCopy('failed'),
            )
          }
        >
          {copy === 'copied' ? 'Copied' : 'Copy'}
        </button>
        <a href={path} target="_blank" rel="noreferrer" className={QUIET}>
          Open
        </a>
      </div>
      <p role="status" className="min-h-4 text-xs text-muted">
        {copy === 'copied' ? 'Address copied.' : ''}
        {copy === 'failed' ? 'Could not copy. Select the address to copy it.' : ''}
      </p>
      {canPublish ? (
        asking ? (
          <fieldset className="flex flex-wrap items-center justify-end gap-2">
            <legend className="sr-only">Take the page down</legend>
            <span className="text-xs text-muted">
              Take it down? The address stops working at once.
            </span>
            <button
              ref={keep}
              type="button"
              onClick={() => {
                setAsking(false);
                onBack();
              }}
              className={QUIET}
            >
              Keep it up
            </button>
            <button type="button" disabled={busy} onClick={onTakeDown} className={PRIMARY}>
              Take it down
            </button>
          </fieldset>
        ) : (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onEdit} className={QUIET}>
              Edit
            </button>
            <button type="button" onClick={() => setAsking(true)} className={QUIET}>
              Take down…
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}

/** The words to publish, shown as the page will show them, then published on a second press. */
function PublishForm({
  workspaceId,
  releaseId,
  start,
  republishing,
  onDone,
}: {
  workspaceId: string;
  releaseId: string;
  start: { title: string; notes: string };
  republishing: boolean;
  /** Closed: true once published, false when left without publishing. */
  onDone: (published: boolean) => void;
}) {
  const [title, setTitle] = useState(start.title);
  const [notes, setNotes] = useState(start.notes);
  const [sure, setSure] = useState(false);
  const ids = useId();
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const problem = draftProblem(title, notes);
  const publish = useMutation({
    mutationFn: () =>
      call(contracts['releases.publish'], {
        params: { workspaceId, releaseId },
        body: { title, notes },
      }),
    onSuccess: () => onDone(true),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (problem || publish.isPending) return;
    if (!sure && !republishing) {
      setSure(true);
      return;
    }
    publish.mutate();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-xs text-muted">
        Anyone with the address will read exactly this. Leave out people’s names and anything
        private; web addresses are not allowed.
      </p>
      <label htmlFor={`${ids}-title`} className="block text-xs text-muted">
        Title
        <input
          id={`${ids}-title`}
          ref={first}
          value={title}
          maxLength={PUBLIC_TITLE_MAX}
          onChange={(event) => {
            setTitle(event.target.value);
            setSure(false);
          }}
          className={`${FIELD} mt-1`}
        />
      </label>
      <label htmlFor={`${ids}-notes`} className="block text-xs text-muted">
        Notes, plain text. Lines starting “- ” become a list.
        <textarea
          id={`${ids}-notes`}
          rows={6}
          value={notes}
          maxLength={PUBLIC_NOTES_MAX}
          onChange={(event) => {
            setNotes(event.target.value);
            setSure(false);
          }}
          className={`${FIELD} mt-1 resize-y font-mono text-xs`}
        />
      </label>
      <Preview title={title} notes={notes} />
      <p aria-live="polite" className="min-h-4 text-xs text-danger-soft">
        {problem ?? (publish.isError ? (publish.error as Error).message : '')}
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span aria-live="polite" className="text-xs text-muted">
          {sure ? 'Publish it for anyone with the address? Press again to publish.' : ''}
        </span>
        <button type="button" onClick={() => onDone(false)} className={QUIET}>
          Not now
        </button>
        <button type="submit" disabled={Boolean(problem) || publish.isPending} className={PRIMARY}>
          {publish.isPending
            ? 'Publishing…'
            : republishing
              ? 'Save changes'
              : sure
                ? 'Publish now'
                : 'Publish…'}
        </button>
      </div>
    </form>
  );
}

/** The page as it will read, small. */
function Preview({ title, notes }: { title: string; notes: string }) {
  const blocks = noteBlocks(cleanPublicText(notes));
  return (
    <figure className="rounded-lg border border-dashed border-line/80 px-3 py-2">
      <figcaption className="text-xs text-faint">Preview</figcaption>
      <p className="mt-1 text-sm font-semibold text-content">
        {cleanPublicText(title) || 'Untitled'}
      </p>
      <div className="mt-1 space-y-1 text-xs text-content">
        {blocks.map((block, at) =>
          block.kind === 'list' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: preview blocks have no ids.
            <ul key={at} className="list-disc pl-4">
              {block.items.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: preview items have no ids.
                <li key={i}>{item}</li>
              ))}
            </ul>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: preview blocks have no ids.
            <p key={at} className="whitespace-pre-line">
              {block.text}
            </p>
          ),
        )}
      </div>
    </figure>
  );
}
