'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { type ChainReport, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { explanation, headline } from './chain-words.ts';

/** Enough of a hash to compare by eye; the full value is one click away. */
const SHORT_HASH = 12;

function toneOf(data: ChainReport | undefined): string {
  if (!data) return 'border-line';
  return data.ok ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-danger/50 bg-danger/10';
}

/**
 * Whether the trail is intact, said plainly.
 *
 * The head hash is offered for copying because the chain alone cannot catch
 * the newest rows being dropped, or a rewrite by someone who also holds the
 * signing key. A head someone wrote down earlier -- or the SIEM receiver's
 * copy -- can.
 */
export function ChainStatus({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const [copied, setCopied] = useState(false);
  const queryClient = useQueryClient();
  const key = ['audit-verify', workspaceId];
  const check = (full: boolean) =>
    call(contracts['audit.verify'], {
      params: { workspaceId },
      query: full ? { full: '1' } : {},
    });

  // One result on screen, whichever kind of check produced it: a full check
  // replaces it, and "Check again" always runs a new quick one.
  const report = useQuery({
    queryKey: key,
    queryFn: () => check(false),
    // A check walks and hashes the whole trail, and the API rate-limits it.
    // It runs when the page opens and when someone asks, not on every focus.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: false,
  });

  async function copyHead(hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
    } catch {
      // Clipboard access can be refused; the hash is still on screen.
      setCopied(false);
    }
  }

  const fullCheck = useMutation({
    mutationFn: () => check(true),
    onSuccess: (result) => queryClient.setQueryData(key, result),
  });

  const data = report.data;

  return (
    <section aria-live="polite" className={`rounded-lg border p-4 ${toneOf(data)}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-content">{headline(report, locale)}</h2>

          <p className="mt-1 max-w-[62ch] text-sm text-muted">{explanation(report, locale)}</p>
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => report.refetch()}
            disabled={report.isFetching || fullCheck.isPending}
          >
            {report.isFetching ? t('chain.checkingShort') : t('chain.checkAgain')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => fullCheck.mutate()}
            disabled={report.isFetching || fullCheck.isPending}
            title={t('chain.fullTitle')}
          >
            {fullCheck.isPending ? t('chain.checkingAll') : t('chain.full')}
          </Button>
        </div>
      </div>

      {data?.head ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-faint">
          <span>{t('chain.head')}</span>
          <code
            title={data.head.hash}
            className="rounded bg-raised px-1.5 py-0.5 font-mono text-muted"
          >
            #{data.head.seq} · {data.head.hash.slice(0, SHORT_HASH)}
          </code>
          <button
            type="button"
            onClick={() => copyHead(data.head!.hash)}
            className="rounded px-1 text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {copied ? t('chain.copied') : t('chain.copy')}
          </button>
          <span className="basis-full sm:basis-auto">
            {t('chain.keepCopy', { seq: String(data.head.seq) })}
          </span>
        </div>
      ) : null}
    </section>
  );
}
