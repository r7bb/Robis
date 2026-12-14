/**
 * The part of demo:day about the owner, the person watching: work given to
 * them across the workspaces, due over the coming days and some already
 * late; teammates naming them in chat, on issues and on the Feed, so the
 * inbox has unread mentions; and the day's meetings, which they attend.
 * All of it dated today.
 */

import { someoneElsesPost } from './actions.ts';
import type { Log, Signed } from './crew.ts';
import {
  MEETINGS,
  MENTION_CHAT,
  MENTION_ISSUE_COMMENTS,
  MENTION_POST_COMMENTS,
  naming,
} from './day-content.ts';
import { DUE_SLOTS, dueOn, localMidnight, meetingStarts } from './day-dates.ts';
import {
  attempt,
  type BoardIssue,
  breathe,
  isOpen,
  issuesOf,
  type Place,
  shuffled,
  worker,
} from './day-place.ts';
import { pickFresh, pickOne, remember } from './plan.ts';

/** The owner as demo:day needs them: their session and their @handle. */
export type Owner = Signed & { username: string };

const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const base = (place: Place) => `/workspaces/${place.workspaceId}`;

/** A fresh line from `bank`, naming the owner. */
function line(place: Place, bank: readonly string[], owner: Owner): string {
  const picked = pickFresh(bank, place.world.recent, place.world.random);
  place.world.recent = remember(place.world.recent, picked);
  return naming(picked, owner.username);
}

/** Which of the due slots each workspace takes: in turn, so every workspace has some. */
function slotsFor(places: readonly Place[]) {
  return DUE_SLOTS.map((slot, i) => ({ slot, place: places[i % places.length]! }));
}

/**
 * Give open issues to the owner, each with its due day and priority, as a
 * teammate would. Issues not theirs yet first. Says which were given.
 */
export async function assignToOwner(places: readonly Place[], owner: Owner, log: Log) {
  const given: { place: Place; issue: BoardIssue }[] = [];
  const now = new Date();
  for (const place of places) {
    const mine = slotsFor(places).filter((s) => s.place === place);
    const giver = worker(place);
    if (!giver || mine.length === 0) continue;
    const open = shuffled((await issuesOf(giver, place.world)).filter(isOpen), place.world.random);
    const candidates = [
      ...open.filter((i) => i.assigneeId !== owner.userId),
      ...open.filter((i) => i.assigneeId === owner.userId),
    ];
    for (const [i, { slot }] of mine.entries()) {
      const issue = candidates[i];
      if (!issue) break;
      const ok = await attempt(
        `giving ${issue.key} to ${owner.name}`,
        async () => {
          await giver.call('PATCH', `${base(place)}/issues/${issue.id}`, {
            assigneeId: owner.userId,
            dueOn: dueOn(now, slot),
            priority: slot.priority,
          });
          return true;
        },
        false,
        log,
      );
      if (ok) given.push({ place, issue });
      await breathe(place.world.random);
    }
    log(
      `${giver.name} gave ${given.filter((g) => g.place === place).length} issues to ${owner.name} in ${place.name}`,
    );
  }
  return given;
}

/** A teammate names the owner in a chat room. */
async function chatMention(place: Place, owner: Owner) {
  const speaker = pickOne(place.people, place.world.random);
  if (!speaker) return false;
  const { channels } = await speaker.call<{ channels: { id: string; name: string }[] }>(
    'GET',
    `${base(place)}/channels`,
  );
  const channel = pickOne(channels, place.world.random);
  if (!channel) return false;
  await speaker.call('POST', `${base(place)}/channels/${channel.id}/messages`, {
    body: line(place, MENTION_CHAT, owner),
  });
  return true;
}

/** A teammate names the owner on an issue given to them, or any open one. */
async function issueMention(place: Place, owner: Owner, given: readonly BoardIssue[]) {
  const speaker = pickOne(place.people, place.world.random);
  if (!speaker) return false;
  const issue =
    pickOne(given, place.world.random) ??
    pickOne((await issuesOf(speaker, place.world)).filter(isOpen), place.world.random);
  if (!issue) return false;
  await speaker.call('POST', `${base(place)}/issues/${issue.id}/comments`, {
    body: line(place, MENTION_ISSUE_COMMENTS, owner),
  });
  return true;
}

/** A teammate names the owner under someone's post on the Feed. */
async function postMention(place: Place, owner: Owner) {
  const speaker = pickOne(place.people, place.world.random);
  if (!speaker) return false;
  const post = await someoneElsesPost(speaker, place.world);
  if (!post) return false;
  await speaker.call('POST', `${base(place)}/posts/${post.id}/comments`, {
    body: line(place, MENTION_POST_COMMENTS, owner),
  });
  return true;
}

/** Each workspace names the owner twice in chat, once on an issue and once on the Feed. */
export async function mentionOwner(
  place: Place,
  owner: Owner,
  given: readonly BoardIssue[],
  log: Log,
): Promise<number> {
  const steps = [
    () => chatMention(place, owner),
    () => chatMention(place, owner),
    () => issueMention(place, owner, given),
    () => postMention(place, owner),
  ];
  let said = 0;
  for (const step of steps) {
    if (await attempt(`a mention in ${place.name}`, step, false, log)) said += 1;
    await breathe(place.world.random);
  }
  log(`${place.name}: ${said} mentions of @${owner.username}`);
  return said;
}

type Meeting = { id: string; title: string };

/** The titles of the owner's meetings today. */
async function meetingsToday(owner: Owner): Promise<string[]> {
  const from = localMidnight(new Date());
  const to = localMidnight(new Date(), 1);
  const { meetings } = await owner.call<{ meetings: Meeting[] }>(
    'GET',
    `/me/meetings?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
  );
  return meetings.map((m) => m.title);
}

/** One of the day's meetings, called by a teammate, everyone here invited and coming. */
async function hold(place: Place, owner: Owner, index: number, startsAt: Date, log: Log) {
  const spec = MEETINGS[index]!;
  const organiser = worker(place);
  if (!organiser) return false;
  const { meeting } = await organiser.call<{ meeting: Meeting }>(
    'POST',
    `${base(place)}/meetings`,
    {
      title: spec.title,
      agenda: spec.agenda,
      startsAt: startsAt.toISOString(),
      durationMinutes: spec.minutes,
      attendeeIds: [owner.userId, ...place.people.map((p) => p.userId)],
      timeZone: TIME_ZONE,
    },
  );
  const coming = [owner, ...place.people.filter((p) => p !== organiser)];
  for (const person of coming) {
    await person.call('POST', `${base(place)}/meetings/${meeting.id}/response`, {
      response: 'yes',
    });
  }
  log(
    `${organiser.name} called ${spec.title} at ${startsAt.toTimeString().slice(0, 5)} in ${place.name}`,
  );
  return true;
}

/** Today's three meetings, those the owner does not already have, one per workspace in turn. */
export async function meetToday(places: readonly Place[], owner: Owner, log: Log): Promise<number> {
  const already = await meetingsToday(owner);
  const starts = meetingStarts(new Date());
  let held = 0;
  for (const [i, spec] of MEETINGS.entries()) {
    if (already.includes(spec.title)) continue;
    const place = places[i % places.length]!;
    const ok = await attempt(
      `the meeting ${spec.title}`,
      () => hold(place, owner, i, starts[i]!, log),
      false,
      log,
    );
    if (ok) held += 1;
  }
  return held;
}
