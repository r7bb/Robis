'use client';

import { contracts, type UnsubscribeKind } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthButton, AuthError, AuthLink, AuthNotice } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { unsubscribeKindWords } from '../../lib/notification-kinds.ts';

/**
 * Stop notification emails from a link in one (C3), without signing in.
 *
 * The link opens this page rather than acting on its own: mail scanners and
 * link previews open every link in a message, and a link that unsubscribed
 * on being opened would unsubscribe people who never clicked it. The page
 * says what it would stop, and a button does it.
 */
export default function UnsubscribePage() {
  return (
    <Suspense fallback={<Shell>{null}</Shell>}>
      <Unsubscribe />
    </Suspense>
  );
}

function Shell({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const { t } = useT();
  return (
    <FrontDoor
      door="unsubscribe"
      title={t('unsubscribe.title')}
      subtitle={t('unsubscribe.subtitle')}
      footer={footer ?? <AuthLink href="/account">{t('unsubscribe.choose')}</AuthLink>}
    >
      <div className="mt-3 space-y-3">{children}</div>
    </FrontDoor>
  );
}

/** The kinds a link is about, each with what it covers. */
function Kinds({ kinds }: { kinds: readonly UnsubscribeKind[] }) {
  const { locale } = useT();
  return (
    <ul className="divide-y divide-line rounded-md border border-line bg-raised text-sm">
      {kinds.map((kind) => {
        const words = unsubscribeKindWords(kind, locale);
        return (
          <li key={kind} className="px-3 py-2">
            <span className="block text-content">{words.name}</span>
            <span className="block text-xs text-faint">{words.when}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Unsubscribe() {
  // Read on every render: see the reset page for why a captured copy breaks.
  const token = useSearchParams().get('token') ?? '';
  const [stopped, setStopped] = useState<UnsubscribeKind[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useT();

  const preview = useQuery({
    queryKey: ['unsubscribe', token],
    queryFn: () => call(contracts['unsubscribe.preview'], { body: { token } }),
    enabled: token.length > 0 && stopped === null,
    retry: false,
  });

  // Before the token check: the spent token is taken out of the address once
  // used, and the page must still say it worked.
  if (stopped) {
    return (
      <Shell>
        <AuthNotice>{t('unsubscribe.done')}</AuthNotice>
        <Kinds kinds={stopped} />
      </Shell>
    );
  }

  if (!token) {
    return (
      <Shell>
        <AuthNotice>{t('unsubscribe.noToken')}</AuthNotice>
      </Shell>
    );
  }

  if (preview.isPending) {
    return (
      <Shell>
        <div className="h-[86px] animate-pulse rounded-md bg-raised motion-reduce:animate-none" />
      </Shell>
    );
  }

  if (preview.isError) {
    return (
      <Shell>
        <AuthNotice>{t('unsubscribe.spent')}</AuthNotice>
      </Shell>
    );
  }

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      const done = await call(contracts['unsubscribe.confirm'], { body: { token } });
      setStopped(done.kinds);
      // The token is spent; it need not ride along in history.
      window.history.replaceState(null, '', window.location.pathname);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('auth.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <p className="text-sm text-muted">{t('unsubscribe.ask')}</p>
      <Kinds kinds={preview.data.kinds} />
      {error && <AuthError message={error} />}
      <AuthButton type="button" onClick={stop} disabled={busy}>
        {busy ? t('unsubscribe.stopping') : t('unsubscribe.stop')}
      </AuthButton>
    </Shell>
  );
}
