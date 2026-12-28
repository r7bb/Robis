'use client';

import { describeIntent, interpret, LOOKING_INTENTS, type SaphaIntent } from '@robis/shared';
import { useRouter } from 'next/navigation';
import { type Command, titled } from '../../lib/commands.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Action } from '../../lib/permissions.ts';
import { searchHref } from '../../lib/search-links.ts';
import { useAssist } from '../assist/use-assist.ts';
import { placeOf } from './run-intent.ts';

/** Shorter than this, a request is more likely a search than something to do. */
const ASK_FROM = 8;

/** A question answered in the palette: about an issue, how the cycle is going, or why. */
export type Question = Extract<
  SaphaIntent,
  { kind: 'blockers' | 'about' | 'cycle' | 'release' | 'standup' | 'week' | 'why' }
>;

/** A change Sapha read, shown in the palette to be confirmed. */
export type Proposal = Exclude<
  SaphaIntent,
  {
    kind:
      | 'open'
      | 'search'
      | 'go'
      | 'blockers'
      | 'about'
      | 'cycle'
      | 'release'
      | 'standup'
      | 'week'
      | 'why';
  }
>;

/** The intent as a question to answer here, or null when it is not one. */
function questionOf(intent: SaphaIntent): Question | null {
  return intent.kind === 'blockers' ||
    intent.kind === 'about' ||
    intent.kind === 'cycle' ||
    intent.kind === 'release' ||
    intent.kind === 'standup' ||
    intent.kind === 'week' ||
    intent.kind === 'why'
    ? intent
    : null;
}

/** What a role must be allowed to do for Sapha to offer the change. */
function actionFor(intent: SaphaIntent): Action | undefined {
  switch (intent.kind) {
    case 'status':
    case 'priority':
    case 'due':
    case 'assign':
    case 'unassign':
    case 'plan':
    case 'unplan':
    case 'newCycle':
    case 'newRelease':
      return 'editIssue';
    case 'create':
    case 'template':
    case 'projectPlan':
      return 'newIssue';
    case 'newBoard':
      return 'newBoard';
    case 'accept':
    case 'decline':
      return 'decideTriage';
    default:
      return undefined;
  }
}

/**
 * The palette's Sapha row. Tier 0: when what was typed reads as a request,
 * one command saying what it will do, understood here in the browser.
 * Looking goes at once; a change opens Sapha's card (`propose`) and waits
 * for a yes. Tier 1: when it does not read, and the workspace has turned
 * assistance on, Ask Sapha opens the agent's panel with the words typed (`ask`).
 */
export function useSaphaCommand(
  workspaceId: string,
  query: string,
  propose: (intent: Proposal) => void,
  ask: (request: string) => void,
  /** A question to answer in the palette: about an issue, or how the cycle is going. */
  answer: (question: Question) => void,
): Command[] {
  const router = useRouter();
  const { t, locale } = useT();
  const { available } = useAssist(workspaceId);
  const intent = interpret(query);
  const typed = query.trim();
  if (!intent) {
    if (!available) return [];
    // Nothing typed yet: the way to Sapha's panel, for anyone not using Ctrl J.
    if (!typed) {
      return [
        {
          id: 'sapha-talk',
          ...titled(locale, 'palette.talkSapha'),
          group: 'Sapha',
          hint: 'Ctrl J',
          keepOpen: true,
          run: () => ask(''),
        },
      ];
    }
    if (typed.length < ASK_FROM) return [];
    return [
      {
        id: 'sapha-ask',
        title: t('palette.askSapha', { words: typed }),
        group: 'Sapha',
        hint: t('palette.saphaLooksUp'),
        keepOpen: true,
        run: () => ask(typed),
      },
    ];
  }
  const question = questionOf(intent);
  if (question) {
    return [
      {
        id: 'sapha',
        // Asked why, the line is said in the reader's language, as its answer is.
        title:
          question.kind === 'why'
            ? t('sapha.why.line', { topic: question.topic })
            : describeIntent(intent),
        group: 'Sapha',
        hint: t('palette.saphaAnswersHere'),
        keepOpen: true,
        run: () => answer(question),
      },
    ];
  }
  const looking = LOOKING_INTENTS.has(intent.kind);
  return [
    {
      id: 'sapha',
      title: describeIntent(intent),
      group: 'Sapha',
      hint: looking ? t('palette.saphaGo') : t('palette.saphaAsksFirst'),
      action: actionFor(intent),
      keepOpen: !looking,
      run: looking
        ? () => {
            void placeOf(workspaceId, intent as Parameters<typeof placeOf>[1])
              .then((href) => router.push(href))
              // An issue key not found here: search for it instead.
              .catch(() => router.push(searchHref(workspaceId, query)));
          }
        : () => propose(intent as Proposal),
    },
  ];
}
