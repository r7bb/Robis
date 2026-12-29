import type { SEARCH_KINDS } from '@robis/shared';
import { reviewYear } from '../features/year-review/year-review-model.ts';
import {
  ACCOUNT_SECTIONS,
  accountHref,
  SANDBOX_ACCOUNT_SECTIONS,
  sectionTitleKey,
} from './account-sections.ts';
import { type Command, titled } from './commands.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
import { boardHref, channelHref, directWithHref, personHref } from './links.ts';
import type { RecentIssue } from './recent-issues.ts';
import { hitHref, searchHref } from './search-links.ts';

/**
 * The commands every workspace page has (C2), built from what the palette
 * has fetched: its boards, channels and people, and what search found.
 * Pages add their own beside these (see `useCommands`).
 */

type Project = { id: string; key: string; name: string; archived: boolean };
type Channel = { id: string; name: string };
type Person = { userId: string; name: string; kind: 'human' | 'agent' };
type Hit = {
  kind: (typeof SEARCH_KINDS)[number];
  id: string;
  title: string;
  issueId: string | null;
};

export type WorkspaceSources = {
  workspaceId: string;
  projects: readonly Project[];
  channels: readonly Channel[];
  people: readonly Person[];
  /** Search results for what was typed, best first. */
  hits: readonly Hit[];
  query: string;
  /** The board on screen, if any: where a person's issues are shown first. */
  currentProjectId: string | null;
  /** Whether the page on screen already offers its own New issue. */
  pageFilesIssues: boolean;
  /** Who is signed in, for Your profile and Your year; unknown while loading. */
  meId?: string | null;
  /** A visitor's sandbox, whose account page has only a few settings. */
  sandbox?: boolean;
  /** Whether the workspace has direct messages on; off or unknown hides them. */
  directMessages?: boolean;
  /**
   * Quick capture, where the page has it: a new issue from wherever one is,
   * starting on the board on screen, if any. Without it, New issue opens a
   * board ready to type.
   */
  capture?: (projectId: string | null) => void;
  /** Opens the list of keyboard shortcuts that work on any page. */
  help?: () => void;
  /** Issues opened lately on this device, newest first (recent-issues.ts). */
  recent?: readonly RecentIssue[];
  /** A meeting under way or about to start that has a link (next-meeting.ts); none when null. */
  join?: { title: string; when: string; run: () => void } | null;
  go: (href: string) => void;
  /** The reader's language for every title; English when left out. */
  locale?: Locale;
};

/** The places in a workspace, by name, with the words people use for them. */
const PAGES: readonly { path: string; title: MessageKey; keywords: readonly string[] }[] = [
  { path: 'feed', title: 'nav.feed', keywords: ['posts', 'stories', 'home'] },
  { path: 'chat', title: 'nav.chat', keywords: ['rooms', 'channels', 'messages', 'talk'] },
  { path: 'insights', title: 'nav.insights', keywords: ['flow', 'health', 'charts', 'stats'] },
  {
    path: 'contribution',
    title: 'nav.contribution',
    keywords: ['record', 'contributions', 'reviews', 'my work', 'team'],
  },
  {
    path: 'dashboards',
    title: 'nav.dashboards',
    keywords: ['pinned', 'charts', 'widgets', 'overview'],
  },
  {
    path: 'initiatives',
    title: 'nav.initiatives',
    keywords: ['goals', 'objectives', 'roadmap', 'progress'],
  },
  {
    path: 'decisions',
    title: 'nav.decisions',
    keywords: ['decided', 'choices', 'why', 'record', 'adr'],
  },
  {
    path: 'decisions/new',
    title: 'decision.newTitle',
    keywords: ['decide', 'record a decision', 'propose', 'choice'],
  },
  {
    path: 'customers',
    title: 'nav.customers',
    keywords: ['clients', 'requests', 'accounts', 'asked'],
  },
  {
    path: 'signals',
    title: 'nav.signals',
    keywords: ['themes', 'feedback', 'requests', 'trends', 'patterns'],
  },
  { path: 'meetings/calendar', title: 'nav.calendar', keywords: ['dates', 'due', 'schedule'] },
  {
    path: 'plan',
    title: 'nav.plan',
    keywords: ['time blocking', 'plan my week', 'schedule', 'focus', 'timer'],
  },
  { path: 'meetings', title: 'nav.meetings', keywords: ['call', 'agenda'] },
  { path: 'releases', title: 'nav.releases', keywords: ['ship', 'changelog', 'version'] },
  { path: 'spaces', title: 'nav.spaces', keywords: ['threads', 'discussion', 'forum'] },
  { path: 'people', title: 'nav.people', keywords: ['team', 'members', 'directory'] },
  {
    path: 'settings',
    title: 'settings.title',
    keywords: ['preferences', 'admin', 'two-factor', 'export', 'days off', 'workspace'],
  },
  { path: 'insights/activity', title: 'nav.activity', keywords: ['history', 'log', 'trail'] },
  { path: 'saved', title: 'palette.page.saved', keywords: ['bookmarks', 'kept', 'later'] },
  {
    path: 'automations',
    title: 'nav.automations',
    keywords: ['rules', 'when', 'auto', 'triggers'],
  },
  { path: 'labels', title: 'palette.page.labels', keywords: ['tags', 'categories', 'describe'] },
  {
    path: 'types',
    title: 'palette.page.types',
    keywords: ['issue types', 'bug', 'feature', 'task', 'kinds'],
  },
  { path: 'trash', title: 'nav.trash', keywords: ['deleted', 'restore', 'undo', 'bin'] },
];

/** Offered only where the workspace has direct messages on. */
const DIRECT_PAGE = {
  path: 'direct',
  title: 'nav.direct',
  keywords: ['dm', 'private', 'message', 'conversation'],
} as const;

/** What the palette offers a section as where its own name would not be found (account-sections.ts). */
const ACCOUNT_COMMANDS: Readonly<Record<string, MessageKey>> = {
  status: 'palette.account.status',
  'quiet-hours': 'palette.account.quiet-hours',
  copy: 'palette.account.copy',
};

/** Where to go: the workspace's pages, your own profile and year, and the status page. */
function pageCommands(s: WorkspaceSources, locale: Locale): Command[] {
  const pages = s.directMessages ? [...PAGES, DIRECT_PAGE] : PAGES;
  const places = pages.map<Command>((page) => ({
    id: `page:${page.path}`,
    ...titled(locale, page.title, undefined, [...page.keywords, 'go to']),
    group: 'Pages',
    run: () => s.go(`/workspaces/${s.workspaceId}/${page.path}`),
  }));
  const mine: Command[] = s.meId
    ? [
        {
          id: 'page:profile',
          ...titled(locale, 'keys.profile', undefined, ['me', 'account', 'edit profile']),
          group: 'Pages',
          run: () => s.go(personHref(s.workspaceId, s.meId as string)),
        },
        {
          id: 'page:year',
          ...titled(locale, 'palette.year', undefined, [
            'wrapped',
            'recap',
            'annual',
            String(reviewYear(new Date())),
          ]),
          group: 'Pages',
          run: () => s.go(`${personHref(s.workspaceId, s.meId as string)}#year`),
        },
      ]
    : [];
  const status: Command = {
    id: 'page:status',
    ...titled(locale, 'palette.statusPage', undefined, ['uptime', 'down', 'outage', 'working']),
    group: 'Pages',
    hint: 'robis.me/status',
    run: () => s.go('/status'),
  };
  // Every section of your account page, each found by its own name; in a
  // sandbox, only those its page has.
  const account = (s.sandbox ? SANDBOX_ACCOUNT_SECTIONS : ACCOUNT_SECTIONS).map<Command>(
    (section) => ({
      id: `account:${section.id}`,
      ...titled(locale, ACCOUNT_COMMANDS[section.id] ?? sectionTitleKey(section.id), undefined, [
        ...section.keywords,
        'account',
        'settings',
      ]),
      group: 'Pages',
      hint: translate(locale, 'account.title'),
      run: () => s.go(accountHref(section.id)),
    }),
  );
  return [...places, ...mine, ...account, status];
}

/** How many search results of each kind the palette lists. */
export const HITS_PER_KIND = 5;

function newIssueCommand(s: WorkspaceSources, open: readonly Project[], locale: Locale): Command[] {
  if (s.pageFilesIssues || open.length === 0) return [];
  const { capture } = s;
  if (capture) {
    return [
      {
        id: 'new-issue',
        ...titled(locale, 'palette.newIssue', undefined, ['create', 'add', 'capture', 'file']),
        group: 'Actions',
        action: 'newIssue',
        keys: ['C'],
        run: () => capture(s.currentProjectId),
      },
    ];
  }
  const file = (project: Project) => () =>
    s.go(boardHref(s.workspaceId, project.id, { compose: true }));
  const only = open.length === 1 ? open[0] : undefined;
  if (only) {
    return [
      {
        id: 'new-issue',
        ...titled(locale, 'palette.newIssueIn', { name: only.name }),
        group: 'Actions',
        action: 'newIssue',
        run: file(only),
      },
    ];
  }
  return [
    {
      id: 'new-issue',
      ...titled(locale, 'palette.newIssueInPick'),
      group: 'Actions',
      action: 'newIssue',
      flatten: true,
      children: open.map((project) => ({
        id: `new-issue:${project.id}`,
        ...titled(locale, 'palette.newIssueIn', { name: project.name }, [project.key]),
        group: 'Actions',
        action: 'newIssue',
        run: file(project),
      })),
    },
  ];
}

/**
 * A person leads to the issues assigned to them: on the board on screen, or
 * the only board, or else a choice of boards.
 */
function personCommand(
  s: WorkspaceSources,
  open: readonly Project[],
  person: Person,
  locale: Locale,
): Command {
  const theirs = (project: Project) => () =>
    s.go(boardHref(s.workspaceId, project.id, { filter: { assigneeId: person.userId } }));
  const base = {
    id: `person:${person.userId}`,
    title: person.name,
    group: 'People' as const,
    hint: person.kind === 'agent' ? translate(locale, 'palette.agent') : undefined,
    keywords: ['assigned', 'issues'],
    peek: { kind: 'person' as const, id: person.userId },
  };
  const here =
    open.find((p) => p.id === s.currentProjectId) ?? (open.length === 1 ? open[0] : undefined);
  if (here) return { ...base, run: theirs(here) };
  return {
    ...base,
    children: open.map((project) => ({
      id: `person:${person.userId}:${project.id}`,
      ...titled(locale, 'palette.theirIssues', { name: person.name, board: project.name }),
      group: 'Boards',
      run: theirs(project),
    })),
  };
}

/**
 * Message someone: New message with them picked, where direct messages are
 * on. Not yourself or an agent; hidden from a guest, who answers only.
 */
function messageCommands(s: WorkspaceSources, locale: Locale): Command[] {
  if (!s.directMessages) return [];
  return s.people
    .filter((person) => person.kind === 'human' && person.userId !== s.meId)
    .map((person) => ({
      id: `message:${person.userId}`,
      ...titled(locale, 'palette.message', { name: person.name }, [
        'dm',
        'direct',
        'chat',
        'write to',
      ]),
      group: 'People',
      action: 'startDirect',
      run: () => s.go(directWithHref(s.workspaceId, person.userId)),
    }));
}

function hitCommands(s: WorkspaceSources): Command[] {
  const of = (kind: 'issue' | 'document', group: 'Issues' | 'Documents') =>
    s.hits
      .filter((hit) => hit.kind === kind)
      .slice(0, HITS_PER_KIND)
      .map<Command>((hit) => ({
        id: `${kind}:${hit.id}`,
        title: hit.title,
        group,
        // An issue's hit names the issue; a document's is the document.
        peek: { kind, id: kind === 'issue' ? (hit.issueId ?? hit.id) : hit.id },
        run: () => s.go(hitHref(s.workspaceId, hit)),
      }));
  return [...of('issue', 'Issues'), ...of('document', 'Documents')];
}

/** Every command not tied to one page. Search results are listed as found. */
export function workspaceCommands(s: WorkspaceSources): { local: Command[]; found: Command[] } {
  const locale = s.locale ?? 'en';
  const open = s.projects.filter((project) => !project.archived);
  const local: Command[] = [
    // The palette's Join, as Notion Calendar has one for the next meeting.
    ...(s.join
      ? [
          {
            id: 'join-meeting',
            ...titled(locale, 'palette.join', { title: s.join.title }, [
              'meeting',
              'call',
              'video',
              'join',
            ]),
            group: 'Now' as const,
            hint: s.join.when,
            run: s.join.run,
          },
        ]
      : []),
    ...(s.recent ?? []).map<Command>((issue) => ({
      id: `recent:${issue.id}`,
      title: `${issue.key} ${issue.title}`,
      group: 'Recent',
      keywords: ['recent', 'last', 'opened'],
      peek: { kind: 'issue', id: issue.id },
      run: () => s.go(`/workspaces/${s.workspaceId}/issues/${issue.id}`),
    })),
    ...newIssueCommand(s, open, locale),
    ...(s.help
      ? [
          {
            id: 'shortcuts',
            // Not "keys": a board called Keys would find this before itself.
            ...titled(locale, 'keys.title', undefined, ['help', 'hotkey', 'cheat sheet']),
            group: 'Actions' as const,
            keys: ['?'],
            run: s.help,
          },
        ]
      : []),
    ...open.map<Command>((project) => ({
      id: `board:${project.id}`,
      ...titled(locale, 'palette.board', { name: project.name }, [project.key, 'go to']),
      group: 'Boards',
      action: 'openBoard',
      hint: project.key,
      run: () => s.go(boardHref(s.workspaceId, project.id)),
    })),
    ...s.channels.map<Command>((channel) => ({
      id: `channel:${channel.id}`,
      title: `#${channel.name}`,
      group: 'Channels',
      keywords: ['channel', 'chat'],
      run: () => s.go(channelHref(s.workspaceId, channel.id)),
    })),
    // With no board there is nowhere to show a person's issues.
    ...(open.length > 0 ? s.people.map((person) => personCommand(s, open, person, locale)) : []),
    ...messageCommands(s, locale),
    ...pageCommands(s, locale),
  ];
  const found = s.query.trim()
    ? [
        ...hitCommands(s),
        {
          id: 'search-all',
          title: translate(locale, 'palette.allResults', { query: s.query.trim() }),
          group: 'Search' as const,
          run: () => s.go(searchHref(s.workspaceId, s.query)),
        },
      ]
    : [];
  return { local, found };
}
