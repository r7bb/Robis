'use client';

import {
  CalendarBlankIcon,
  ChatCircleTextIcon,
  ChatsCircleIcon,
  CheckSquareOffsetIcon,
  FileTextIcon,
  type Icon,
  KanbanIcon,
  LightningIcon,
  RobotIcon,
  SquaresFourIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import {
  EMPTY_VIEWS,
  type EmptyViewCopy,
  type EmptyViewKey,
  guideHref,
} from '../lib/empty-views.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { Button } from './ui/primitives.tsx';

/**
 * An empty list that says what goes in it and offers the one thing that
 * fills it (C5), with the copy from `EMPTY_VIEWS`. `canFill` is false for
 * someone whose role cannot add here, who sees the explanation and no
 * button. `compact` is the narrow form for the left rail.
 *
 * Only for a list that is legitimately empty, never one that failed to
 * load: the difference decides whether the reader should retry or start.
 */

/** What each empty place holds, drawn small above its title. Decorative: the title says it. */
const ICONS: Record<EmptyViewKey, Icon> = {
  workspaces: SquaresFourIcon,
  boards: KanbanIcon,
  issues: CheckSquareOffsetIcon,
  docs: FileTextIcon,
  messages: ChatsCircleIcon,
  meetings: CalendarBlankIcon,
  comments: ChatCircleTextIcon,
  agents: RobotIcon,
  rules: LightningIcon,
  members: UsersThreeIcon,
};

/** Each view's words in the message files (C9); `EMPTY_VIEWS` keeps the English. */
const WORDS: Record<EmptyViewKey, { title: MessageKey; body: MessageKey; action?: MessageKey }> = {
  workspaces: {
    title: 'home.noWorkspaces',
    body: 'home.noWorkspacesBody',
    action: 'home.setOneUp',
  },
  boards: { title: 'empty.boards', body: 'empty.boardsBody', action: 'empty.boardsAction' },
  docs: { title: 'empty.docs', body: 'empty.docsBody', action: 'empty.docsAction' },
  agents: { title: 'empty.agents', body: 'empty.agentsBody', action: 'empty.agentsAction' },
  rules: { title: 'empty.rules', body: 'empty.rulesBody', action: 'empty.rulesAction' },
  messages: { title: 'chat.noMessages', body: 'chat.emptyBody', action: 'chat.writeFirst' },
  issues: { title: 'board.empty', body: 'board.emptyBody', action: 'board.addFirst' },
  comments: { title: 'comment.empty', body: 'comment.emptyBody', action: 'chat.writeFirst' },
  meetings: { title: 'meeting.empty', body: 'meeting.emptyBody' },
  members: { title: 'people.alone', body: 'people.aloneBody', action: 'people.inviteSomeone' },
};

/** A view's copy in the reader's language, where its words have moved. */
function useViewCopy(view: EmptyViewKey): EmptyViewCopy {
  const { t } = useT();
  const copy = EMPTY_VIEWS[view];
  const words = WORDS[view];
  return {
    ...copy,
    title: t(words.title),
    body: t(words.body),
    ...(copy.action && words.action ? { action: { ...copy.action, label: t(words.action) } } : {}),
  };
}

/** Moves to a field already on the page, bringing it into view. */
function focusField(selector: string) {
  const field = document.querySelector<HTMLElement>(selector);
  if (!field) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  field.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  field.focus({ preventScroll: true });
}

const LINK =
  'rounded text-xs text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

function Action({
  view,
  workspaceId,
  compact,
}: {
  view: EmptyViewKey;
  workspaceId?: string;
  compact: boolean;
}) {
  const { action, guide } = useViewCopy(view);
  if (!action) return null;
  if ('href' in action) {
    const href =
      action.href === 'first-run' ? '/first-run' : guide ? guideHref(guide, workspaceId) : '/';
    return (
      <Link
        href={href}
        className={
          compact
            ? LINK
            : 'inline-flex items-center rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]'
        }
      >
        {action.label}
      </Link>
    );
  }
  return compact ? (
    <button type="button" onClick={() => focusField(action.focus)} className={LINK}>
      {action.label}
    </button>
  ) : (
    <Button variant="primary" onClick={() => focusField(action.focus)}>
      {action.label}
    </Button>
  );
}

export function EmptyView({
  view,
  workspaceId,
  canFill = true,
  compact = false,
}: {
  view: EmptyViewKey;
  workspaceId?: string;
  canFill?: boolean;
  compact?: boolean;
}) {
  const { t } = useT();
  const { title, body, guide, action } = useViewCopy(view);
  // The guide link, unless the action already goes to the guide.
  const guideLink =
    guide && !(action && 'href' in action && action.href === 'guide')
      ? guideHref(guide, workspaceId)
      : null;

  if (compact) {
    return (
      <div className="px-2 text-xs text-faint" data-empty={view}>
        <p>{title}.</p>
        {canFill ? <Action view={view} workspaceId={workspaceId} compact /> : null}
      </div>
    );
  }

  const Mark = ICONS[view];
  // A phone keeps it all, with less room around it, as it sits mid-page.
  // Solid, so a patterned background (chat) never shows through the words.
  return (
    <div
      data-empty={view}
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center sm:py-9 shadow-card sm:px-8"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 sm:mb-4 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft"
      >
        <Mark size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{title}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {body}
      </p>
      {canFill && action ? (
        <div className="mt-4 flex flex-wrap items-center justify-center sm:mt-5 gap-x-4 gap-y-2">
          <Action view={view} workspaceId={workspaceId} compact={false} />
          {guideLink ? (
            <Link href={guideLink} className={LINK}>
              {t('empty.howItWorks')}
            </Link>
          ) : null}
        </div>
      ) : guideLink ? (
        <Link href={guideLink} className={`${LINK} mt-3 inline-block`}>
          {t('empty.howItWorks')}
        </Link>
      ) : null}
    </div>
  );
}
