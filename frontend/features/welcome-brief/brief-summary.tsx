'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { Generated } from '../assist/generated.tsx';
import { numberSources, type Points } from '../assist/summarise.tsx';
import { useAssist, waitForAnswer } from '../assist/use-assist.ts';

/**
 * The welcome brief's optional summary (X2): only where assistance is on
 * (a key on the server and an admin's yes here), and only when asked, as
 * each ask is a paid call. Made by the worker from the brief's own items,
 * so each sentence links back to the items it came from; framed as
 * generated, and said to be Sapha's. Without assistance, nothing shows.
 */

const ASK =
  'inline-flex min-h-8 items-center rounded-full border border-accent/40 bg-accent/10 px-3 text-xs font-medium text-accent-soft transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/** The points as one short paragraph, each followed by numbered links to its items. */
function Paragraph({ points, hrefs }: { points: Points; hrefs: ReadonlyMap<string, string> }) {
  const { t } = useT();
  if (points.length === 0) return <p className="text-muted">{t('brief.noSummary')}</p>;
  const order = numberSources(points);
  return (
    <p className="max-w-[65ch] text-pretty leading-relaxed">
      {points.map((point) => (
        <span key={point.text}>
          {point.text}
          {point.sources.map((source) => {
            const href = hrefs.get(source);
            if (!href) return null;
            return (
              <Link
                key={source}
                href={href}
                className="ml-0.5 inline-flex min-h-6 min-w-6 items-start justify-center rounded align-super text-[0.625rem] text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                aria-label={t('assist.source', { number: order.get(source) ?? 0 })}
              >
                [{order.get(source)}]
              </Link>
            );
          })}{' '}
        </span>
      ))}
    </p>
  );
}

export function BriefSummary({
  workspaceId,
  hrefs,
}: {
  workspaceId: string;
  /** Where each of the brief's items links to, by id. */
  hrefs: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  const { available } = useAssist(workspaceId);
  const [open, setOpen] = useState(false);
  const ask = useMutation({
    mutationFn: async () => {
      const { request } = await call(contracts['assist.brief'], { params: { workspaceId } });
      return waitForAnswer(workspaceId, request.id, 'summary');
    },
  });
  if (!available) return null;
  const done = open && (ask.data || ask.error);
  return (
    <div className="mb-4">
      <button
        type="button"
        disabled={ask.isPending}
        onClick={() => {
          setOpen(true);
          ask.mutate();
        }}
        className={ASK}
      >
        {ask.isPending ? t('brief.summarising') : t('brief.summarise')}
      </button>
      {done ? (
        <Generated title={t('brief.summaryTitle')} onClose={() => setOpen(false)}>
          {ask.error ? (
            <p role="alert" className="text-danger-soft">
              {ask.error instanceof Error ? ask.error.message : t('brief.noSummary')}
            </p>
          ) : (
            <>
              <Paragraph points={ask.data?.points ?? []} hrefs={hrefs} />
              <p className="mt-2 text-xs text-muted">{t('brief.summaryNote')}</p>
            </>
          )}
        </Generated>
      ) : null}
    </div>
  );
}
