'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  decisionHref,
  newDecisionHref,
  SOURCE_WORDS,
  sourceHref,
} from '../decisions/decision-model.ts';
import { StateBadge } from '../decisions/decision-parts.tsx';
import type { DecisionDetail } from '../decisions/use-decisions.ts';
import { rankDecisions, recordedBy, shortlistOf } from './why-answer-model.ts';

/** The longest search the decisions list takes. */
const SEARCH_MAX = 200;
/** Sources named under one decision before the rest are left to its page. */
const SOURCES_SHOWN = 2;

/**
 * The decisions that answer a topic, read with the asker's access: the
 * newest and the server's search hits, the closest read in full, then the
 * best of those by their words, reasons and options.
 */
async function readWhy(workspaceId: string, topic: string): Promise<DecisionDetail[]> {
  const params = { workspaceId };
  const [recent, searched] = await Promise.all([
    call(contracts['decisions.list'], { params, query: {} }),
    call(contracts['decisions.list'], { params, query: { q: topic.slice(0, SEARCH_MAX) } }),
  ]);
  const shortlist = shortlistOf(topic, searched.decisions, recent.decisions);
  const details = await Promise.all(
    shortlist.map((decision) =>
      call(contracts['decisions.get'], { params: { workspaceId, decisionId: decision.id } }),
    ),
  );
  const read = details.map((detail) => ({ ...detail.decision, options: detail.options, detail }));
  return rankDecisions(topic, read).map((match) => match.detail);
}

/**
 * Ask why: what the workspace's decision records say about a topic, the
 * closest few with what was decided, why, who and when, each linked with
 * where it was said. When none mentions it, Sapha says so and offers to
 * record one; it never makes an answer up, and nothing goes to any model.
 */
export function WhyAnswer({
  workspaceId,
  topic,
  mayRecord,
  onClose,
}: {
  workspaceId: string;
  topic: string;
  mayRecord: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const answer = useQuery({
    queryKey: ['sapha-why', workspaceId, topic],
    queryFn: () => readWhy(workspaceId, topic),
    retry: false,
  });
  if (answer.isPending) return <p className="text-sm text-faint">{t('sapha.why.looking')}</p>;
  if (answer.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('sapha.why.failed')}
      </p>
    );
  }
  if (answer.data.length === 0) {
    return (
      <div role="status" className="space-y-2">
        <p className="text-base text-content">{t('sapha.why.none', { topic })}</p>
        {mayRecord ? (
          <Link
            href={newDecisionHref(workspaceId)}
            onClick={onClose}
            className="inline-block text-sm text-accent-soft hover:underline"
          >
            {t('sapha.why.record')}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <div role="status" className="space-y-4">
      <p className="text-xs text-faint">{t('sapha.why.from')}</p>
      {answer.data.map((detail) => (
        <DecisionAnswer
          key={detail.decision.id}
          workspaceId={workspaceId}
          detail={detail}
          onClose={onClose}
        />
      ))}
    </div>
  );
}

/** One decision: its key and title as a link, what it says, why, who and when, and its sources. */
function DecisionAnswer({
  workspaceId,
  detail,
  onClose,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  onClose: () => void;
}) {
  const { t } = useT();
  const { decision } = detail;
  const by = recordedBy(decision);
  const when = dateFormat({ day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(by.at),
  );
  const byline = by.name
    ? t(by.decided ? 'sapha.why.decidedBy' : 'sapha.why.proposedBy', { name: by.name, when })
    : t(by.decided ? 'sapha.why.decidedOn' : 'sapha.why.proposedOn', { when });
  return (
    <div className="space-y-1.5">
      <div className="flex min-w-0 items-start gap-2">
        <Link
          href={decisionHref(workspaceId, decision.id)}
          onClick={onClose}
          className="min-w-0 text-base text-content hover:underline"
        >
          <span className="mr-1.5 font-mono text-sm tabular-nums text-faint">{decision.key}</span>
          {decision.title}
        </Link>
        <span className="ml-auto shrink-0">
          <StateBadge state={decision.status} />
        </span>
      </div>
      <p className="text-sm text-content">{decision.statement}</p>
      {decision.rationale ? (
        <p className="line-clamp-3 text-sm text-muted">
          {t('sapha.why.because', { reason: decision.rationale })}
        </p>
      ) : null}
      <p className="text-xs text-faint">{byline}</p>
      <Sources workspaceId={workspaceId} sources={detail.sources} onClose={onClose} />
    </div>
  );
}

/** The first sources the asker may open, each a link to where it was said. */
function Sources({
  workspaceId,
  sources,
  onClose,
}: {
  workspaceId: string;
  sources: DecisionDetail['sources'];
  onClose: () => void;
}) {
  const { t } = useT();
  const shown = sources
    .map((source) => ({ source, href: sourceHref(workspaceId, source) }))
    .filter((cited): cited is typeof cited & { href: string } => cited.href !== null)
    .slice(0, SOURCES_SHOWN);
  if (shown.length === 0) return null;
  return (
    <div>
      <p className="text-[0.6875rem] font-medium text-faint">{t('sapha.why.sources')}</p>
      <ul className="mt-1 space-y-1">
        {shown.map(({ source, href }) => (
          <li key={`${source.kind}-${source.refId}`} className="text-sm">
            <Link href={href} onClick={onClose} className="text-content hover:underline">
              <span className="mr-1.5 text-xs text-faint">{t(SOURCE_WORDS[source.kind])}</span>
              {source.title}
            </Link>
            {source.excerpt ? (
              <span className="line-clamp-2 block text-muted">{source.excerpt}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
