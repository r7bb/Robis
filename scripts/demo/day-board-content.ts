/**
 * What the board of a small software company writes in demo:day
 * (day-board.ts): its papers, agendas, motions, registers, resolutions
 * and surveys. Written lines, no model behind them, in British English,
 * with no em or en dashes. Figures are illustrative.
 */

import type { Cast } from './day-board-plan.ts';

/** A paper or other document: its title, who writes it, and its opening text. */
export type BoardDocument = { title: string; writer: Cast; text: string };

export const CEO_REPORT = 'Chief executive’s report to the board';
export const FINANCE_REPORT = 'Finance report: management accounts';
export const HOSTING_PAPER = 'Hosting contract renewal: options paper';
export const CYBER_PAPER = 'Cyber insurance renewal: quotes';
export const AUDIT_TERMS = 'Terms of reference: Audit and risk committee';
export const REMUNERATION_TERMS = 'Terms of reference: Remuneration committee';

export const BOARD_DOCUMENTS: readonly BoardDocument[] = [
  {
    title: CEO_REPORT,
    writer: 'owner',
    text: [
      '## Summary',
      '- Annual recurring revenue grew 6% in the quarter, ahead of plan.',
      '- Two enterprise customers renewed for three years; one renewal is still open.',
      '- The Head of Sales starts next month. Two engineering roles remain open.',
      '',
      '## For the board’s attention',
      '- The open renewal is our largest customer. We expect an answer within four weeks.',
      '- Share options for the Head of Sales are out for written resolution.',
      '',
      '## Product',
      '- Offline mode reached every customer and support tickets fell by 12%.',
      '- Next quarter: board and committee features for larger customers.',
      '',
    ].join('\n'),
  },
  {
    title: FINANCE_REPORT,
    writer: 'john',
    text: [
      '## Headlines',
      '- Revenue for the quarter: £1.42m against a budget of £1.35m.',
      '- Gross margin: 78%, one point above budget.',
      '- Cash at bank: £3.1m, a runway of 19 months at the current spend.',
      '',
      '## Variances',
      '- Hosting ran 9% over budget after the move to a second region.',
      '- Recruitment fees were lower than planned: two roles were filled by referral.',
      '',
      '## Recommendations',
      '- Note the management accounts.',
      '- Approve the hosting renewal set out in the separate paper.',
      '',
    ].join('\n'),
  },
  {
    title: HOSTING_PAPER,
    writer: 'owner',
    text: [
      '## The decision',
      'Renew with our hosting supplier for three years, or for one year while we try a second supplier.',
      '',
      '## Options',
      '- Three years: a 14% discount, with a break clause after two years.',
      '- One year: no discount, and room to move if the trial goes well.',
      '',
      '## Recommendation',
      'Renew for three years with the break clause. The saving is about £48,000 over the term.',
      '',
      '## Interests',
      'Any director with a link to the hosting supplier declares it before the item is discussed.',
      '',
    ].join('\n'),
  },
  {
    title: CYBER_PAPER,
    writer: 'mia',
    text: [
      '## Quotes',
      'Three insurers quoted to renew our cyber insurance.',
      '- Quote A: £18,400 a year for £5m of cover, with a £25,000 excess.',
      '- Quote B: £16,900 a year for £3m of cover, with a £50,000 excess.',
      '- Quote C: £21,000 a year for £5m of cover, with a £10,000 excess.',
      '',
      '## Recommendation',
      'Quote A. Its cover matches our largest customer contracts, and we can carry the excess.',
      '',
    ].join('\n'),
  },
  {
    title: AUDIT_TERMS,
    writer: 'mia',
    text: [
      '## Purpose',
      'To oversee financial reporting, internal controls and the management of risk, and to report to the board after each meeting.',
      '',
      '## Membership',
      'At least two directors. The committee chooses its own chair, who does not chair the board.',
      '',
      '## Meetings',
      'At least three times a year, and always before the annual accounts are approved.',
      '',
      '## Duties',
      '- Review the risk register every quarter.',
      '- Agree the scope of the external audit, and meet the auditors once a year without management.',
      '- Review the policy on raising concerns and how it is used.',
      '',
    ].join('\n'),
  },
  {
    title: REMUNERATION_TERMS,
    writer: 'mia',
    text: [
      '## Purpose',
      'To set pay policy for the executive directors and the senior team, and to recommend share option grants under the scheme.',
      '',
      '## Membership',
      'At least two directors, one of them independent once the board has one.',
      '',
      '## Meetings',
      'At least twice a year, and before the annual pay review.',
      '',
    ].join('\n'),
  },
];

/** An agenda item as planned: who presents it and the paper it rests on, by title. */
export type AgendaPlan = {
  title: string;
  purpose: 'decision' | 'discussion' | 'information';
  minutes: number;
  presenter: Cast | null;
  paper?: string;
  notes?: string;
  consent?: true;
  closed?: true;
};

export const BOARD_MEETING_TITLE = 'Board meeting';
/** Long enough for the agenda, with a little room. */
export const BOARD_MEETING_MINUTES = 120;

export const NEXT_AGENDA: readonly AgendaPlan[] = [
  { title: 'Welcome', purpose: 'information', minutes: 5, presenter: 'owner' },
  {
    title: 'Apologies and declarations of interest',
    purpose: 'information',
    minutes: 5,
    presenter: 'owner',
    notes:
      'Alex has sent apologies and named John as proxy. Declare any interest in today’s items.',
  },
  {
    title: 'Minutes of the last meeting',
    purpose: 'decision',
    minutes: 2,
    presenter: 'mia',
    consent: true,
    notes: 'Submitted for approval. No corrections have come in.',
  },
  {
    title: 'Audit and risk committee terms of reference',
    purpose: 'decision',
    minutes: 2,
    presenter: 'john',
    paper: AUDIT_TERMS,
    consent: true,
    notes:
      'Unchanged from last year apart from the yearly review of the policy on raising concerns.',
  },
  { title: 'Actions from the last meeting', purpose: 'information', minutes: 10, presenter: 'mia' },
  {
    title: 'Chief executive’s report',
    purpose: 'discussion',
    minutes: 20,
    presenter: 'owner',
    paper: CEO_REPORT,
  },
  {
    title: 'Finance report and management accounts',
    purpose: 'discussion',
    minutes: 20,
    presenter: 'john',
    paper: FINANCE_REPORT,
  },
  {
    title: 'Renewal of the hosting supplier contract',
    purpose: 'decision',
    minutes: 15,
    presenter: 'owner',
    paper: HOSTING_PAPER,
    notes:
      'The board is asked to approve a three year renewal with a break clause after two years.',
  },
  {
    title: 'Senior pay review',
    purpose: 'discussion',
    minutes: 15,
    presenter: 'owner',
    closed: true,
    notes: 'Recommendations from the Remuneration committee for next year.',
  },
  { title: 'Any other business', purpose: 'information', minutes: 5, presenter: 'owner' },
];

export const NEXT_PAPERS: readonly string[] = [
  CEO_REPORT,
  FINANCE_REPORT,
  HOSTING_PAPER,
  AUDIT_TERMS,
];

/** Who has read which of today’s papers already. */
export const PAPERS_READ: Readonly<Record<Cast, readonly string[]>> = {
  owner: [CEO_REPORT],
  alex: [],
  john: [FINANCE_REPORT, HOSTING_PAPER],
  mia: [CEO_REPORT, FINANCE_REPORT, HOSTING_PAPER, AUDIT_TERMS],
};

export const PROXY_INSTRUCTIONS =
  'Vote for the hosting renewal as recommended. Abstain on anything new raised under any other business.';

export const LAST_AGENDA: readonly AgendaPlan[] = [
  { title: 'Welcome', purpose: 'information', minutes: 5, presenter: 'owner' },
  {
    title: 'Apologies and declarations of interest',
    purpose: 'information',
    minutes: 5,
    presenter: 'owner',
  },
  {
    title: 'Chief executive’s report',
    purpose: 'discussion',
    minutes: 20,
    presenter: 'owner',
  },
  { title: 'Finance report', purpose: 'discussion', minutes: 20, presenter: 'john' },
  {
    title: 'Cyber insurance renewal',
    purpose: 'decision',
    minutes: 10,
    presenter: 'mia',
    paper: CYBER_PAPER,
  },
  { title: 'Second hosting region', purpose: 'decision', minutes: 15, presenter: 'alex' },
  { title: 'How often the board meets', purpose: 'decision', minutes: 10, presenter: 'owner' },
  { title: 'Any other business', purpose: 'information', minutes: 5, presenter: 'owner' },
];

/** A motion at the last meeting: who moves and seconds it, and how each seat voted. */
export type MotionPlan = {
  text: string;
  mover: Cast;
  seconder: Cast;
  votes: Partial<Record<Cast, 'yes' | 'no' | 'abstain'>>;
  declares?: { who: Cast; note: string };
};

export const LAST_MOTIONS: readonly MotionPlan[] = [
  {
    text: 'That the board approves the management accounts for the last quarter.',
    mover: 'owner',
    seconder: 'john',
    votes: { owner: 'yes', alex: 'yes', john: 'yes' },
  },
  {
    text: 'That the company renews its cyber insurance on Quote A: £18,400 a year for £5m of cover.',
    mover: 'john',
    seconder: 'alex',
    votes: { owner: 'yes', alex: 'yes', john: 'yes' },
  },
  {
    text: 'That the company adds a second hosting region for disaster recovery, at up to £30,000 a year.',
    mover: 'alex',
    seconder: 'owner',
    votes: { owner: 'yes', alex: 'yes' },
    declares: { who: 'john', note: 'A close relative is a director of our hosting supplier.' },
  },
  {
    text: 'That the board meets every two months instead of every month.',
    mover: 'owner',
    seconder: 'alex',
    votes: { owner: 'yes', alex: 'no', john: 'no' },
  },
];

/** An action from the last meeting, made an issue on the board’s own board. */
export type ActionPlan = {
  title: string;
  assignee: Cast;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueInDays: number | null;
};

export const LAST_ACTIONS: readonly ActionPlan[] = [
  {
    title: 'Bring options for the hosting contract renewal to the next meeting',
    assignee: 'john',
    status: 'DONE',
    dueInDays: null,
  },
  {
    title: 'Confirm the cyber insurance cover with the broker',
    assignee: 'mia',
    status: 'DONE',
    dueInDays: null,
  },
  {
    title: 'Brief a search firm to find an independent director',
    assignee: 'owner',
    status: 'IN_PROGRESS',
    dueInDays: 10,
  },
  {
    title: 'Update the risk register after the penetration test',
    assignee: 'alex',
    status: 'TODO',
    dueInDays: 7,
  },
];

/** The issue the security risk is reduced by. */
export const PEN_TEST_ISSUE = {
  title: 'Complete the external penetration test',
  assignee: 'alex' as Cast,
  status: 'IN_PROGRESS' as const,
  dueInDays: 5,
};

/** The last meeting’s notes, before its actions, which are added with their issues’ keys. */
export const LAST_NOTES_OPENING = [
  'Chair: Rohit. Minutes: Mia.',
  '',
  'Chief executive’s report',
  'Revenue ahead of plan. The board asked for a view on the largest renewal before the next meeting.',
  '',
  'Finance report',
  'Hosting over budget after the second region. John to bring the renewal options.',
  '',
  'Actions',
].join('\n');

export const BOARD_PROJECT = {
  name: 'Board actions',
  key: 'BRD',
  description: 'Actions agreed at board meetings, and work that reduces the risks on the register.',
};

export const NEXT_RESOLUTION = {
  text: 'That the company grants share options over 40,000 ordinary shares to the new Head of Sales, on the terms of the existing option scheme.',
  note: 'Recommended by the Remuneration committee. The committee’s note is in the Senior pay review item.',
  rule: 'majority' as const,
};

export const PASSED_RESOLUTION = {
  text: 'That the company opens a second business bank account with another bank to spread its deposits, with the Treasurer and one other director as signatories.',
  note: 'Agreed in principle at the last meeting. Written, so the bank can open the account before the next one.',
  rule: 'unanimous' as const,
};

/** Each person’s own register of interests. */
export const INTERESTS: Readonly<
  Record<
    Cast,
    readonly {
      kind: 'employment' | 'directorship' | 'shareholding' | 'gift' | 'relationship' | 'other';
      description: string;
      since: string | null;
      watchFor?: string;
    }[]
  >
> = {
  owner: [
    {
      kind: 'shareholding',
      description: 'Founder shares in the company, held since it was formed.',
      since: '2021-03-01',
    },
    {
      kind: 'directorship',
      description: 'Unpaid trustee of a regional digital skills charity.',
      since: '2023-04-01',
    },
  ],
  alex: [
    {
      kind: 'shareholding',
      description: 'Share options in the company under the employee scheme.',
      since: '2022-01-10',
    },
    {
      kind: 'employment',
      description:
        'Paid adviser to a university research group on software tools, a few days a year.',
      since: '2024-09-01',
    },
  ],
  john: [
    {
      kind: 'relationship',
      description: 'Brother-in-law is a director of our hosting supplier.',
      since: null,
      watchFor: 'hosting supplier',
    },
    {
      kind: 'gift',
      description: 'Hospitality at a supplier’s industry dinner, worth about £150.',
      since: null,
    },
  ],
  mia: [],
};

/** Who says their register is complete today: John has not yet. */
export const CONFIRMS: readonly Cast[] = ['owner', 'alex', 'mia'];

/** A risk on the register, with its owner. */
export type RiskPlan = {
  title: string;
  description: string;
  likelihood: number;
  impact: number;
  owner: Cast;
  mitigation: string | null;
  status: 'open' | 'mitigating' | 'accepted';
  /** Days from today to review it; below zero is overdue. */
  reviewInDays: number;
  /** Reduced by the penetration test issue. */
  linked?: true;
};

export const RISKS: readonly RiskPlan[] = [
  {
    title: 'Losing our largest customer at renewal',
    description: 'One customer brings 18% of annual recurring revenue, and its renewal is open.',
    likelihood: 3,
    impact: 5,
    owner: 'owner',
    mitigation:
      'Executive sponsor on both sides, a renewal plan agreed with their team, monthly check ins.',
    status: 'mitigating',
    reviewInDays: -2,
  },
  {
    title: 'A security incident exposes customer data',
    description: 'A breach would hurt trust and could breach our customer contracts.',
    likelihood: 2,
    impact: 5,
    owner: 'alex',
    mitigation:
      'External penetration test this quarter, with fixes tracked on the Board actions board.',
    status: 'mitigating',
    reviewInDays: 14,
    linked: true,
  },
  {
    title: 'Cash runway falls below twelve months',
    description: 'If hiring runs ahead of revenue, the runway shortens faster than planned.',
    likelihood: 2,
    impact: 4,
    owner: 'john',
    mitigation:
      'Monthly cash forecast to the board. Hiring paused if runway drops below 15 months.',
    status: 'open',
    reviewInDays: 30,
  },
  {
    title: 'Relying on a single hosting supplier',
    description: 'An outage or a price rise at our one supplier would reach every customer.',
    likelihood: 3,
    impact: 3,
    owner: 'alex',
    mitigation: 'Second region for disaster recovery. A second supplier is too costly for now.',
    status: 'accepted',
    reviewInDays: 90,
  },
  {
    title: 'Key people in the platform team',
    description: 'Two engineers hold most of what we know about the sync engine.',
    likelihood: 3,
    impact: 4,
    owner: 'owner',
    mitigation: null,
    status: 'open',
    reviewInDays: 21,
  },
  {
    title: 'Data protection rules in new markets',
    description: 'Selling outside the UK brings rules on where customer data is kept.',
    likelihood: 2,
    impact: 3,
    owner: 'mia',
    mitigation: 'Legal review before the first contract in each new country.',
    status: 'open',
    reviewInDays: 45,
  },
];

export const SKILLS: readonly { name: string; description: string }[] = [
  { name: 'Finance and audit', description: 'Reading accounts, audit and financial controls.' },
  { name: 'Software and product', description: 'How software products are built, sold and run.' },
  { name: 'Information security', description: 'Keeping customer data safe.' },
  { name: 'Sales and growth', description: 'Selling to larger customers and building a pipeline.' },
  { name: 'People and culture', description: 'Hiring, pay and a healthy team.' },
  { name: 'Legal and governance', description: 'Company law, contracts and how boards work.' },
  { name: 'Risk management', description: 'Spotting, weighing and tracking what could go wrong.' },
  {
    name: 'Investors and fundraising',
    description: 'Raising money and working with shareholders.',
  },
];

/** Each person’s own ratings, 0 none, 1 some, 2 strong, in the order of SKILLS. */
export const SKILL_RATINGS: Readonly<Record<Cast, readonly (0 | 1 | 2)[]>> = {
  owner: [1, 2, 1, 2, 2, 1, 1, 2],
  alex: [0, 2, 2, 1, 1, 0, 1, 0],
  john: [2, 1, 1, 0, 1, 2, 2, 1],
  mia: [1, 0, 0, 0, 2, 2, 1, 0],
};

/** A delegation of authority: to a seat, by name, or to a person. */
export type DelegationPlan = {
  what: string;
  limit: string | null;
  to: { seat: string } | { person: Cast };
  sourceText: string;
  startedDaysAgo: number;
  reviewInDays: number;
};

export const DELEGATIONS: readonly DelegationPlan[] = [
  {
    what: 'Approve spending within the approved budget',
    limit: 'Up to £25,000 a time',
    to: { seat: 'Treasurer' },
    sourceText: 'Scheme of delegation, approved by the board',
    startedDaysAgo: 120,
    reviewInDays: 60,
  },
  {
    what: 'Sign customer contracts on the standard terms',
    limit: 'Up to £100,000 a year, standard terms only',
    to: { person: 'alex' },
    sourceText: 'Scheme of delegation, approved by the board',
    startedDaysAgo: 90,
    reviewInDays: 0,
  },
  {
    what: 'Speak for the company to the press and to investors',
    limit: null,
    to: { seat: 'President' },
    sourceText: 'Board minutes, first meeting of the year',
    startedDaysAgo: 120,
    reviewInDays: 180,
  },
];

export type CommitteePlan = {
  name: string;
  purpose: string;
  chair: Cast;
  members: readonly Cast[];
  terms: string;
  /** Days from today to review its terms of reference; below zero is overdue. */
  reviewInDays: number;
};

export const AUDIT_COMMITTEE = 'Audit and risk';

export const COMMITTEES: readonly CommitteePlan[] = [
  {
    name: AUDIT_COMMITTEE,
    purpose: 'Oversees financial reporting, internal controls and the risk register.',
    chair: 'john',
    members: ['john', 'alex'],
    terms: AUDIT_TERMS,
    reviewInDays: 60,
  },
  {
    name: 'Remuneration',
    purpose: 'Sets pay policy for the senior team and recommends share option grants.',
    chair: 'alex',
    members: ['alex', 'owner'],
    terms: REMUNERATION_TERMS,
    reviewInDays: -3,
  },
];

export const COMMITTEE_MEETING = {
  title: 'Audit and risk committee',
  agenda: 'Quarterly review of the risk register, and the scope of this year’s external audit.',
  minutes: 60,
};

export const DUES_PERIOD = {
  name: 'Board away day 2027',
  amountMinor: 15_000,
  currency: 'GBP' as const,
  dueInDays: 14,
};

/** Who has paid or been let off so far; John has not been marked. */
export const DUES_MARKS: readonly { who: Cast; status: 'paid' | 'waived'; note: string | null }[] =
  [
    { who: 'owner', status: 'paid', note: 'Bank transfer' },
    { who: 'alex', status: 'paid', note: null },
    { who: 'mia', status: 'waived', note: 'Attends as company secretary' },
  ];

/** A survey from one of the app’s own templates, in its words. */
export type SurveyPlan = {
  title: string;
  intro: string;
  questions: readonly { kind: 'rating' | 'text'; prompt: string; required: boolean }[];
};

export const SELF_EVALUATION: SurveyPlan = {
  title: 'Board self-evaluation',
  intro:
    'A short look at how the board works. Rate each statement from 1, strongly disagree, to 5, strongly agree, then add anything in your own words. Your name is not kept with your answers.',
  questions: [
    {
      kind: 'rating',
      prompt: 'Board papers reach me in good time to prepare properly.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'We spend our meeting time on the matters that most need the board’s attention.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'I understand my role on the board and what is expected of me.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'It is clear what the board decides and what is left to staff.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'The board gives enough time to strategy and the longer term.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'The board keeps a close enough eye on the main risks to the organization.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'Views that differ from the majority are heard and taken seriously.',
      required: true,
    },
    {
      kind: 'rating',
      prompt: 'Between us, the board has the skills and experience it needs.',
      required: true,
    },
    { kind: 'text', prompt: 'What should the board do more of?', required: false },
    { kind: 'text', prompt: 'What should the board do less of?', required: false },
  ],
};

/** Alex’s and John’s answers to the self-evaluation: ratings in order, then the two texts. */
export const SELF_EVALUATION_ANSWERS: Readonly<
  Partial<Record<Cast, { ratings: readonly number[]; texts: readonly (string | null)[] }>>
> = {
  alex: {
    ratings: [3, 4, 5, 4, 2, 4, 5, 3],
    texts: ['Time on the product roadmap and where the market is going.', null],
  },
  john: {
    ratings: [4, 3, 5, 4, 3, 4, 4, 3],
    texts: [
      'Look at the cash forecast together before each quarter.',
      'Reading reports aloud in the meeting.',
    ],
  },
};

export const MEETING_REVIEW: SurveyPlan = {
  title: `How did ${BOARD_MEETING_TITLE} go?`,
  intro: 'A few questions about our last meeting, so the next one goes better.',
  questions: [
    { kind: 'rating', prompt: 'The papers came in time to read them.', required: true },
    { kind: 'rating', prompt: 'We kept to time.', required: true },
    { kind: 'rating', prompt: 'Everyone who wanted to speak could.', required: true },
    { kind: 'rating', prompt: 'We left with clear decisions and actions.', required: true },
    { kind: 'text', prompt: 'One thing to change next time.', required: false },
  ],
};

export const MEETING_REVIEW_ANSWERS: Readonly<
  Record<Cast, { ratings: readonly number[]; texts: readonly (string | null)[] }>
> = {
  owner: {
    ratings: [4, 3, 5, 5],
    texts: ['Start the closed session earlier so it is not rushed.'],
  },
  alex: { ratings: [3, 3, 4, 5], texts: ['Send the finance pack a week ahead, not three days.'] },
  john: { ratings: [5, 2, 4, 4], texts: [null] },
  mia: {
    ratings: [4, 4, 5, 4],
    texts: ['Agree the actions at the end of each item, not all at the end.'],
  },
};
