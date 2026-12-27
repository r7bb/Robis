'use client';

import {
  CHAT_LINK_CODE_LENGTH,
  CHAT_PROVIDER_NAMES,
  CHAT_PROVIDERS,
  type ChatProvider,
  contracts,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';
import { Button, InlineError } from '../../../../components/ui/primitives.tsx';
import { FIELD, messageOf } from '../../../../features/automations/chat-ui.ts';
import { ApiError, call } from '../../../../lib/api.ts';
import { useT } from '../../../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../../../lib/me-query.ts';
import { usePageTitle } from '../../../../lib/page-title.ts';

/**
 * Where `/robis link` in Slack or Discord sends someone: signed in, they
 * see which app and which name there asked, then type the short code shown
 * beside the link there and confirm (not on arrival, so a link preview
 * cannot spend it). The code is what proves they asked themselves: a link
 * passed on by someone else is no use without it. Below, the accounts
 * already linked to them here, each one to unlink.
 */
export default function ChatLinkPage() {
  return (
    <Suspense fallback={null}>
      <ChatLink />
    </Suspense>
  );
}

const isProvider = (value: string | null): value is ChatProvider =>
  (CHAT_PROVIDERS as readonly (string | null)[]).includes(value);

function Linked({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const key = ['chat-link', workspaceId];
  const mine = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['chat.link.mine'], { params: { workspaceId } }),
  });
  const forget = useMutation({
    mutationFn: (provider: ChatProvider) =>
      call(contracts['chat.link.forget'], { params: { workspaceId, provider } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: key }),
  });
  const linked = mine.data?.linked ?? [];
  return (
    <section aria-labelledby="chat-linked" className="mt-8 space-y-3">
      <h2 id="chat-linked" className="text-sm font-semibold text-content">
        {t('chatLink.yours')}
      </h2>
      {linked.length === 0 ? (
        <p className="text-sm text-muted">{t('chatLink.none')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {linked.map((provider) => (
            <li key={provider}>
              <Button size="sm" disabled={forget.isPending} onClick={() => forget.mutate(provider)}>
                {t('chatLink.unlink', { app: CHAT_PROVIDER_NAMES[provider] })}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {forget.error ? (
        <InlineError>{messageOf(forget.error, t('chatBridge.failed'))}</InlineError>
      ) : null}
    </section>
  );
}

function Confirm({ workspaceId, token }: { workspaceId: string; token: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const asked = useQuery({
    queryKey: ['chat-link-preview', workspaceId, token],
    queryFn: () =>
      call(contracts['chat.link.preview'], { params: { workspaceId }, body: { token } }),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const confirm = useMutation({
    mutationFn: () =>
      call(contracts['chat.link.confirm'], {
        params: { workspaceId },
        body: { token, code: code.trim() },
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['chat-link', workspaceId] }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    confirm.mutate();
  };

  if (asked.isPending) return <p className="text-sm text-muted">{t('chatLink.loading')}</p>;
  if (asked.isError) {
    return <InlineError>{messageOf(asked.error, t('chatLink.failed'))}</InlineError>;
  }
  const app = CHAT_PROVIDER_NAMES[asked.data.provider];
  if (confirm.isSuccess) {
    return (
      <p role="status" className="text-sm text-content">
        {t('chatLink.done', { app })}
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-content">
        {asked.data.handle
          ? t('chatLink.askedBy', { app, handle: asked.data.handle })
          : t('chatLink.askedByUnnamed', { app })}
      </p>
      <p className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-content">
        {t('chatLink.warning', { app })}
      </p>
      <p className="text-sm text-muted">{t('chatLink.lead', { app })}</p>
      <label className="block text-xs text-faint">
        {t('chatLink.code', { app })}
        <input
          className={`${FIELD} mt-1 max-w-[12rem] font-mono tracking-widest`}
          required
          minLength={CHAT_LINK_CODE_LENGTH}
          maxLength={20}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
      </label>
      <Button type="submit" variant="primary" disabled={confirm.isPending || !code.trim()}>
        {confirm.isPending ? t('chatLink.linking') : t('chatLink.confirm', { app })}
      </Button>
      {confirm.error ? (
        <InlineError>{messageOf(confirm.error, t('chatLink.failed'))}</InlineError>
      ) : null}
    </form>
  );
}

function ChatLink() {
  const { t } = useT();
  usePageTitle(t('chatLink.title'));
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const search = useSearchParams();
  const token = search.get('token') ?? '';
  const from = search.get('from');
  const app = isProvider(from) ? CHAT_PROVIDER_NAMES[from] : t('chatLink.anApp');
  const me = useQuery({ ...meQuery(), retry: false });
  const signedOut = me.error instanceof ApiError && me.error.status === 401;

  return (
    <main className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-xl font-semibold tracking-tight text-content">{t('chatLink.title')}</h1>
      <div className="mt-6 space-y-4 rounded-xl border border-line bg-raised p-5 shadow-card">
        {signedOut ? (
          <>
            <p className="text-sm text-muted">{t('chatLink.signIn', { app })}</p>
            <Link
              href="/login"
              className="inline-flex rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 motion-reduce:transition-none"
            >
              {t('chatLink.signInButton')}
            </Link>
          </>
        ) : !token ? (
          <p className="text-sm text-muted">{t('chatLink.missing')}</p>
        ) : me.data ? (
          <Confirm workspaceId={workspaceId} token={token} />
        ) : (
          <p className="text-sm text-muted">{t('chatLink.loading')}</p>
        )}
        <p className="text-xs leading-relaxed text-faint">{t('chatLink.keeps', { app })}</p>
      </div>
      {signedOut ? null : <Linked workspaceId={workspaceId} />}
      <p className="mt-8 text-sm">
        <Link href={`/workspaces/${workspaceId}`} className="text-muted hover:text-content">
          {t('chatLink.back')}
        </Link>
      </p>
    </main>
  );
}
