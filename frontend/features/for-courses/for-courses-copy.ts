import type { Tint } from '../../lib/tints.ts';
import { REPO } from '../landing/repo.ts';

/**
 * The words of the page for course teams (`/for-courses`), kept as plain
 * data so the tests can hold each claim to the What's new entry that
 * shipped it (tests/for-courses.test.ts) and check the copy without React.
 *
 * Written for instructors deciding whether to run a group project in
 * Robis: what happens over a term, what they see and never see, what the
 * students keep, and the limits, said plainly.
 */

export const FOR_COURSES_PATH = '/for-courses';

/** The instructor's walk through a term, in the repository's docs. */
export const COURSE_GUIDE = `${REPO}/blob/main/docs/COURSE_GUIDE.md`;

export const HERO = {
  title: 'Group projects, with the work on the record',
  lead: 'Students run their project in Robis. You see what they agreed to share, as counts, never a score.',
  guide: 'Read the course guide',
} as const;

export type TermMoment = {
  /** A verb and its object: what happens at this point in the term. */
  readonly label: string;
  readonly line: string;
  readonly tint: Tint;
  /** The title of the What's new entry that shipped it. */
  readonly entry: string;
};

export const TERM_TITLE = 'A term in Robis';

export const TERM: readonly TermMoment[] = [
  {
    label: 'Set up the course',
    line: 'A name, a term and an optional code. Co-instructors are asked by address and say yes themselves.',
    tint: 'lime',
    entry:
      'Courses: many teams under one instructor, teams formed from a roster, and each team’s health',
  },
  {
    label: 'Form the teams',
    line: 'Paste a roster and Robis proposes teams by skills and free times alone. The roster is deleted once the teams are made.',
    tint: 'sky',
    entry:
      'Courses: many teams under one instructor, teams formed from a roster, and each team’s health',
  },
  {
    label: 'Do the work',
    line: 'Each team gets a board, chat, documents and meetings, and records its decisions where they were made.',
    tint: 'sage',
    entry: 'Decisions from meeting notes, retrospectives, and your own answer in a check in',
  },
  {
    label: 'Check in',
    line: 'Every few weeks each student says how it is going with each teammate. Results are counts, never who said what.',
    tint: 'amber',
    entry: 'Team check ins every few weeks, with results as counts and never who',
  },
  {
    label: 'Hand it in',
    line: 'A board report to print or save as a PDF, and a signed page of each student’s own counts if they publish one.',
    tint: 'coral',
    entry: 'A board’s report to hand in, and handing on your work when you join or leave',
  },
];

export const SIGHT_TITLE = 'What you see, and what you never do';

export const SIGHT_LEAD =
  'Each student is asked first, and can say no and stay in the team. Every page you open is written to the team’s activity, so they see each look.';

export const YOU_SEE: readonly string[] = [
  'Contribution counts for each student who said yes',
  'Each check in round, as counts for the whole team',
  'The team’s decisions, without who made them',
  'Four health signals per team, each with a day, which the team sees too',
];

export const YOU_NEVER_SEE: readonly string[] = [
  'A rating, a note, or who rated whom',
  'Anything of a student who has not said yes, beyond their name',
  'Retrospective cards, since they show who wrote them',
  'A score, a rank, or counts added up into one number',
];

export const PROOF_TITLE = 'Students keep the proof';

export const PROOF_LEAD =
  'At the end of the term a student can publish a page of their own counts for a CV or an application. Robis signs it, so anyone can check it without asking Robis.';

export const PROOF_POINTS: readonly { readonly label: string; readonly line: string }[] = [
  { label: 'Off until they publish', line: 'Nothing is public until the student chooses it.' },
  {
    label: 'Theirs alone',
    line: 'Counts and kinds of work, never titles, documents or teammates.',
  },
  {
    label: 'Checkable later',
    line: 'A downloaded copy stays checkable against the published key, even after the page is taken down.',
  },
];

export const PROOF_ENTRY = 'Publish a signed proof of your work that anyone can check';

export const PROOF_CHECK = { label: 'Check a proof', href: '/proof/verify' } as const;

export const LIMITS_TITLE = 'Before you choose it';

/** What Robis is not, yet, so an instructor decides with the whole picture. */
export const LIMITS: readonly { readonly label: string; readonly line: string }[] = [
  {
    label: 'Small and open',
    line: 'Robis is a portfolio project run by one person on one computer. The code is open to read, and the status page shows each outage.',
  },
  {
    label: 'No LMS link yet',
    line: 'There is no Canvas, Moodle or Blackboard connection. Rosters come in as a pasted list.',
  },
  {
    label: 'Two languages',
    line: 'English and Spanish. The Spanish has not yet had a native speaker’s review.',
  },
  {
    label: 'Invites by email',
    line: 'Team invitations go out within daily limits, so inviting a large course can take more than a day.',
  },
];
