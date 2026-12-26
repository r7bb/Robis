'use client';

import { contracts, TOKEN_LIFETIMES } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';
import { reachLine, untilLine } from './token-reach.ts';
import { TokenWorkspaces, useMyWorkspaces } from './token-workspaces.tsx';

/**
 * Personal access tokens (C7): keys for the REST API that act as you on
 * workspace routes. Read only unless write is chosen; shown once; revoked
 * at once. A token cannot reach these settings, so it cannot make another.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET_BUTTON =
  'rounded-md border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const KEY = ['api-tokens'] as const;
type Lifetime = (typeof TOKEN_LIFETIMES)[number] | null;

const dateOf = (iso: string) => formatDate(iso);

/** When a token stops; within the week, in days and in a colour that stands out. */
function UntilLine({ expiresAt }: { expiresAt: string | null }) {
  const { locale } = useT();
  const until = untilLine(expiresAt, dateOf, undefined, locale);
  return until.soon ? <span className="text-amber-300">{until.text}</span> : until.text;
}

type T = ReturnType<typeof useT>;

/** " in Engineering, Design", or nothing while that is not known yet. */
const reachOf = (
  ids: readonly string[] | null,
  names: ReadonlyMap<string, string> | null,
  { t, locale }: T,
) => {
  const line = reachLine(ids, names, locale);
  return line ? ` ${t('tokens.in', { where: line })}` : '';
};

const messageOf = (error: unknown, { t }: T) =>
  error instanceof ApiError ? error.message : t('tokens.failed');

export function ApiTokens() {
  const words = useT();
  const { t, plural } = words;
  const client = useQueryClient();
  const tokens = useQuery({ queryKey: KEY, queryFn: () => call(contracts['tokens.list']) });
  const [name, setName] = useState('');
  const [write, setWrite] = useState(false);
  const [password, setPassword] = useState('');
  const [lifetime, setLifetime] = useState<Lifetime>(90);
  const [reach, setReach] = useState<string[] | null>(null);
  const workspaces = useMyWorkspaces();
  const names = workspaces.data
    ? new Map(workspaces.data.workspaces.map((w) => [w.id, w.name]))
    : null;
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: KEY });
    void client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
  };

  const make = useMutation({
    onMutate: () => {
      setShown(null);
      setCopied(false);
    },
    mutationFn: () =>
      call(contracts['tokens.create'], {
        body: { name: name.trim(), write, lifetimeDays: lifetime, password, workspaceIds: reach },
      }),
    onSuccess: (made) => {
      setShown(made.secret);
      setName('');
      setPassword('');
      setReach(null);
      refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (tokenId: string) => call(contracts['tokens.revoke'], { params: { tokenId } }),
    onSuccess: refresh,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    make.mutate();
  };
  const rows = tokens.data?.tokens ?? [];
  const error = make.error ?? revoke.error;
  // One sentence for translating, with the header's place kept in it.
  const lead = t('tokens.lead').split('{header}');

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-muted">
        {lead[0]}
        <code className="font-mono text-xs">Authorization: Bearer</code>
        {lead[1]}
      </p>

      {rows.length > 0 ? (
        <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
          {rows.map((token) => (
            <li
              key={token.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
            >
              <span className="text-sm text-content">
                {token.name}
                <span className="ml-2 text-xs text-faint">
                  {token.scopes.includes('write') ? t('tokens.readsWrites') : t('tokens.readsOnly')}
                  {reachOf(token.workspaceIds, names, words)} ·{' '}
                  {token.lastUsedAt
                    ? t('tokens.used', { date: dateOf(token.lastUsedAt) })
                    : t('tokens.neverUsed')}{' '}
                  · <UntilLine expiresAt={token.expiresAt} />
                </span>
              </span>
              <button
                type="button"
                className={QUIET_BUTTON}
                aria-label={t('tokens.revokeLabel', { name: token.name })}
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(token.id)}
              >
                {t('tokens.revoke')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <form onSubmit={submit} className="space-y-3" aria-label={t('tokens.make')}>
        <label className="block text-xs text-faint">
          {t('tokens.what')}
          <input
            className={`${FIELD} mt-1`}
            required
            maxLength={60}
            placeholder={t('tokens.whatPlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-4 text-sm text-content">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={write} onChange={(e) => setWrite(e.target.checked)} />
            {t('tokens.write')}
          </label>
          <label className="flex items-center gap-2 text-muted">
            {t('tokens.lasts')}
            <select
              className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content"
              value={lifetime ?? 'never'}
              onChange={(e) =>
                setLifetime(
                  e.target.value === 'never' ? null : (Number(e.target.value) as Lifetime),
                )
              }
            >
              {TOKEN_LIFETIMES.map((days) => (
                <option key={days} value={days}>
                  {plural('tokens.days', days)}
                </option>
              ))}
              <option value="never">{t('tokens.untilRevoked')}</option>
            </select>
          </label>
        </div>
        <TokenWorkspaces value={reach} onChange={setReach} />
        <label className="block text-xs text-faint">
          {t('tokens.password')}
          <input
            className={`${FIELD} mt-1`}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className={BUTTON}
          disabled={make.isPending || !name.trim() || !password || reach?.length === 0}
        >
          {make.isPending ? t('tokens.making') : t('tokens.make')}
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-danger-soft">
          {messageOf(error, words)}
        </p>
      ) : null}
      <div role="status" className={shown ? 'rounded-md border border-line p-3' : 'sr-only'}>
        {shown ? (
          <>
            <p className="text-xs text-muted">{t('tokens.shownOnce')}</p>
            <code className="mt-1 block break-all font-mono text-xs text-content">{shown}</code>
            <button
              type="button"
              className={`${QUIET_BUTTON} mt-2`}
              onClick={() =>
                navigator.clipboard.writeText(shown).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? t('tokens.copied') : t('tokens.copy')}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
