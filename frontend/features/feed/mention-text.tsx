'use client';

import { splitMentions } from '@robis/shared';
import Link from 'next/link';
import { useMemo } from 'react';
import type { Member } from '../../lib/api.ts';
import { personHref } from '../../lib/links.ts';

/**
 * Words from the feed with each @username of a member marked and linked to
 * their profile, the way the server reads them to tell whoever is named.
 * A handle that is nobody here stays plain text.
 */
export function MentionText({
  text,
  workspaceId,
  people,
}: {
  text: string;
  workspaceId: string;
  people: ReadonlyMap<string, Member>;
}) {
  const byHandle = useMemo(
    () => new Map([...people.values()].map((member) => [member.username.toLowerCase(), member])),
    [people],
  );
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
            className="rounded bg-accent/15 px-1 text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {segment.text}
          </Link>
        );
      })}
    </>
  );
}
