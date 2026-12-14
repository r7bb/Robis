/**
 * What demo:day's teammates say to and about the owner, and what they put
 * on their profiles: written lines, no model behind them. `@{me}` stands
 * for the owner's username, filled in when said. Plain words, no em or en
 * dashes.
 */

/** Where the owner's handle goes in a mention line. */
export const ME = '@{me}';

/** Chat lines that name the owner. */
export const MENTION_CHAT: readonly string[] = [
  `${ME} do you have ten minutes before standup? Quick question on the sync work.`,
  `${ME} the staging build is green again, over to you for the sign-off.`,
  `Shall we ask ${ME}? He knows how the board ordering works.`,
  `${ME} could you look at my review when you get a moment? No rush before lunch.`,
  `${ME} the customer call moved to this afternoon, does that still work?`,
  `Thanks ${ME}, that fix made the morning much calmer.`,
  `${ME} I left a question on the launch plan for you.`,
  `${ME} are we still cutting the release on Thursday?`,
];

/** Issue comments that name the owner. */
export const MENTION_ISSUE_COMMENTS: readonly string[] = [
  `${ME} this one is yours now, I added the steps to reproduce above.`,
  `${ME} can you confirm the expected behaviour here before I write the test?`,
  `${ME} this is due soon, shout if anything is in the way.`,
  `Looping in ${ME}, who wrote the original version of this.`,
  `${ME} I could not reproduce it on Safari; could you try on your machine?`,
  `${ME} the design is agreed, so this is ready to pick up.`,
];

/** Comments on Feed posts that name the owner. */
export const MENTION_POST_COMMENTS: readonly string[] = [
  `${ME} worth a look, this touches what you are doing this week.`,
  `Nice. ${ME} we should show this at the demo on Thursday.`,
  `${ME} this answers the question from yesterday's sync.`,
  `${ME} agreed, and the numbers back it up.`,
  `${ME} could you add the link to the runbook here?`,
  `Great write up. ${ME} you will want to read the second half.`,
];

/** A text story, with the colour it is shown on. */
export type StoryLine = { body: string; tone: 'dusk' | 'sea' | 'forest' | 'ember' | 'ink' };

export const STORIES: readonly StoryLine[] = [
  { body: 'First coffee, then the release checklist. Good morning!', tone: 'ember' },
  { body: 'Pairing on the sync queue all morning. It is behaving.', tone: 'sea' },
  { body: 'Board cleared of everything overdue. Small victories.', tone: 'forest' },
  { body: 'Working from the library today, it is very quiet.', tone: 'dusk' },
  { body: 'Design review in an hour. Bring opinions and biscuits.', tone: 'ink' },
  { body: 'Shipped the empty states. Go and file something!', tone: 'forest' },
];

/** What each teammate says about themselves, the same in every workspace. */
export const PROFILES: Readonly<Record<string, { title: string; bio: string; workingOn: string }>> =
  {
    'alex@robis.test': {
      title: 'Engineering lead',
      bio: 'Keeps the board honest and the builds green. Ask me about offline sync.',
      workingOn: 'The sync queue and the next release',
    },
    'john@robis.test': {
      title: 'Backend engineer',
      bio: 'APIs, Postgres and the occasional late night with a query plan.',
      workingOn: 'Faster search across issues and documents',
    },
    'mia@robis.test': {
      title: 'Product designer',
      bio: 'Designs the quiet parts: empty states, focus rings, the words on buttons.',
      workingOn: 'The new onboarding tour',
    },
  };

/** The day's meetings, in the order they are held. */
export const MEETINGS: readonly { title: string; agenda: string; minutes: number }[] = [
  {
    title: 'Daily standup',
    agenda: 'What moved yesterday, what is next, what is in the way.',
    minutes: 15,
  },
  {
    title: 'Release planning',
    agenda: 'Agree what makes the cut for the next release and who owns each part.',
    minutes: 45,
  },
  {
    title: 'Design review: onboarding tour',
    agenda: 'Walk through the latest screens and settle the open questions.',
    minutes: 30,
  },
];

/** A line from `bank` with the owner's handle filled in. */
export function naming(line: string, username: string): string {
  return line.replaceAll(ME, `@${username}`);
}
