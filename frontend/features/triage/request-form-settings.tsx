'use client';

import { can, REQUEST_FORM_INTRO_MAX, REQUEST_FORM_TITLE_MAX, type Role } from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError } from '../../lib/api.ts';
import { type RequestFormState, useRequestForm, useRequestFormChange } from './use-request-form.ts';

const SMALL =
  'min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';
const PRIMARY =
  'rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';
const INPUT =
  'block w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * The board's public request form, for admins: a line saying whether it is
 * on, opened to turn it on or off, copy its link, word it, or take a new
 * link. Requests sent through it wait in this inbox.
 */
export function RequestFormSettings({
  workspaceId,
  projectId,
  role,
}: {
  workspaceId: string;
  projectId: string;
  role: Role | undefined;
}) {
  // The form speaks for the workspace to anyone with its link: admins set it up.
  if (!role || !can(role, 'workspace:update')) return null;
  return <FormLine workspaceId={workspaceId} projectId={projectId} />;
}

function FormLine({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const [open, setOpen] = useState(false);
  const state = useRequestForm(workspaceId, projectId);
  const form = state.data?.form ?? null;
  const on = form?.enabled === true;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{on ? 'Request form: on' : 'Request form: off'}</span>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={SMALL}>
        {open ? 'Close' : on ? 'Manage' : 'Set up'}
      </button>
      {open && state.data ? (
        <FormPanel workspaceId={workspaceId} projectId={projectId} form={form} />
      ) : null}
    </div>
  );
}

function FormPanel({
  workspaceId,
  projectId,
  form,
}: {
  workspaceId: string;
  projectId: string;
  form: RequestFormState;
}) {
  const ids = useId();
  const change = useRequestFormChange(workspaceId, projectId);
  const on = form?.enabled === true;
  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className="basis-full space-y-3 rounded-md border border-line bg-raised px-3 py-3"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={`${ids}-heading`} className="text-sm font-medium text-content">
            Request form
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            A page where people without an account can send this board a request. Each one waits
            here in triage. Only people you share the link with can find it.
          </p>
        </div>
        <Switch
          checked={on}
          disabled={change.isPending}
          labelledBy={`${ids}-heading`}
          onChange={(next) => change.mutate({ kind: next ? 'enable' : 'disable' })}
        />
      </div>
      {form && !on ? (
        <p className="text-xs text-muted">
          Off. Its link shows a page that isn’t there. Turning it back on brings the same link back.
        </p>
      ) : null}
      {form && on ? (
        <>
          <LinkRow path={form.path} />
          <Wording form={form} change={change} />
          <NewLink change={change} />
        </>
      ) : null}
      {change.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {failureOf(change.error)}
        </p>
      ) : null}
    </section>
  );
}

/** The link to share, and a button that copies it. */
function LinkRow({ path }: { path: string }) {
  const ids = useId();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  // The origin is only known in the browser; the first paint shows the path.
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const link = `${origin}${path}`;
  return (
    <div>
      <label htmlFor={`${ids}-link`} className="mb-1 block text-xs text-muted">
        Link to share
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${ids}-link`}
          readOnly
          value={link}
          onFocus={(event) => event.target.select()}
          className={`${INPUT} min-w-0 flex-1 font-mono text-xs`}
        />
        <button
          type="button"
          className={PRIMARY}
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => setCopied('yes'),
              () => setCopied('no'),
            )
          }
        >
          Copy link
        </button>
        <a href={path} target="_blank" rel="noreferrer" className={SMALL}>
          Open it
        </a>
      </div>
      <p role="status" className="mt-1 min-h-4 text-xs text-muted">
        {copied === 'yes'
          ? 'Copied.'
          : copied === 'no'
            ? 'Couldn’t copy. Select the link and copy it yourself.'
            : ''}
      </p>
    </div>
  );
}

/** The form's heading and the few lines above it, as people will read them. */
function Wording({
  form,
  change,
}: {
  form: NonNullable<RequestFormState>;
  change: ReturnType<typeof useRequestFormChange>;
}) {
  const ids = useId();
  const [title, setTitle] = useState(form.title);
  const [intro, setIntro] = useState(form.intro);
  const [saved, setSaved] = useState(false);
  const changed = title !== form.title || intro !== form.intro;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed || change.isPending) return;
    change.mutate(
      { kind: 'words', title, intro },
      {
        // As the server keeps them: trimmed, hidden characters gone.
        onSuccess: (answer) => {
          setTitle(answer.form.title);
          setIntro(answer.form.intro);
          setSaved(true);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div>
        <label htmlFor={`${ids}-title`} className="mb-1 block text-xs text-muted">
          Title
        </label>
        <input
          id={`${ids}-title`}
          value={title}
          maxLength={REQUEST_FORM_TITLE_MAX}
          onChange={(event) => {
            setTitle(event.target.value);
            setSaved(false);
          }}
          className={INPUT}
        />
      </div>
      <div>
        <label htmlFor={`${ids}-intro`} className="mb-1 block text-xs text-muted">
          A few words above the form (optional)
        </label>
        <textarea
          id={`${ids}-intro`}
          value={intro}
          rows={3}
          maxLength={REQUEST_FORM_INTRO_MAX}
          aria-describedby={`${ids}-intro-hint`}
          onChange={(event) => {
            setIntro(event.target.value);
            setSaved(false);
          }}
          className={`${INPUT} resize-y`}
        />
        <p id={`${ids}-intro-hint`} className="mt-1 text-xs text-faint">
          Plain text. Web and email addresses aren’t allowed, so the page can’t be used to send
          people elsewhere.
        </p>
      </div>
      <div className="flex items-center justify-end gap-3">
        <span role="status" className="text-xs text-muted">
          {saved && !changed ? 'Saved.' : ''}
        </span>
        <button type="submit" disabled={!changed || change.isPending} className={PRIMARY}>
          Save
        </button>
      </div>
    </form>
  );
}

/** A new link, asked twice: the old one stops working for everyone who has it. */
function NewLink({ change }: { change: ReturnType<typeof useRequestFormChange> }) {
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <div className="flex justify-end">
        <button type="button" onClick={() => setAsking(true)} className={SMALL}>
          New link…
        </button>
      </div>
    );
  }
  return (
    <fieldset className="flex flex-wrap items-center justify-end gap-2">
      <legend className="sr-only">Make a new link</legend>
      <span className="text-xs text-muted">
        Make a new link? The old one stops working at once, so anyone who has it can’t send requests
        any more.
      </span>
      <button ref={keep} type="button" onClick={() => setAsking(false)} className={SMALL}>
        Keep this link
      </button>
      <button
        type="button"
        disabled={change.isPending}
        onClick={() => change.mutate({ kind: 'rotate' }, { onSettled: () => setAsking(false) })}
        className={PRIMARY}
      >
        Make a new link
      </button>
    </fieldset>
  );
}

/** The server's reason, or a plain one when it could not be reached. */
function failureOf(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Could not reach Robis. Check your connection and try again.';
}
