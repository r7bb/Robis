'use client';

import { type ChatProvider, isChatMessageLink } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The Slack or Discord message a decision was recorded from (X3), as a
 * link back to it on that app's own pages. Only what was stored: the app
 * and the link, never the message again. A link that is not Slack's or
 * Discord's own page is not shown as one.
 */

const FROM: Record<ChatProvider, MessageKey> = {
  slack: 'decision.fromSlack',
  discord: 'decision.fromDiscord',
};

export function ChatSourceLine({
  source,
}: {
  source: { provider: ChatProvider; link: string | null };
}) {
  const { t } = useT();
  const words = t(FROM[source.provider]);
  const link = source.link && isChatMessageLink(source.provider, source.link) ? source.link : null;
  return (
    <li className="text-sm">
      {link ? (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="text-content underline-offset-2 hover:underline"
        >
          {words}
          <span className="sr-only"> {t('decision.opensElsewhere')}</span>
        </a>
      ) : (
        <span className="text-content">{words}</span>
      )}
    </li>
  );
}
