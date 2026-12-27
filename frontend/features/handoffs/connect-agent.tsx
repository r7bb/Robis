'use client';

import { useEffect, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { connectSnippets, mcpUrl, type SnippetKind } from './connect-snippets.ts';

const SNIPPET_WORDS = {
  http: { title: 'handoff.connect.httpTitle', hint: 'handoff.connect.httpHint' },
  bridge: { title: 'handoff.connect.bridgeTitle', hint: 'handoff.connect.bridgeHint' },
  check: { title: 'handoff.connect.checkTitle', hint: 'handoff.connect.checkHint' },
} as const satisfies Record<SnippetKind, { title: string; hint: string }>;

/** A block of text to paste, with its own Copy button. */
function CopyBlock({ label, text }: { label: string; text: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <figure className="relative m-0">
      <figcaption className="sr-only">{label}</figcaption>
      <pre
        // Scrolls sideways for long lines, so a keyboard can reach it.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must take focus to scroll by keyboard
        tabIndex={0}
        className="max-h-56 overflow-auto whitespace-pre rounded-lg border border-line bg-surface px-3 py-2 pr-16 font-mono text-[11px] leading-relaxed text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {text}
      </pre>
      <button
        type="button"
        onClick={() => void copy(text)}
        className="absolute right-1.5 top-1.5 rounded-md border border-line bg-raised px-2 py-0.5 text-[11px] text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span aria-live="polite">
          {said === 'copied'
            ? t('agents.copied')
            : said === 'failed'
              ? t('copy.failed')
              : t('agents.copy')}
        </span>
      </button>
    </figure>
  );
}

/**
 * Connect your coding agent: this workspace's MCP address, configuration
 * to paste in a few common shapes, and a prompt that sets the agent to
 * work through what was handed to it. With a token just made, it is filled
 * in; otherwise a placeholder stands where the person pastes their own.
 */
export function ConnectAgentPanel({
  workspaceId,
  token = null,
}: {
  workspaceId: string;
  /** A secret just issued, shown this once; null for the placeholder. */
  token?: string | null;
}) {
  const { t } = useT();
  // The address is this site's own, read once mounted so the server render matches.
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const url = mcpUrl(origin, workspaceId);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-pretty text-muted">{t('handoff.connect.lead')}</p>
      <CopyBlock label={t('handoff.connect.address')} text={url} />
      {token ? (
        <p className="text-pretty text-xs text-amber-300">{t('handoff.connect.tokenOnce')}</p>
      ) : (
        <p className="text-pretty text-xs text-muted">{t('handoff.connect.tokenWhere')}</p>
      )}
      {connectSnippets(url, token).map((snippet) => (
        <div key={snippet.kind} className="space-y-1">
          <p className="text-xs font-medium text-content">{t(SNIPPET_WORDS[snippet.kind].title)}</p>
          <p className="text-pretty text-xs text-muted">{t(SNIPPET_WORDS[snippet.kind].hint)}</p>
          <CopyBlock label={t(SNIPPET_WORDS[snippet.kind].title)} text={snippet.text} />
        </div>
      ))}
      <div className="space-y-1">
        <p className="text-xs font-medium text-content">{t('handoff.connect.promptTitle')}</p>
        <p className="text-pretty text-xs text-muted">{t('handoff.connect.promptHint')}</p>
        <CopyBlock label={t('handoff.connect.promptTitle')} text={t('handoff.prompt')} />
      </div>
    </div>
  );
}
