'use client';

import { contracts, standupSince, standupText } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { call } from '../../lib/api.ts';

/** How long Copied shows before Copy comes back. */
const COPIED_MS = 2000;

/**
 * Your standup, written from what you really did: finished since the last
 * working day began on your clock, under way, and held up. Plain text, to
 * read out or paste anywhere; nothing is sent to any model.
 */
export function StandupAnswer({ workspaceId }: { workspaceId: string }) {
  const [since] = useState(() => standupSince(new Date()).toISOString());
  const standup = useQuery({
    queryKey: ['standup', workspaceId, since],
    queryFn: () => call(contracts['today.standup'], { params: { workspaceId }, query: { since } }),
    retry: false,
  });
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copy !== 'copied') return;
    const reset = setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => clearTimeout(reset);
  }, [copy]);

  if (standup.isPending) return <p className="text-sm text-faint">Looking…</p>;
  if (standup.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        Could not read your work just now.
      </p>
    );
  }
  const text = standupText(standup.data);
  return (
    <div className="space-y-2">
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface p-3 font-sans text-sm text-content">
        {text}
      </pre>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Copy the standup"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopy('copied'),
              () => setCopy('failed'),
            )
          }
          className="min-h-6 rounded-md border border-line px-3 py-1 text-xs text-content transition hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {copy === 'copied' ? 'Copied' : 'Copy'}
        </button>
        <p role="status" className="text-xs text-muted">
          {copy === 'copied' ? 'Standup copied.' : ''}
          {copy === 'failed' ? 'Could not copy. Select the words to copy them.' : ''}
        </p>
      </div>
    </div>
  );
}
