'use client';

import { IDEA_DETAILS_MAX, IDEA_TITLE_MAX, REQUEST_EMAIL_MAX } from '@robis/shared';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { issueHref } from '../../lib/links.ts';
import { PRIMARY, SMALL, TEXT_FIELD } from './idea-styles.ts';
import {
  type IdeaChange,
  type TeamIdea,
  useForgetIdeaEmail,
  useIdeaChange,
  useIdeas,
} from './use-ideas.ts';

const STATE_WORDS: Record<TeamIdea['state'], MessageKey> = {
  unreviewed: 'ideas.stateUnreviewed',
  public: 'ideas.statePublic',
  hidden: 'ideas.stateHidden',
};

/**
 * The ideas sent through the board's page, for the people who decide its
 * triage: each with its votes, where it stands and the issue it is linked
 * to. Nothing shows on the public page until someone here shows it.
 */
export function IdeaReview({
  workspaceId,
  projectId,
  seesEmail,
}: {
  workspaceId: string;
  projectId: string;
  /** Whether this person may see and remove the addresses people left. */
  seesEmail: boolean;
}) {
  const { t } = useT();
  const ids = useId();
  const list = useIdeas(workspaceId, projectId);
  const ideas = list.data?.pages.flatMap((page) => page.ideas) ?? [];
  return (
    <section aria-labelledby={`${ids}-ideas`} className="space-y-3 border-t border-line pt-3">
      <div>
        <h3 id={`${ids}-ideas`} className="text-sm font-medium text-content">
          {t('ideas.listTitle')}
        </h3>
        <p className="mt-0.5 text-xs text-muted">{t('ideas.listLead')}</p>
      </div>
      {list.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('ideas.unreachable')}
        </p>
      ) : list.isSuccess && ideas.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
          {t('ideas.none')}
        </p>
      ) : (
        <ul className="space-y-2">
          {ideas.map((idea) => (
            <IdeaItem
              key={idea.id}
              idea={idea}
              workspaceId={workspaceId}
              projectId={projectId}
              seesEmail={seesEmail}
            />
          ))}
        </ul>
      )}
      {list.hasNextPage ? (
        <button
          type="button"
          onClick={() => {
            if (!list.isFetchingNextPage) void list.fetchNextPage();
          }}
          aria-disabled={list.isFetchingNextPage || undefined}
          className={SMALL}
        >
          {list.isFetchingNextPage ? t('ideas.loadingOlder') : t('ideas.older')}
        </button>
      ) : null}
      {seesEmail ? <ForgetEmail workspaceId={workspaceId} projectId={projectId} /> : null}
    </section>
  );
}

type Mode = 'read' | 'edit' | 'link' | 'delete';

/** An idea's votes, and those in the last day when there are any, so a rush stands out. */
function VoteCount({ votes, lastDay }: { votes: number; lastDay: number }) {
  const { plural } = useT();
  return (
    <span className="text-xs tabular-nums text-muted">
      {plural('ideas.votes', votes)}
      {lastDay > 0 ? (
        <span className="text-content"> · {plural('ideas.votesLastDay', lastDay)}</span>
      ) : null}
    </span>
  );
}

function IdeaItem({
  idea,
  workspaceId,
  projectId,
  seesEmail,
}: {
  idea: TeamIdea;
  workspaceId: string;
  projectId: string;
  seesEmail: boolean;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>('read');
  const change = useIdeaChange(workspaceId, projectId);
  const apply = (next: IdeaChange) =>
    change.mutate({ ideaId: idea.id, change: next }, { onSuccess: () => setMode('read') });

  return (
    <li className="rounded-lg border border-line bg-surface px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="min-w-0 flex-1 break-words text-sm font-medium text-content">{idea.title}</p>
        <VoteCount votes={idea.votes} lastDay={idea.votesLastDay} />
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span
          className={
            idea.state === 'public'
              ? 'rounded bg-accent-soft/15 px-1 text-content'
              : 'rounded bg-raised px-1'
          }
        >
          {t(STATE_WORDS[idea.state])}
        </span>
        {idea.issue ? (
          <Link
            href={issueHref(workspaceId, idea.issue.id)}
            className="rounded font-mono hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {idea.issue.key}
          </Link>
        ) : (
          <span>{t('ideas.noIssue')}</span>
        )}
        {idea.shipped ? (
          <span className="rounded bg-accent-soft/15 px-1 text-content">{t('ideas.shipped')}</span>
        ) : null}
      </p>
      {idea.details && mode !== 'edit' ? (
        <p className="mt-1.5 line-clamp-3 whitespace-pre-line break-words text-xs leading-relaxed text-muted">
          {idea.details}
        </p>
      ) : null}
      {seesEmail && idea.email ? (
        <p className="mt-1.5 break-all text-xs text-muted">
          {t('ideas.emailLine', { email: idea.email })}
        </p>
      ) : idea.hasEmail ? (
        <p className="mt-1.5 text-xs text-muted">{t('ideas.hasEmail')}</p>
      ) : null}

      {mode === 'edit' ? (
        <EditWords
          idea={idea}
          pending={change.isPending}
          onSave={apply}
          onCancel={() => setMode('read')}
        />
      ) : mode === 'link' ? (
        <LinkIssue
          idea={idea}
          pending={change.isPending}
          onSave={apply}
          onCancel={() => setMode('read')}
        />
      ) : mode === 'delete' ? (
        <fieldset className="mt-2 flex flex-wrap items-center justify-end gap-2">
          <legend className="sr-only">{t('ideas.deleteLegend')}</legend>
          <span className="text-xs text-muted">{t('ideas.deleteAsk')}</span>
          <button type="button" onClick={() => setMode('read')} className={SMALL}>
            {t('ideas.keep')}
          </button>
          <button
            type="button"
            disabled={change.isPending}
            onClick={() => apply({ kind: 'delete' })}
            className={PRIMARY}
          >
            {t('ideas.delete')}
          </button>
        </fieldset>
      ) : (
        <div className="mt-1.5 flex flex-wrap justify-end gap-1">
          <button
            type="button"
            disabled={change.isPending}
            onClick={() =>
              apply({ kind: 'state', state: idea.state === 'public' ? 'hidden' : 'public' })
            }
            className={idea.state === 'public' ? SMALL : PRIMARY}
          >
            {idea.state === 'public' ? t('ideas.hide') : t('ideas.show')}
          </button>
          <button type="button" onClick={() => setMode('edit')} className={SMALL}>
            {t('ideas.edit')}
          </button>
          <button type="button" onClick={() => setMode('link')} className={SMALL}>
            {t('ideas.linkIssue')}
          </button>
          <button type="button" onClick={() => setMode('delete')} className={SMALL}>
            {t('ideas.deleteButton')}
          </button>
        </div>
      )}
      {change.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {change.error instanceof ApiError ? change.error.message : t('ideas.unreachable')}
        </p>
      ) : null}
    </li>
  );
}

function EditWords({
  idea,
  pending,
  onSave,
  onCancel,
}: {
  idea: TeamIdea;
  pending: boolean;
  onSave: (change: IdeaChange) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const ids = useId();
  const [title, setTitle] = useState(idea.title);
  const [details, setDetails] = useState(idea.details);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || pending) return;
    onSave({ kind: 'words', title, details });
  }
  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <div>
        <label htmlFor={`${ids}-title`} className="mb-1 block text-xs text-muted">
          {t('ideas.titleLabel')}
        </label>
        <input
          id={`${ids}-title`}
          value={title}
          maxLength={IDEA_TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
          className={TEXT_FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${ids}-details`} className="mb-1 block text-xs text-muted">
          {t('ideas.detailsLabel')}
        </label>
        <textarea
          id={`${ids}-details`}
          value={details}
          rows={4}
          maxLength={IDEA_DETAILS_MAX}
          aria-describedby={`${ids}-hint`}
          onChange={(event) => setDetails(event.target.value)}
          className={`${TEXT_FIELD} resize-y`}
        />
        <p id={`${ids}-hint`} className="mt-1 text-xs text-faint">
          {t('ideas.wordsHint')}
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={SMALL}>
          {t('ideas.cancel')}
        </button>
        <button type="submit" disabled={pending || !title.trim()} className={PRIMARY}>
          {t('ideas.save')}
        </button>
      </div>
    </form>
  );
}

function LinkIssue({
  idea,
  pending,
  onSave,
  onCancel,
}: {
  idea: TeamIdea;
  pending: boolean;
  onSave: (change: IdeaChange) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const ids = useId();
  const [key, setKey] = useState(idea.issue?.key ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!key.trim() || pending) return;
    onSave({ kind: 'link', issueKey: key.trim() });
  }
  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <div>
        <label htmlFor={`${ids}-key`} className="mb-1 block text-xs text-muted">
          {t('ideas.issueKeyLabel')}
        </label>
        <input
          id={`${ids}-key`}
          value={key}
          maxLength={30}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${ids}-key-hint`}
          onChange={(event) => setKey(event.target.value)}
          className={`${TEXT_FIELD} font-mono`}
        />
        <p id={`${ids}-key-hint`} className="mt-1 text-xs text-faint">
          {t('ideas.issueKeyHint')}
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {idea.issue ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => onSave({ kind: 'link', issueKey: null })}
            className={SMALL}
          >
            {t('ideas.unlink')}
          </button>
        ) : null}
        <button type="button" onClick={onCancel} className={SMALL}>
          {t('ideas.cancel')}
        </button>
        <button type="submit" disabled={pending || !key.trim()} className={PRIMARY}>
          {t('ideas.link')}
        </button>
      </div>
    </form>
  );
}

/** For someone who asks: their address taken off every idea in the workspace, the ideas kept. */
function ForgetEmail({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t, plural } = useT();
  const ids = useId();
  const [email, setEmail] = useState('');
  const [said, setSaid] = useState('');
  const forget = useForgetIdeaEmail(workspaceId, projectId);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || forget.isPending) return;
    setSaid('');
    forget.mutate(email.trim(), {
      onSuccess: (answer) => {
        setSaid(plural('ideas.forgotten', answer.cleared));
        setEmail('');
      },
    });
  }
  return (
    <form onSubmit={submit} className="space-y-2 border-t border-line pt-3">
      <label htmlFor={`${ids}-email`} className="block text-xs font-medium text-content">
        {t('ideas.forgetTitle')}
      </label>
      <p id={`${ids}-hint`} className="text-xs text-muted">
        {t('ideas.forgetLead')}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          id={`${ids}-email`}
          type="email"
          value={email}
          maxLength={REQUEST_EMAIL_MAX}
          autoComplete="off"
          aria-describedby={`${ids}-hint`}
          onChange={(event) => setEmail(event.target.value)}
          className={`${TEXT_FIELD} min-w-0 flex-1`}
        />
        <button type="submit" disabled={forget.isPending || !email.trim()} className={PRIMARY}>
          {t('ideas.forget')}
        </button>
      </div>
      <p role="status" className="min-h-4 text-xs text-muted">
        {forget.isError
          ? forget.error instanceof ApiError
            ? forget.error.message
            : t('ideas.unreachable')
          : said}
      </p>
    </form>
  );
}
