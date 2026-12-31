import type { Tint } from '../../lib/tints.ts';

/**
 * How it works on a team that keeps itself on the record (`record.tsx`):
 * decisions, contribution records, check ins with the team charter, and
 * organization mode for an association, a nonprofit or a board of
 * directors. Each tile says what is kept and who sees it, in plain words,
 * and names the What's new entry that shipped it, so
 * the tests can hold each one to an entry that exists
 * (tests/how-it-works-record.test.ts). Plain data, so it is checked
 * without React.
 */

/** The section's anchor on How it works, for the contents and the site search. */
export const RECORD_ANCHOR = 'on-the-record';

type RecordPoint = {
  /** A short label: what this line is about. */
  readonly label: string;
  readonly line: string;
};

export type RecordTile = {
  readonly title: string;
  /** One sentence on what it is for, in the tile's block of colour. */
  readonly lead: string;
  readonly tint: Tint;
  readonly points: readonly RecordPoint[];
  /** Where to find it in the app, once signed in. */
  readonly where: string;
  /** The title of the What's new entry that shipped it. */
  readonly entry: string;
};

export const RECORD_TILES: readonly RecordTile[] = [
  {
    title: 'Decisions',
    lead: 'What the team chose, why, and what it set aside.',
    tint: 'lime',
    points: [
      {
        label: 'What is kept',
        line: 'What was decided, the reasons, each option set aside with why, how sure the team was, an owner and a day to look at it again.',
      },
      {
        label: 'Where it comes from',
        line: 'A chat message, a Space thread, a meeting, an issue or a document, linked as its source. Never a direct message.',
      },
      {
        label: 'Once decided',
        line: 'Its words stay as they were. The page checks them against the activity trail and says if they no longer match. A change of mind is a new decision that replaces it.',
      },
      {
        label: 'Who sees it',
        line: 'Everyone in the workspace, guests too, as they see issues. A source you cannot open shows only what kind it is.',
      },
    ],
    where: 'Decisions in the sidebar, or Record as decision on a message',
    entry: 'Decisions: what was chosen, why, and where it came from',
  },
  {
    title: 'Contribution records',
    lead: 'Who did what, as counts, never a score.',
    tint: 'sky',
    points: [
      {
        label: 'What is kept',
        line: 'Nothing new. A record is worked out when it is opened, from what the team already did: issues finished and filed, reviews, documents, decisions, answers, meetings said yes to and time logged.',
      },
      {
        label: 'How it reads',
        line: 'Each kind of work is its own count, never added up, weighed or ranked. Below ten, it shows the list itself rather than a number.',
      },
      {
        label: 'Plain labels',
        line: 'It says someone said yes to six meetings, never that they attended them.',
      },
      {
        label: 'Who sees it',
        line: 'You always see your own, and members can open a teammate’s. Guests see neither.',
      },
    ],
    where: 'Contribution in the sidebar, under Insights',
    entry: 'A contribution record for each person, in counts, never a score',
  },
  {
    title: 'Check ins and the charter',
    lead: 'Agree how you work, then say how it is going.',
    tint: 'amber',
    points: [
      {
        label: 'Check ins',
        line: 'Off until an admin turns them on. Every few weeks each member says what they did, what got in their way, and yes, partly or no for each teammate.',
      },
      {
        label: 'Your results',
        line: 'How your teammates answered about you, as counts with their notes, never who said what. With fewer than three answers, only that they answered.',
      },
      {
        label: 'The charter',
        line: 'Roles, how often you meet, how you decide and what happens when a deadline slips. Everyone agrees to it, and when its words change, everyone is asked again.',
      },
    ],
    where: 'Check ins in the sidebar once they are on; a document’s More menu, Make team charter',
    entry: 'Team check ins every few weeks, with results as counts and never who',
  },
  {
    title: 'Organization mode',
    lead: 'For an association, a nonprofit or a board of directors, whose officers change.',
    tint: 'sage',
    points: [
      {
        label: 'One setting',
        line: 'This is a member organization turns on, together: seats with terms and a binder each, handovers between holders, motions and votes in meetings, minutes approved by a motion, and yearly dates that land on whoever holds the seat.',
      },
      {
        label: 'Two templates',
        line: 'Association adds a President, Treasurer, Secretary and Events lead, each with a vote. Board of directors adds a President, Vice president, Treasurer and Secretary, three Directors who vote, and a majority for quorum. Both add five yearly dates, from the annual return to inducting new officers, each to be moved to your organization’s own day. Using one again adds only what is missing.',
      },
      {
        label: 'Off again',
        line: 'Turning it off hides all of it and deletes nothing; turning it on brings it back as it was. Each change, and each template used, is in the activity trail.',
      },
      {
        label: 'Who decides',
        line: 'Admins and owners turn it on or off; agents never do. Everyone in the workspace, guests too, reads the seats and who holds them.',
      },
    ],
    where: 'Workspace settings, Features, This is a member organization',
    entry: 'Organization mode, with a club and a student government template',
  },
];
