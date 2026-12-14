/**
 * Spaces in demo:day: the burst asks questions in a random space, and a
 * random reply seldom finds them, so here every unanswered thread gets an
 * answer or two from teammates, and whoever asked marks the one that helped.
 */

import { SPACE_REPLIES } from './content.ts';
import type { Log } from './crew.ts';
import { attempt, breathe, type Place } from './day-place.ts';
import { pickFresh, pickOne, remember } from './plan.ts';

type Thread = { id: string; title: string; authorId: string; kind: string; replyCount: number };

/** At most this many threads answered per workspace in one run. */
const THREADS_ANSWERED = 4;
/** How often a second teammate chimes in. */
const SECOND_REPLY_CHANCE = 0.5;

const base = (place: Place) => `/workspaces/${place.workspaceId}`;

/** Threads with no reply yet, in every space here. */
async function unanswered(place: Place): Promise<Thread[]> {
  const reader = place.people[0];
  if (!reader) return [];
  const { spaces } = await reader.call<{ spaces: { id: string }[] }>(
    'GET',
    `${base(place)}/spaces`,
  );
  const lists = await Promise.all(
    spaces.map((space) =>
      reader.call<{ threads: Thread[] }>(
        'GET',
        `${base(place)}/spaces/${space.id}/threads?sort=unanswered`,
      ),
    ),
  );
  return lists.flatMap(({ threads }) => threads.filter((t) => t.replyCount === 0));
}

/** A teammate other than `notId` replies; the reply's id. */
async function reply(place: Place, thread: Thread, notId: string): Promise<string | null> {
  const replier = pickOne(
    place.people.filter((p) => p.userId !== notId),
    place.world.random,
  );
  if (!replier) return null;
  const body = pickFresh(SPACE_REPLIES, place.world.recent, place.world.random);
  place.world.recent = remember(place.world.recent, body);
  const made = await replier.call<{ reply: { id: string } }>(
    'POST',
    `${base(place)}/space-threads/${thread.id}/replies`,
    { body },
  );
  return made.reply.id;
}

/** One thread answered, the answer marked helpful and, for a question, as the answer. */
async function answer(place: Place, thread: Thread): Promise<number> {
  const first = await reply(place, thread, thread.authorId);
  if (!first) return 0;
  const second =
    place.world.random() < SECOND_REPLY_CHANCE ? await reply(place, thread, thread.authorId) : null;
  const asker = place.people.find((p) => p.userId === thread.authorId);
  if (asker) {
    await asker.call('PUT', `${base(place)}/space-reactions/${first}/helpful`);
    if (thread.kind === 'question') {
      await asker.call('PUT', `${base(place)}/space-threads/${thread.id}/answer`, {
        replyId: first,
      });
    }
  }
  return second ? 2 : 1;
}

/** Answer the unanswered threads here; how many replies were written. */
export async function answerThreads(place: Place, log: Log): Promise<number> {
  const threads = await attempt(
    `reading the spaces in ${place.name}`,
    () => unanswered(place),
    [],
    log,
  );
  let replies = 0;
  for (const thread of threads.slice(0, THREADS_ANSWERED)) {
    replies += await attempt(`answering ${thread.title}`, () => answer(place, thread), 0, log);
    await breathe(place.world.random);
  }
  if (replies > 0) log(`${place.name}: ${replies} replies in Spaces`);
  return replies;
}
