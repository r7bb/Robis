'use client';

import { contracts, IMPORT_CSV_MAX_BYTES, IMPORT_ZIP_MAX_BYTES } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, BASE_URL, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { type ImportCounts, importSummary } from './import-words.ts';
import { JiraForm, LinearForm } from './tracker-forms.tsx';

/**
 * Import issues into a board (C6), from a CSV file, a Robis workspace
 * export, a GitHub repository, a Linear team or a Jira project. Each file is sent as it is; statuses and
 * labels are mapped, and running the same import again adds nothing.
 */

type Result = ImportCounts & { problems: { row: number; reason: string }[] };

const SOURCES = {
  csv: {
    title: 'importPage.csvTitle',
    hint: 'importPage.csvHint',
    accept: '.csv,text/csv',
    type: 'text/csv',
    max: IMPORT_CSV_MAX_BYTES,
  },
  robis: {
    title: 'importPage.robisTitle',
    hint: 'importPage.robisHint',
    accept: '.zip,application/zip',
    type: 'application/zip',
    max: IMPORT_ZIP_MAX_BYTES,
  },
} as const;

type Source = keyof typeof SOURCES;

function SourceForm({
  workspaceId,
  projectId,
  source,
}: {
  workspaceId: string;
  projectId: string;
  source: Source;
}) {
  const client = useQueryClient();
  const { t, locale } = useT();
  const spec = SOURCES[source];
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const id = `import-${source}`;

  async function send() {
    if (!file) return;
    if (file.size > spec.max) {
      setError(t('importPage.tooLarge', { size: spec.max / 1024 / 1024 }));
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch(
        `${BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/import/${source}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': spec.type },
          body: file,
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.message ?? t('importPage.failed'));
      setResult(payload as Result);
      // Not waited for: the import is done, and the button comes back now
      // rather than once every list has reloaded, which over a real network
      // can take seconds.
      void client.invalidateQueries();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('importPage.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-xl border border-line p-4">
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {t(spec.title)}
      </h2>
      <p id={`${id}-hint`} className="mt-1 max-w-[65ch] text-xs leading-relaxed text-muted">
        {t(spec.hint)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">
          {t(spec.title)}
        </label>
        <input
          id={id}
          type="file"
          aria-describedby={`${id}-hint`}
          accept={spec.accept}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="text-sm text-muted file:mr-3 file:rounded-md file:border file:border-line file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-content"
        />
        <Button
          variant="primary"
          disabled={!file || busy}
          onClick={() => void send()}
          data-import-send
        >
          {busy ? t('importPage.importing') : t('board.import')}
        </Button>
      </div>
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
            <li key={`${problem.row}-${problem.reason}`}>
              {t(source === 'csv' ? 'importPage.row' : 'importPage.line', {
                row: problem.row,
                reason: problem.reason,
              })}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const FIELD =
  'min-w-0 flex-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** Issues from a GitHub repository; the token is sent for this import and kept nowhere. */
function GitHubForm({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const client = useQueryClient();
  const { t, locale } = useT();
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const done = await call(contracts['imports.github'], {
        params: { workspaceId, projectId },
        body: { repo: repo.trim(), ...(token.trim() ? { token: token.trim() } : {}) },
      });
      setResult(done);
      setToken('');
      // Not waited for: the import is done, and the button comes back now
      // rather than once every list has reloaded, which over a real network
      // can take seconds.
      void client.invalidateQueries();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('importPage.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="import-github-title" className="rounded-xl border border-line p-4">
      <h2 id="import-github-title" className="text-sm font-semibold text-content">
        {t('importPage.githubTitle')}
      </h2>
      <p id="import-github-hint" className="mt-1 max-w-[65ch] text-xs leading-relaxed text-muted">
        {t('importPage.githubHint')}
      </p>
      <form onSubmit={send} className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="import-github-repo" className="sr-only">
          {t('importPage.repo')}
        </label>
        <input
          id="import-github-repo"
          className={FIELD}
          placeholder={t('importPage.repoPlaceholder')}
          aria-describedby="import-github-hint"
          autoCapitalize="none"
          spellCheck={false}
          value={repo}
          onChange={(event) => setRepo(event.target.value)}
        />
        <label htmlFor="import-github-token" className="sr-only">
          {t('importPage.token')}
        </label>
        <input
          id="import-github-token"
          className={FIELD}
          type="password"
          autoComplete="off"
          placeholder={t('importPage.token')}
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!repo.trim() || busy} data-import-send>
          {busy ? t('importPage.importing') : t('board.import')}
        </Button>
      </form>
      {error ? (
        <div className="mt-2">
          <InlineError>{error}</InlineError>
        </div>
      ) : null}
      <p role="status" className={result ? 'mt-2 text-sm text-content' : 'sr-only'}>
        {result ? importSummary(result, locale) : ''}
      </p>
    </section>
  );
}

export function ImportView({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  return (
    <div className="space-y-4">
      <SourceForm workspaceId={workspaceId} projectId={projectId} source="csv" />
      <SourceForm workspaceId={workspaceId} projectId={projectId} source="robis" />
      <GitHubForm workspaceId={workspaceId} projectId={projectId} />
      <LinearForm workspaceId={workspaceId} projectId={projectId} />
      <JiraForm workspaceId={workspaceId} projectId={projectId} />
      <Link
        href={boardHref(workspaceId, projectId)}
        className="inline-block text-sm text-accent-soft hover:underline"
      >
        {t('triage.backToBoard')}
      </Link>
    </div>
  );
}
