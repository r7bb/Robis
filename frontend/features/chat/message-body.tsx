'use client';

import { contracts, splitDecisionKeys } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { LinkedText } from '../../components/linked-text.tsx';
import { call } from '../../lib/api.ts';
import { splitIssueKeys } from '../../lib/issue-keys.ts';
import { boardHref, PEEK_PARAM, withParam } from '../../lib/links.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { DecisionKeyLink } from '../decisions/decision-key-link.tsx';
import { MentionText } from '../feed/mention-text.tsx';
import { IssueHoverCard, issueKeyQuery, useIssueHoverCard } from './issue-hover-card.tsx';

/**
 * A message's text, with each web address a link, each issue key in it
 * (REL-4) a link that opens the issue over its board, each decision key
 * (DEC-12) a link to the decision (a board's own key wins, should a board
 * be called DEC), and each @name of a
 * member marked. Text only, never markup: a message is the most
 * attacker-controlled string in the product, so it is split, not parsed.
 */
export function MessageBody({ workspaceId, body }: { workspaceId: string; body: string }) {
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  const prefixes = useMemo(
    () => new Set((projects.data?.projects ?? []).map((project) => project.key.toUpperCase())),
    [projects.data],
  );
  // Each @name of a member marked and linked, as on the feed.
  const { people } = usePeople(workspaceId);
  const me = useMyId();

  // Web addresses first, so a key or a handle inside one stays part of it.
  return (
    <LinkedText
      text={body}
      renderText={(words) =>
        splitIssueKeys(words, prefixes).map((part, index) =>
          'key' in part ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
            <IssueKeyLink key={index} workspaceId={workspaceId} issueKey={part.key} />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
            <span key={index}>
              {splitDecisionKeys(part.text).map((piece, at) =>
                'decisionKey' in piece ? (
                  <DecisionKeyLink
                    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
                    key={at}
                    workspaceId={workspaceId}
                    decisionKey={piece.decisionKey}
                  />
                ) : (
                  <MentionText
                    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one message never reorder
                    key={at}
                    text={piece.text}
                    workspaceId={workspaceId}
                    people={people}
                    me={me}
                  />
                ),
              )}
            </span>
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
