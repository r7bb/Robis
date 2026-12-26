'use client';

import { CaretUpIcon, CheckIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { AUTH_LINK, AuthButton, AuthError, AuthField } from '../../components/auth-shell.tsx';
import { Logo } from '../../components/brand/logo.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { PublicIdeas } from '../../lib/server-api.ts';
import {
  type IdeaErrors,
  type IdeaFields,
  ideaBody,
  ideaFailure,
  ideaFieldErrors,
  storedVoter,
  VOTED_KEY,
  VOTER_KEY,
  votedIds,
  voterTokenFrom,
  withVote,
} from './idea-checks.ts';

type Idea = PublicIdeas['ideas'][number];

const EMPTY: IdeaFields = { title: '', details: '', email: '' };

/**
 * A board's feedback page, as anyone with its link sees it: the ideas the
 * team chose to show, the most wanted first, each with a vote button, and a
 * form to post a new one. Everything shown is plain text. A new idea waits
 * for the team and is not shown here until they say so; the page says that
 * plainly once it is sent.
 */
export function PublicIdeasPage({
  page,
  token,
  startedAt,
}: {
  page: PublicIdeas;
  token: string;
  /** When the server made the page, so the time taken is read on one clock. */
  startedAt: number;
}) {
  const { t } = useT();
  return (
    <main data-paper="" className={`min-h-[100dvh] bg-surface text-content ${GeistSans.className}`}>
      <div className="mx-auto w-full max-w-2xl px-5 py-[clamp(2.5rem,8vh,5rem)] sm:px-8">
        <Link
          href="/"
          className="inline-flex rounded text-content transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Logo wordClassName="text-base" />
        </Link>

        <p className="mt-12 text-sm text-muted">
          {page.workspaceName} · {page.projectName}
        </p>
        <h1 className="mt-2 text-balance break-words text-[clamp(1.75rem,4.5vw,2.5rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-content">
          {t('ideasPage.heading')}
        </h1>
        <p className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-muted">
          {t('ideasPage.lead')}
        </p>

        <IdeaList ideas={page.ideas} token={token} />
        <PostIdea token={token} startedAt={startedAt} />

        <p className="mt-16 border-t border-line pt-5 text-xs leading-relaxed text-faint">
          {t('ideasPage.footer', { workspace: page.workspaceName })}{' '}
          <Link href="/privacy" className={AUTH_LINK}>
            {t('ideasPage.privacy')}
          </Link>
        </p>
      </div>
    </main>
  );
}

/** This browser's voting token and the ideas it voted for, kept in this browser only. */
function useVotes() {
  const [voter, setVoter] = useState<string | null>(null);
  const [voted, setVoted] = useState<string[]>([]);

  useEffect(() => {
    let token: string | null = null;
    try {
      token = storedVoter(window.localStorage.getItem(VOTER_KEY));
      setVoted(votedIds(window.localStorage.getItem(VOTED_KEY)));
    } catch {
      // Storage refused (a private window, say): votes still count, for this visit.
    }
    if (!token) {
      token = voterTokenFrom(crypto.getRandomValues(new Uint8Array(32)));
      try {
        window.localStorage.setItem(VOTER_KEY, token);
      } catch {
        // As above.
      }
    }
    setVoter(token);
  }, []);

  const remember = useCallback((ideaId: string, on: boolean) => {
    setVoted((before) => {
      const next = withVote(before, ideaId, on);
      try {
        window.localStorage.setItem(VOTED_KEY, JSON.stringify(next));
      } catch {
        // As above.
      }
      return next;
    });
  }, []);

  return { voter, voted, remember };
}

function IdeaList({ ideas, token }: { ideas: readonly Idea[]; token: string }) {
  const { t } = useT();
  const votes = useVotes();
  const [said, setSaid] = useState('');
  if (ideas.length === 0) {
    return (
      <p className="mt-10 rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
        {t('ideasPage.empty')}
      </p>
    );
  }
  return (
    <section aria-labelledby="ideas-list" className="mt-10">
      <h2 id="ideas-list" className="sr-only">
        {t('ideasPage.listHeading')}
      </h2>
      <ol className="space-y-3">
        {ideas.map((idea) => (
          <IdeaRow
            key={idea.id}
            idea={idea}
            token={token}
            voter={votes.voter}
            voted={votes.voted.includes(idea.id)}
            onVoted={votes.remember}
            onSay={setSaid}
          />
        ))}
      </ol>
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-soft">
        {said}
      </p>
    </section>
  );
}

function IdeaRow({
  idea,
  token,
  voter,
  voted,
  onVoted,
  onSay,
}: {
  idea: Idea;
  token: string;
  voter: string | null;
  voted: boolean;
  onVoted: (ideaId: string, on: boolean) => void;
  onSay: (text: string) => void;
}) {
  const { t, plural } = useT();
  const [count, setCount] = useState(idea.votes);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!voter || busy) return;
    const want = !voted;
    setBusy(true);
    onSay('');
    // Shown at once, put back if the vote did not go.
    setCount((n) => n + (want ? 1 : -1));
    onVoted(idea.id, want);
    try {
      const answer = await call(contracts['ideas.vote'], {
        params: { token, ideaId: idea.id },
        body: { voter, vote: want },
      });
      setCount(answer.votes);
    } catch (cause) {
      setCount((n) => n - (want ? 1 : -1));
      onVoted(idea.id, !want);
      onSay(t(ideaFailure(cause instanceof ApiError ? cause.status : null)));
    } finally {
      setBusy(false);
    }
  }

  const label = t(voted ? 'ideasPage.unvote' : 'ideasPage.vote', {
    title: idea.title,
    votes: plural('ideasPage.votes', count),
  });
  return (
    <li className="flex gap-4 rounded-xl border border-line bg-raised p-4 shadow-card sm:p-5">
      <button
        type="button"
        aria-pressed={voted}
        aria-label={label}
        title={label}
        disabled={!voter || busy}
        onClick={toggle}
        className={[
          'flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-lg border text-sm font-semibold tabular-nums',
          'motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
          'disabled:cursor-default',
          voted
            ? 'border-accent bg-accent text-accent-contrast'
            : 'border-line bg-surface text-content hover:border-content/40',
        ].join(' ')}
      >
        <CaretUpIcon aria-hidden="true" weight="bold" className="size-4" />
        <span>{count}</span>
      </button>
      <div className="min-w-0 flex-1">
        <h3 className="text-balance break-words text-base font-semibold leading-snug text-content">
          {idea.title}
        </h3>
        {idea.shipped ? (
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-accent-soft/15 px-1.5 py-0.5 text-xs font-medium text-content">
            <CheckIcon aria-hidden="true" weight="bold" className="size-3" />
            {t('ideasPage.shipped')}
          </p>
        ) : null}
        {idea.details ? (
          <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-muted">
            {idea.details}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function PostIdea({ token, startedAt }: { token: string; startedAt: number }) {
  const { t } = useT();
  const ids = useId();
  const [fields, setFields] = useState<IdeaFields>(EMPTY);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<IdeaErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const set = (key: keyof IdeaFields) => (value: string) => {
    setFields((before) => ({ ...before, [key]: value }));
    if (errors[key]) setErrors((before) => ({ ...before, [key]: undefined }));
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setFailure(null);
    const found = ideaFieldErrors(fields);
    setErrors(found);
    const first = (['title', 'details', 'email'] as const).find((key) => found[key]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`#${CSS.escape(`${ids}-${first}`)}`)?.focus();
      return;
    }
    setSending(true);
    try {
      await call(contracts['ideas.post'], {
        params: { token },
        body: ideaBody(fields, { website, startedAt }),
      });
      setFields(EMPTY);
      setSent(true);
      requestAnimationFrame(() => heading.current?.focus());
    } catch (cause) {
      setFailure(t(ideaFailure(cause instanceof ApiError ? cause.status : null)));
    } finally {
      setSending(false);
    }
  }

  const error = (key: keyof IdeaFields) => (errors[key] ? t(errors[key]) : undefined);

  return (
    <section aria-labelledby={`${ids}-heading`} className="mt-14 border-t border-line pt-10">
      <h2
        id={`${ids}-heading`}
        ref={heading}
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight text-content outline-none"
      >
        {sent ? t('ideasPage.sentHeading') : t('ideasPage.postHeading')}
      </h2>
      {sent ? (
        <div role="status" className="mt-3 space-y-4">
          <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
            {t('ideasPage.sentNote')}
          </p>
          <button type="button" onClick={() => setSent(false)} className={`${AUTH_LINK} text-sm`}>
            {t('ideasPage.another')}
          </button>
        </div>
      ) : (
        <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          <AuthField
            id={`${ids}-title`}
            label={t('ideasPage.titleLabel')}
            value={fields.title}
            onChange={set('title')}
            autoComplete="off"
            hint={t('ideasPage.titleHint')}
            error={error('title')}
            required
          />
          <div>
            <label htmlFor={`${ids}-details`} className="mb-1 block text-xs font-medium text-muted">
              {t('ideasPage.detailsLabel')}
            </label>
            <textarea
              id={`${ids}-details`}
              value={fields.details}
              onChange={(event) => set('details')(event.target.value)}
              rows={5}
              aria-invalid={errors.details ? true : undefined}
              aria-describedby={errors.details ? `${ids}-details-error` : undefined}
              className={[
                'block w-full resize-y rounded-md border bg-raised px-3 py-2 text-sm leading-relaxed text-content',
                'outline-none transition focus-visible:ring-2 focus-visible:ring-accent/60',
                errors.details ? 'border-danger' : 'border-line focus-visible:border-accent',
              ].join(' ')}
            />
            {errors.details ? (
              <p id={`${ids}-details-error`} className="mt-1 text-xs text-danger-soft">
                {t(errors.details)}
              </p>
            ) : null}
          </div>
          <AuthField
            id={`${ids}-email`}
            label={t('ideasPage.emailLabel')}
            type="email"
            value={fields.email}
            onChange={set('email')}
            autoComplete="email"
            hint={t('ideasPage.emailHint')}
            error={error('email')}
          />
          {/* Hidden from people and from screen readers; a script that fills
              every field fills this one too, and its idea is quietly dropped. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor={`${ids}-website`}>Website</label>
            <input
              id={`${ids}-website`}
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </div>
          {failure ? <AuthError message={failure} /> : null}
          <AuthButton disabled={sending}>
            {sending ? t('ideasPage.sending') : t('ideasPage.send')}
          </AuthButton>
        </form>
      )}
    </section>
  );
}
