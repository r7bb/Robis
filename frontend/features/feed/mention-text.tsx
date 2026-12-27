'use client';

import { splitMentions } from '@robis/shared';
import Link from 'next/link';
import { type ReactNode, useMemo } from 'react';
import { LinkedText } from '../../components/linked-text.tsx';
import type { Member } from '../../lib/api.ts';
import { personHref } from '../../lib/links.ts';

/**
 * Words (the feed, chat) with each @username of a member marked and linked
 * to their profile, the way the server reads them to tell whoever is named;
 * the reader's own name a little stronger. A handle that is nobody here
 * stays plain text. Web addresses are links, found first so a handle inside
 * one is never read as a person.
 */
export function MentionText({
  text,
  workspaceId,
  people,
  me = null,
}: {
  text: string;
  workspaceId: string;
  people: ReadonlyMap<string, Member>;
  /** The reader: their own name stands out a little more. */
  me?: string | null;
}) {
  const mentions = useMentionMarks(workspaceId, people, me);
  return <LinkedText text={text} renderText={mentions} />;
}

/**
 * Marks each @username of a member in words already split from any web
 * address, as `MentionText` does, for text that finds its addresses itself.
 */
export function useMentionMarks(
  workspaceId: string,
  people: ReadonlyMap<string, Member>,
  me: string | null = null,
): (words: string) => ReactNode {
  const byHandle = useMemo(
    () => new Map([...people.values()].map((member) => [member.username.toLowerCase(), member])),
    [people],
  );
  return (words) => marked(words, byHandle, workspaceId, me);
}

function marked(
  text: string,
  byHandle: ReadonlyMap<string, Member>,
  workspaceId: string,
  me: string | null,
) {
  return (
    <>
      {splitMentions(text).map((segment, index) => {
        const member = segment.handle ? byHandle.get(segment.handle) : undefined;
        if (!member) return segment.text;
        return (
          <Link
            // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered whole
            key={index}
            href={personHref(workspaceId, member.userId)}
            title={member.name}
            className={`rounded px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              member.userId === me
                ? 'bg-accent/30 font-medium text-content'
                : 'bg-accent/15 text-accent-soft'
            }`}
          >
            {segment.text}
          </Link>
        );
      })}
    </>
  );
}
