'use client';

import { hasMessageBlocks, splitDecisionKeys, splitMentions } from '@robis/shared';
import { Fragment, type ReactNode } from 'react';
import { DecisionKeyLink } from '../features/decisions/decision-key-link.tsx';
import type { CommentMention } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { FormattedText } from './formatted-text.tsx';

/**
 * A comment's words, its light formatting drawn (bold, italic, code,
 * links, and fenced code, quotes and lists), with its `@handles` marked,
 * and each decision key (DEC-12) a link to the decision: on an issue, and
 * on a document. Addresses and marks are read first, so a handle inside a
 * link stays part of it.
 */
export function Mentions({
  workspaceId,
  text,
  mentions,
}: {
  workspaceId: string;
  text: string;
  mentions: readonly CommentMention[];
}) {
  const { t } = useT();
  const byHandle = new Map(mentions.map((mention) => [mention.handle, mention]));
  const nowHandle = (name: string) => t('comment.nowHandle', { name });
  // Decision keys first, then names in the words between, as the server reads them (`namingWords`).
  const withKeys = (words: string) =>
    splitDecisionKeys(words).map((piece, index) =>
      'decisionKey' in piece ? (
        <DecisionKeyLink
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          key={index}
          workspaceId={workspaceId}
          decisionKey={piece.decisionKey}
        />
      ) : (
        // biome-ignore lint/suspicious/noArrayIndexKey: as above
        <Fragment key={index}>{marked(piece.text, byHandle, nowHandle)}</Fragment>
      ),
    );
  return <FormattedText text={text} renderWords={withKeys} />;
}

/** The box a comment's words sit in: a `<p>`, or a `<div>` when they hold a block of their own. */
export function CommentBody({ body, children }: { body: string; children: ReactNode }) {
  const Words = hasMessageBlocks(body) ? 'div' : 'p';
  return (
    <Words className="mt-2 whitespace-pre-wrap break-words text-sm text-muted">{children}</Words>
  );
}

/**
 * Highlight each `@handle` that meant someone, as written, and say who it
 * is now when they have changed their name since.
 *
 * The split comes from `@robis/shared` rather than a regex here, and only
 * handles the server resolved when the comment was written are marked, so
 * what is highlighted is exactly who was notified.
 */
function marked(
  text: string,
  byHandle: ReadonlyMap<string, CommentMention>,
  nowHandle: (name: string) => string,
) {
  return (
    <>
      {splitMentions(text).map((segment, index) => {
        const mention = segment.handle ? byHandle.get(segment.handle) : undefined;
        if (!mention) {
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          return <Fragment key={index}>{segment.text}</Fragment>;
        }
        const renamed = mention.username !== mention.handle;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered wholesale, so the index is the only identity available.
          <span key={index} className="rounded bg-accent/15 px-1 text-accent-soft">
            {segment.text}
            {renamed ? (
              <span className="ml-1 text-xs text-muted">{nowHandle(mention.username)}</span>
            ) : null}
          </span>
        );
      })}
    </>
  );
}
