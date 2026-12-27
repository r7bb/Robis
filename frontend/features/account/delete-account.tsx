'use client';

import { contracts } from '@robis/shared';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiError, call, type Me } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { getSyncEngine } from '../../lib/sync.ts';
import {
  ConfirmWithProvider,
  isReturningTo,
  SIGN_IN_METHODS_KEY,
  useConfirmationMode,
} from './confirm-with-provider.tsx';

type Choice = { action: 'transfer'; to: string } | { action: 'delete' };

/**
 * Deleting your own account (stage 1, item 10). Asks for the password, and
 * for every workspace you own, a clear choice: hand it to a member, or
 * delete it with everything in it. What you wrote in workspaces that stay
 * is kept, under "Deleted user"; your personal details are removed.
 */
export function DeleteAccount({ me }: { me: Me }) {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const mode = useConfirmationMode();
  const asksPassword = mode === 'password';
  // Confirmed with a provider in place of the password: two-factor still asks for its code.
  const asksCode = mode === 'confirmed' && me.user.twoFactorEnabled;

  // Back from confirming with a provider: open again where the person was.
  useEffect(() => {
    if (isReturningTo('delete-account')) setOpen(true);
  }, []);

  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => call(contracts['workspaces.list']),
    enabled: open,
  });
  const owned = (workspaces.data?.workspaces ?? []).filter((w) => w.role === 'OWNER');
  const members = useQueries({
    queries: owned.map((w) => ({
      queryKey: ['members', w.id],
      queryFn: () => call(contracts['members.list'], { params: { workspaceId: w.id } }),
    })),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const undecided = owned.filter((w) => !choices[w.id]);
    if (undecided.length > 0) {
      setError(t('deleteAccount.chooseFirst', { names: undecided.map((w) => w.name).join(', ') }));
      return;
    }
    setPending(true);
    try {
      await call(contracts['auth.deleteAccount'], {
        body: {
          password,
          ...(asksCode ? { code } : {}),
          workspaces: owned.map((w) => ({ id: w.id, ...choices[w.id]! })),
        },
      });
      await getSyncEngine().clearLocal();
      router.replace('/');
      queryClient.clear();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('deleteAccount.failed'));
      setPending(false);
      // A confirmation with a provider may have been used up: show what is left.
      void queryClient.invalidateQueries({ queryKey: SIGN_IN_METHODS_KEY });
    }
  }

  if (!open) {
    return (
      <section
        aria-labelledby="delete-account"
        className="mt-12 rounded-xl border border-danger/40 bg-danger/5 p-4 sm:p-5"
      >
        <h2 id="delete-account" className="text-base font-semibold text-content">
          {t('deleteAccount.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('deleteAccount.lead')}</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 rounded-md border border-danger/60 px-3 py-1.5 text-sm text-danger-soft transition-colors hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/60 motion-safe:active:scale-[0.98]"
        >
          {t('deleteAccount.open')}
        </button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="delete-account"
      className="mt-12 rounded-xl border border-danger/40 bg-danger/5 p-4 sm:p-5"
    >
      <h2 id="delete-account" className="text-base font-semibold text-content">
        {t('deleteAccount.title')}
      </h2>
      <form onSubmit={submit} className="mt-4 space-y-5">
        {owned.map((workspace, index) => {
          const others = (members[index]?.data?.members ?? []).filter(
            (m) => m.userId !== me.user.id,
          );
          const choice = choices[workspace.id];
          const set = (next: Choice) => setChoices((all) => ({ ...all, [workspace.id]: next }));
          return (
            <fieldset
              key={workspace.id}
              className="rounded-lg border border-line/70 bg-surface/60 p-4"
            >
              <legend className="px-1 text-sm font-medium text-content">{workspace.name}</legend>
              <label className="mt-1 flex items-center gap-2 text-sm text-muted">
                <input
                  type="radio"
                  name={`ws-${workspace.id}`}
                  disabled={others.length === 0}
                  checked={choice?.action === 'transfer'}
                  onChange={() => others[0] && set({ action: 'transfer', to: others[0].userId })}
                />
                {t('deleteAccount.handTo')}
                <select
                  aria-label={t('deleteAccount.newOwner', { workspace: workspace.name })}
                  disabled={others.length === 0}
                  value={choice?.action === 'transfer' ? choice.to : ''}
                  onChange={(e) => set({ action: 'transfer', to: e.target.value })}
                  className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content"
                >
                  <option value="" disabled>
                    {others.length === 0
                      ? t('deleteAccount.noOthers')
                      : t('deleteAccount.chooseMember')}
                  </option>
                  {others.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-2 flex items-center gap-2 text-sm text-muted">
                <input
                  type="radio"
                  name={`ws-${workspace.id}`}
                  checked={choice?.action === 'delete'}
                  onChange={() => set({ action: 'delete' })}
                />
                {t('deleteAccount.deleteIt')}
              </label>
            </fieldset>
          );
        })}

        {asksPassword ? null : <ConfirmWithProvider section="delete-account" />}
        {asksPassword ? (
          <label className="block text-sm text-muted">
            {t('deleteAccount.password')}
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content"
            />
          </label>
        ) : null}
        {asksCode ? (
          <label className="block text-sm text-muted">
            {t('signInMethods.code')}
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content"
            />
          </label>
        ) : null}

        {error && (
          <p role="alert" className="text-sm text-danger-soft">
            {error}
          </p>
        )}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={pending || !(asksPassword || mode === 'confirmed')}
            className="rounded-md bg-danger px-4 py-2 text-sm font-medium text-danger-contrast hover:bg-danger-hover disabled:opacity-50"
          >
            {pending ? t('deleteAccount.deleting') : t('deleteAccount.confirm')}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md px-3 py-2 text-sm text-muted hover:text-content"
          >
            {t('deleteAccount.keep')}
          </button>
        </div>
      </form>
    </section>
  );
}
