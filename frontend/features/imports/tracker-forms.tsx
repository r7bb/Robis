'use client';

import { contracts, IMPORT_REMOTE_MAX_ISSUES } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type ImportCounts, importSummary } from './import-words.ts';

/**
 * Issues straight from Linear or Jira, in two plain steps each: give the
 * key or token and see what it can reach (Linear's teams with their
 * counts, or the Jira project and about how many issues it has), then
 * import. The key or token stays in this form until the import is sent,
 * is used by the server for that import alone, and is cleared here once
 * it is done.
 */

type Board = { workspaceId: string; projectId: string };
type Result = ImportCounts & { problems: { row: number; reason: string }[] };

const FIELD =
  'min-w-0 flex-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** What a request did not do, in the server's words where it gave some. */
function failure(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback;
}

/** A tracker's section: its title, what it brings, its numbered steps and what came of it. */
function TrackerSection({
  id,
  title,
  hint,
  children,
  error,
  result,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
  error: string | null;
  result: Result | null;
}) {
  const { t, locale } = useT();
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-line p-4">
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {title}
      </h2>
      <p id={`${id}-hint`} className="mt-1 max-w-[65ch] text-xs leading-relaxed text-muted">
        {hint}
      </p>
      <ol className="mt-3 space-y-3">{children}</ol>
      <p className="mt-3 max-w-[65ch] text-xs text-faint">
        {t('importPage.remoteNote', { max: IMPORT_REMOTE_MAX_ISSUES })}
      </p>
      {error ? (
        <div className="mt-2">
          <InlineError>{error}</InlineError>
        </div>
      ) : null}
      {/* Always rendered, so the result is announced when it arrives. */}
      <p role="status" className={result ? 'mt-2 text-sm text-content' : 'sr-only'}>
        {result ? importSummary(result, locale) : ''}
      </p>
      {result && result.problems.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-xs text-faint">
          {result.problems.map((problem) => (
            <li key={`${problem.row}-${problem.reason}`}>{problem.reason}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Step({ n, text, children }: { n: number; text: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-line text-[0.6875rem] tabular-nums text-muted"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="max-w-[65ch] text-xs leading-relaxed text-muted">{text}</p>
        {children}
      </div>
    </li>
  );
}

type LinearTeam = { id: string; name: string; key: string; issues: number };

/** A Linear team's issues, with a personal API key. */
export function LinearForm({ workspaceId, projectId }: Board) {
  const client = useQueryClient();
  const { t, plural } = useT();
  const [apiKey, setApiKey] = useState('');
  const [teams, setTeams] = useState<LinearTeam[] | null>(null);
  const [teamId, setTeamId] = useState('');
  const [busy, setBusy] = useState<'teams' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const params = { workspaceId, projectId };

  async function findTeams(event: FormEvent) {
    event.preventDefault();
    setBusy('teams');
    setError(null);
    setResult(null);
    try {
      const found = await call(contracts['imports.linearTeams'], {
        params,
        body: { apiKey: apiKey.trim() },
      });
      setTeams(found.teams);
      setTeamId(found.teams[0]?.id ?? '');
    } catch (cause) {
      setTeams(null);
      setError(failure(cause, t('importPage.failed')));
    } finally {
      setBusy(null);
    }
  }

  async function bring() {
    setBusy('import');
    setError(null);
    setResult(null);
    try {
      const done = await call(contracts['imports.linear'], {
        params,
        body: { apiKey: apiKey.trim(), teamId },
      });
      setResult(done);
      setApiKey('');
      setTeams(null);
      // Not waited for: the import is done, and the form comes back now.
      void client.invalidateQueries();
    } catch (cause) {
      setError(failure(cause, t('importPage.failed')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <TrackerSection
      id="import-linear"
      title={t('importPage.linearTitle')}
      hint={t('importPage.linearHint')}
      error={error}
      result={result}
    >
      <Step n={1} text={t('importPage.linearStep1')}>
        <form onSubmit={findTeams} className="flex flex-wrap items-center gap-2">
          <label htmlFor="import-linear-key" className="sr-only">
            {t('importPage.linearKey')}
          </label>
          <input
            id="import-linear-key"
            className={FIELD}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={t('importPage.linearKey')}
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              setTeams(null);
            }}
          />
          <Button type="submit" disabled={!apiKey.trim() || busy !== null}>
            {busy === 'teams' ? t('importPage.looking') : t('importPage.findTeams')}
          </Button>
        </form>
      </Step>
      {teams ? (
        <Step n={2} text={t('importPage.linearStep2')}>
          {teams.length === 0 ? (
            <p className="text-sm text-muted">{t('importPage.noTeams')}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="import-linear-team" className="sr-only">
                {t('importPage.team')}
              </label>
              <select
                id="import-linear-team"
                className={FIELD}
                value={teamId}
                onChange={(event) => setTeamId(event.target.value)}
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {plural('importPage.teamOption', team.issues, {
                      name: team.name,
                      key: team.key,
                    })}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                disabled={!teamId || busy !== null}
                onClick={() => void bring()}
                data-import-send
              >
                {busy === 'import' ? t('importPage.importing') : t('board.import')}
              </Button>
            </div>
          )}
        </Step>
      ) : null}
    </TrackerSection>
  );
}

type JiraProject = { key: string; name: string; issues: number };

/** A Jira Cloud project's issues, with an email and an API token. */
export function JiraForm({ workspaceId, projectId }: Board) {
  const client = useQueryClient();
  const { t, plural } = useT();
  const [site, setSite] = useState('');
  const [email, setEmail] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [found, setFound] = useState<JiraProject | null>(null);
  const [busy, setBusy] = useState<'check' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const params = { workspaceId, projectId };
  const body = () => ({
    site: site.trim(),
    email: email.trim(),
    apiToken: apiToken.trim(),
    projectKey: projectKey.trim(),
  });
  const ready = Boolean(site.trim() && email.trim() && apiToken.trim() && projectKey.trim());
  /** Any change after a check asks for a fresh one. */
  const edit = (set: (value: string) => void) => (event: { target: { value: string } }) => {
    set(event.target.value);
    setFound(null);
  };

  async function check(event: FormEvent) {
    event.preventDefault();
    setBusy('check');
    setError(null);
    setResult(null);
    try {
      setFound(await call(contracts['imports.jiraPreview'], { params, body: body() }));
    } catch (cause) {
      setFound(null);
      setError(failure(cause, t('importPage.failed')));
    } finally {
      setBusy(null);
    }
  }

  async function bring() {
    setBusy('import');
    setError(null);
    setResult(null);
    try {
      setResult(await call(contracts['imports.jira'], { params, body: body() }));
      setApiToken('');
      setFound(null);
      void client.invalidateQueries();
    } catch (cause) {
      setError(failure(cause, t('importPage.failed')));
    } finally {
      setBusy(null);
    }
  }

  const field = (
    id: string,
    label: string,
    value: string,
    set: (value: string) => void,
    extra: Record<string, string> = {},
  ) => (
    <div className="flex min-w-[12rem] flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <input
        id={id}
        className={FIELD}
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={edit(set)}
        {...extra}
      />
    </div>
  );

  return (
    <TrackerSection
      id="import-jira"
      title={t('importPage.jiraTitle')}
      hint={t('importPage.jiraHint')}
      error={error}
      result={result}
    >
      <Step n={1} text={t('importPage.jiraStep1')}>
        <form onSubmit={check} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {field('import-jira-site', t('importPage.jiraSite'), site, setSite, {
              placeholder: t('importPage.jiraSitePlaceholder'),
              inputMode: 'url',
            })}
            {field('import-jira-project', t('importPage.jiraProject'), projectKey, setProjectKey, {
              placeholder: t('importPage.jiraProjectPlaceholder'),
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            {field('import-jira-email', t('importPage.jiraEmail'), email, setEmail, {
              type: 'email',
              autoComplete: 'email',
            })}
            {field('import-jira-token', t('importPage.jiraToken'), apiToken, setApiToken, {
              type: 'password',
              autoComplete: 'off',
            })}
          </div>
          <Button type="submit" disabled={!ready || busy !== null}>
            {busy === 'check' ? t('importPage.looking') : t('importPage.check')}
          </Button>
        </form>
      </Step>
      {found ? (
        <Step n={2} text={t('importPage.jiraStep2')}>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-content">
              {plural('importPage.jiraFound', found.issues, { name: found.name, key: found.key })}
            </p>
            <Button
              variant="primary"
              disabled={busy !== null}
              onClick={() => void bring()}
              data-import-send
            >
              {busy === 'import' ? t('importPage.importing') : t('board.import')}
            </Button>
          </div>
        </Step>
      ) : null}
    </TrackerSection>
  );
}
