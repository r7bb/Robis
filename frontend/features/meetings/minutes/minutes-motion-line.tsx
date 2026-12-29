'use client';

import { contracts, type DiffLine, lineDiff, MINUTES_HASH_SHOWN } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { Motion } from '../motions/use-motions.ts';

type AboutMinutes = NonNullable<Motion['minutes']>;

/**
 * What a motion about minutes would do (O5), for everyone who reads the
 * meeting: whose minutes, the start of the hash of the text it names, and
 * for a correction its text against theirs now, line by line, opened on
 * request so a long one does not crowd the list.
 */
export function MinutesMotionLine({
  workspaceId,
  minutes,
}: {
  workspaceId: string;
  minutes: AboutMinutes;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1 text-xs text-muted">
      <p>
        {t(minutes.action === 'approve' ? 'minutes.motion.approves' : 'minutes.motion.corrects', {
          title: minutes.meetingTitle,
        })}
        <span className="text-faint">
          {' · '}
          {t('minutes.hash', { hash: minutes.textHash.slice(0, MINUTES_HASH_SHOWN) })}
        </span>
      </p>
      {minutes.text !== null ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className="min-h-6 rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {t(open ? 'minutes.motion.hideCorrection' : 'minutes.motion.showCorrection')}
          </button>
          {open ? (
            <Correction workspaceId={workspaceId} minutes={minutes} text={minutes.text} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The correction against the minutes' words now: lines taken out, and put in. */
function Correction({
  workspaceId,
  minutes,
  text,
}: {
  workspaceId: string;
  minutes: AboutMinutes;
  text: string;
}) {
  const { t } = useT();
  const current = useQuery({
    queryKey: ['document', workspaceId, minutes.documentId],
    queryFn: () =>
      call(contracts['documents.get'], {
        params: { workspaceId, documentId: minutes.documentId },
      }),
  });
  if (current.isPending) return <p className="text-faint">{t('minutes.motion.loadingText')}</p>;
  if (current.isError) {
    return (
      <p role="alert" className="text-danger-soft">
        {t('minutes.loadFailed')}
      </p>
    );
  }
  const lines = lineDiff(current.data.document.text, text);
  const changed = lines.filter((line) => line.kind !== 'same').length;
  return (
    <div className="space-y-1">
      <p className="text-faint">{t('minutes.motion.diffSummary', { count: changed })}</p>
      <ol className="max-h-72 overflow-auto rounded-md border border-line bg-raised py-1 font-mono text-[0.6875rem] leading-relaxed">
        {lines.map((line, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat; a line’s place in the diff is its identity
          <DiffRow key={at} line={line} />
        ))}
      </ol>
    </div>
  );
}

const ROW_CLASS: Record<DiffLine['kind'], string> = {
  removed: 'bg-danger/10 px-2 text-content',
  added: 'bg-accent/10 px-2 text-content',
  same: 'px-2 text-faint',
};

const ROW_MARK: Record<DiffLine['kind'], string> = { removed: '−', added: '+', same: ' ' };

const ROW_SAID = {
  removed: 'minutes.motion.lineRemoved',
  added: 'minutes.motion.lineAdded',
} as const;

/** One line of the diff: marked, and said, as taken out or put in. */
function DiffRow({ line }: { line: DiffLine }) {
  const { t } = useT();
  return (
    <li className={ROW_CLASS[line.kind]}>
      <span aria-hidden="true" className="mr-1.5 select-none">
        {ROW_MARK[line.kind]}
      </span>
      {line.kind === 'same' ? null : <span className="sr-only">{t(ROW_SAID[line.kind])}</span>}
      <span className="whitespace-pre-wrap break-words">{line.line || ' '}</span>
    </li>
  );
}
