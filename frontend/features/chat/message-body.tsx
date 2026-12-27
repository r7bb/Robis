'use client';

import { splitDecisionKeys } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import { FormattedText } from '../../components/formatted-text.tsx';
import { boardHref, PEEK_PARAM, withParam } from '../../lib/links.ts';
import { useBoardPrefixes } from '../../lib/use-board-prefixes.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { DecisionKeyLink } from '../decisions/decision-key-link.tsx';
import { useMentionMarks } from '../feed/mention-text.tsx';
import { IssueHoverCard, issueKeyQuery, useIssueHoverCard } from './issue-hover-card.tsx';

/**
 * A message's text, its light formatting drawn (bold, italic, code,
 * links, and fenced code, quotes and lists), with each web address a
 * link, each issue key in it (REL-4) a link that opens the issue over its
 * board, each decision key (DEC-12) a link to the decision (a board's own
 * key wins, should a board be called DEC), and each @name of a member
 * marked. Text only, never markup: a message is the most
 * attacker-controlled string in the product, so it is split into React
 * elements (`formatted-text.tsx`), never handed over as HTML.
 */
export function MessageBody({
  workspaceId,
  body,
  blocks = true,
}: {
  workspaceId: string;
  body: string;
  /** False inside a `<p>` (a poll's question): lists, quotes and code stay as typed. */
  blocks?: boolean;
}) {
  const prefixes = useBoardPrefixes(workspaceId);
  // Each @name of a member marked and linked, as on the feed.
  const { people } = usePeople(workspaceId);
  const me = useMyId();
  const mentions = useMentionMarks(workspaceId, people, me);

  // Addresses and marks first, so a key or a handle inside a link stays part of it.
  return (
    <FormattedText
      text={body}
      prefixes={prefixes}
      blocks={blocks}
      renderIssue={(key) => <IssueKeyLink workspaceId={workspaceId} issueKey={key} />}
      renderWords={(words) =>
        splitDecisionKeys(words).map((piece, at) =>
          'decisionKey' in piece ? (
            <DecisionKeyLink
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
              key={at}
              workspaceId={workspaceId}
              decisionKey={piece.decisionKey}
            />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
            <Fragment key={at}>{mentions(piece.text)}</Fragment>
          ),
        )
      }
    />
  );
}

/**
 * One key: looked up when pressed, then the issue opens over its board.
 * Rested on, or reached by keyboard, it shows a card with the issue's
 * title, status, assignee, due day and whether it is blocked.
 */
function IssueKeyLink({ workspaceId, issueKey }: { workspaceId: string; issueKey: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [missing, setMissing] = useState(false);
  const card = useIssueHoverCard();

  async function open() {
    card.close();
    try {
      // The card's own query, so a key already looked at opens at once.
      const { issue } = await queryClient.fetchQuery(issueKeyQuery(workspaceId, issueKey));
      router.push(withParam(boardHref(workspaceId, issue.projectId), '', PEEK_PARAM, issue.id));
    } catch {
      // Deleted since it was written, or never there: say so where it is.
      setMissing(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        {...(missing ? {} : card.triggerProps)}
        title={missing ? `${issueKey} is not an issue here any more` : undefined}
        aria-label={missing ? undefined : `Open ${issueKey}`}
        className={`rounded px-1 font-mono text-[0.85em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
          missing ? 'text-faint line-through' : 'bg-accent/15 text-accent-soft hover:bg-accent/25'
        }`}
      >
        {issueKey}
      </button>
      {card.place && !missing ? (
        <IssueHoverCard
          id={card.id}
          workspaceId={workspaceId}
          issueKey={issueKey}
          place={card.place}
        />
      ) : null}
    </>
  );
}
