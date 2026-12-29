'use client';

import { EyeIcon, LockSimpleIcon } from '@phosphor-icons/react';
import { can, contracts, type DocumentKind, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { EmptyView } from '../../components/empty-view.tsx';
import { SectionLabel } from '../../components/ui/primitives.tsx';
import { TintMark } from '../../components/ui/tint-mark.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref, documentHref, settingsHref } from '../../lib/links.ts';
import { type BoardStart, newBoardBody } from '../../lib/new-board.ts';
import { isAt } from '../../lib/sidebar-nav.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOverlay } from '../../lib/use-overlay.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useSwipeAway } from '../../lib/use-swipe-away.ts';
import { useWatchedBoards } from '../board/use-watched-boards.ts';
import { DocTemplateChoice } from '../doc-templates/doc-template-choice.tsx';
import { useDocTemplates, useStartFromTemplate } from '../doc-templates/use-doc-templates.ts';
import { documentsQuery } from '../documents/documents-query.ts';
import { BoardStartChoice } from './board-start-choice.tsx';
import { DocumentKindChoice, DraftChoice } from './document-kind-choice.tsx';
import { FavouritesSection } from './favourites-section.tsx';
import { HereStack } from './here-stack.tsx';
import { PrivateChoice } from './private-choice.tsx';
import { railDocuments } from './rail-documents.ts';
import { rowTone } from './rail-link.tsx';
import { SidebarMain, SidebarMore } from './sidebar-main.tsx';
import { StarredIssues } from './starred-issues.tsx';
import { useSidebarAllowed } from './use-sidebar-allowed.ts';

/**
 * The left rail, and the only list of where things are. First the main
 * pages people open every day, Feed, Chat, Direct messages, Calendar,
 * Meetings and Spaces, always in sight with their marks
 * (sidebar-main.tsx); then the person's own lists, favourites, starred
 * issues, the boards and the docs; then one More row, a page listing the
 * rest under Plan and Know (more/page.tsx). Nothing folds and nothing is
 * chosen here. The Inbox and search are in the top bar, so they are not
 * repeated here. The workspace's own settings (its theme, People,
 * Automations, Trash) open from its name in the top bar. Rooms and people
 * are in the chat on the right, so nothing here repeats them. Dimmer than
 * the board, which is what the eye is for.
 */

const ROW =
  'flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-[0.8125rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
/** How far a page sits in from the page it is inside, in the docs list. */
const DOC_INDENT_REM = 0.75;

/** A section title with a + that opens a one-line form for a new one. */
function AddableSection({
  title,
  addLabel,
  canAdd,
  pending,
  onAdd,
  onOpen,
  extra,
  children,
}: {
  title: string;
  addLabel: string;
  canAdd: boolean;
  pending: boolean;
  /** Resolves once made; a refusal keeps the field open with its reason. */
  onAdd: (name: string) => Promise<unknown>;
  /** Called each time the form opens, to start any choices afresh. */
  onOpen?: () => void;
  /** More to choose under the name, such as how a board begins. */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const { t } = useT();

  function open() {
    onOpen?.();
    setAdding(true);
  }

  function stop() {
    setAdding(false);
    setError(null);
    plus.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (pending) return;
    // Enter from a choice below, with no name yet, goes back to the name.
    if (!trimmed) return field.current?.focus();
    try {
      await onAdd(trimmed);
      setName('');
      setAdding(false);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('sidebar.addFailed'));
    }
  }

  return (
    <section className="space-y-1.5">
      <SectionLabel
        action={
          canAdd ? (
            <button
              ref={plus}
              type="button"
              onClick={() => (adding ? stop() : open())}
              aria-expanded={adding}
              aria-label={adding ? t('sidebar.cancelAdding') : addLabel}
              className="rounded px-1 text-sm leading-none text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {adding ? '×' : '+'}
            </button>
          ) : null
        }
      >
        {title}
      </SectionLabel>
      {adding ? (
        <form
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            // Only the form closes, not the drawer around it.
            event.preventDefault();
            stop();
          }}
          className="space-y-1.5"
        >
          <input
            ref={field}
            // biome-ignore lint/a11y/noAutofocus: opened by the + just pressed, to type into
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            name={addLabel}
            autoComplete="off"
            aria-label={addLabel}
            aria-invalid={error ? true : undefined}
            placeholder={t('sidebar.thenEnter', { name: addLabel })}
            className="w-full rounded-md border border-line bg-surface px-2 py-1 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
          />
          {extra}
          {error ? (
            <p role="alert" className="px-1 text-xs text-danger-soft">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
      {children}
    </section>
  );
}

function Boards({
  workspaceId,
  activeId,
  role,
}: {
  workspaceId: string;
  activeId: string | null;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const [start, setStart] = useState<BoardStart>('blank');
  const [isPrivate, setPrivate] = useState(false);
  const create = useMutation({
    mutationFn: (name: string) =>
      call(contracts['projects.create'], {
        params: { workspaceId },
        body: newBoardBody(name, start, isPrivate),
      }),
    onSuccess: async ({ project }) => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      router.push(boardHref(workspaceId, project.id));
    },
  });
  const rows = (projects.data?.projects ?? []).filter((project) => !project.archived);
  const { t } = useT();
  const me = useMyId();
  const watched = useWatchedBoards(workspaceId);

  return (
    <AddableSection
      title={t('nav.boards')}
      addLabel={t('newBoard.button')}
      canAdd={role !== undefined && can(role, 'project:create')}
      pending={create.isPending}
      onAdd={(name) => create.mutateAsync(name)}
      onOpen={() => {
        setStart('blank');
        setPrivate(false);
      }}
      extra={
        <>
          <BoardStartChoice
            workspaceId={workspaceId}
            role={role}
            value={start}
            onChange={setStart}
            disabled={create.isPending}
          />
          <PrivateChoice checked={isPrivate} onChange={setPrivate} disabled={create.isPending} />
        </>
      }
    >
      <ul className="space-y-px">
        {rows.map((project) => (
          <li key={project.id}>
            <Link
              href={boardHref(workspaceId, project.id)}
              aria-current={project.id === activeId ? 'page' : undefined}
              className={`${ROW} ${rowTone(project.id === activeId)}`}
            >
              <TintMark id={project.id} name={project.name} size="xs" />
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
              {project.private ? (
                <span className="shrink-0 text-faint" title={t('sidebar.privateBoard')}>
                  <LockSimpleIcon aria-hidden size={12} />
                  <span className="sr-only">{t('sidebar.privateComma')}</span>
                </span>
              ) : null}
              <HereStack location={project.id} me={me} />
              {watched.has(project.id) ? (
                <span className="shrink-0 text-faint" title={t('sidebar.youWatch')}>
                  <EyeIcon aria-hidden size={12} />
                  <span className="sr-only">{t('sidebar.watchingComma')}</span>
                </span>
              ) : null}
              {project.triagePending > 0 ? (
                <span className="shrink-0 rounded-full bg-accent/15 px-1.5 text-[0.6875rem] font-medium tabular-nums text-accent-soft">
                  {project.triagePending}
                  <span className="sr-only"> {t('sidebar.inTriageComma')}</span>
                </span>
              ) : null}
              <span className="shrink-0 text-[0.6875rem] tabular-nums text-faint">
                {project.openIssues}
                <span className="sr-only"> {t('sidebar.openIssues')}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {projects.isSuccess && rows.length === 0 ? (
        <p className="px-2 text-xs text-faint">{t('nav.noBoards')}</p>
      ) : null}
    </AddableSection>
  );
}

/**
 * One row for what seats own: their binders and the pages inside them,
 * opening the Seats page, where each seat links its binder. Marked while
 * one of them is open, as the place it belongs.
 */
function SeatDocumentsRow({
  workspaceId,
  count,
  here,
}: {
  workspaceId: string;
  count: number;
  here: boolean;
}) {
  const { t } = useT();
  return (
    <Link
      href={`/workspaces/${workspaceId}/seats`}
      aria-current={here ? 'page' : undefined}
      data-seat-documents=""
      className={`${ROW} ${rowTone(here)}`}
    >
      <span className="min-w-0 flex-1 truncate">{t('sidebar.seatDocuments')}</span>
      <span className="shrink-0 text-[0.6875rem] tabular-nums text-faint">{count}</span>
    </Link>
  );
}

function Docs({ workspaceId, role }: { workspaceId: string; role: Role | undefined }) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const router = useRouter();
  const documents = useQuery(documentsQuery(workspaceId));
  const mayAdd = role !== undefined && can(role, 'project:create');
  const [kind, setKind] = useState<DocumentKind>('text');
  // "Only me": a draft, seen by its writer alone until they publish it.
  const [draft, setDraft] = useState(false);
  // A template's words are text: a whiteboard starts blank.
  const [templateId, setTemplateId] = useState<string | null>(null);
  // Asked for once New doc is first opened, not on every page.
  const [adding, setAdding] = useState(false);
  const templates = useDocTemplates(workspaceId, mayAdd && adding).data?.templates ?? [];
  const fromTemplate = useStartFromTemplate(workspaceId);
  const create = useMutation({
    mutationFn: (title: string) =>
      call(contracts['documents.create'], {
        params: { workspaceId },
        body: { title, kind, ...(draft ? { draft } : {}) },
      }),
    onSuccess: async ({ document }) => {
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.push(documentHref(workspaceId, document.id));
    },
  });
  const pending = create.isPending || fromTemplate.isPending;
  const rows = documents.data?.documents ?? [];
  // Pages sit under the page they are inside, a step in for each level;
  // what seats own folds into one row where seats are on.
  const { placed, folded } = railDocuments(rows, useSidebarAllowed(workspaceId, role).seats);
  const { t } = useT();
  const me = useMyId();

  return (
    <AddableSection
      title={t('nav.docs')}
      addLabel={t('sidebar.newDoc')}
      // Documents follow the project permission, as the API does.
      canAdd={mayAdd}
      pending={pending}
      onAdd={(title) =>
        kind === 'text' && templateId
          ? fromTemplate.mutateAsync({ templateId, title, draft })
          : create.mutateAsync(title)
      }
      onOpen={() => {
        setKind('text');
        setDraft(false);
        setTemplateId(null);
        setAdding(true);
      }}
      extra={
        <>
          <DocumentKindChoice value={kind} onChange={setKind} disabled={pending} />
          {kind === 'text' ? (
            <DocTemplateChoice
              templates={templates}
              value={templateId}
              onChange={setTemplateId}
              disabled={pending}
            />
          ) : null}
          <DraftChoice value={draft} onChange={setDraft} disabled={pending} />
        </>
      }
    >
      <ul className="space-y-px">
        {placed.map(({ document, depth }) => {
          const href = documentHref(workspaceId, document.id);
          return (
            <li key={document.id}>
              <Link
                href={href}
                aria-current={pathname === href ? 'page' : undefined}
                className={`${ROW} ${rowTone(pathname === href)}`}
                style={
                  depth > 0 ? { paddingLeft: `${0.5 + depth * DOC_INDENT_REM}rem` } : undefined
                }
              >
                <span className="min-w-0 flex-1 truncate">{document.title}</span>
                {document.draft ? (
                  <span className="shrink-0 text-[0.6875rem] text-faint">
                    {t('sidebar.draftMark')}
                  </span>
                ) : null}
                {document.kind === 'whiteboard' ? (
                  <span className="shrink-0 text-[0.6875rem] text-faint">
                    {t('sidebar.whiteboardMark')}
                  </span>
                ) : null}
                <HereStack location={document.id} me={me} />
              </Link>
            </li>
          );
        })}
        {folded.size > 0 ? (
          <li>
            <SeatDocumentsRow
              workspaceId={workspaceId}
              count={folded.size}
              here={[...folded].some((id) => pathname === documentHref(workspaceId, id))}
            />
          </li>
        ) : null}
      </ul>
      {documents.isSuccess && rows.length === 0 ? (
        <EmptyView view="docs" workspaceId={workspaceId} canFill={mayAdd} compact />
      ) : null}
    </AddableSection>
  );
}

export function Sidebar({
  workspaceId,
  projectId,
  role,
  open,
  onClose,
}: {
  workspaceId: string;
  projectId: string | null;
  role: Role | undefined;
  /** On a phone the rail is a drawer, opened from the top bar. */
  open: boolean;
  onClose: () => void;
}) {
  const drawer = useRef<HTMLElement>(null);
  const { t } = useT();
  // On a phone the drawer slides back to the left as it closes, and a finger
  // can swipe it there; `showing` clears the way out once it has gone.
  const shut = useLeaving(drawer, onClose, open ? 'menu' : null);
  useSwipeAway(drawer, shut, open ? 'menu' : null, 'left');
  useOverlay({
    active: open,
    onClose: shut,
    panel: drawer,
    returnFocus: () => document.querySelector<HTMLElement>('[data-menu-toggle]'),
  });

  const rail = (
    <nav
      ref={drawer}
      id="workspace-menu"
      aria-label={t('sidebar.workspace')}
      // A shade back from the page, so the page stands out (globals.css).
      data-rail=""
      className={`w-56 shrink-0 flex-col gap-5 overflow-y-auto px-3 py-4 ${
        open
          ? 'drawer-panel fixed inset-y-0 left-0 z-30 flex overscroll-contain border-r border-line pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] shadow-2xl shadow-black/30 md:static md:z-auto md:border-r-0 md:shadow-none'
          : 'hidden md:flex'
      }`}
    >
      {open ? (
        <button
          type="button"
          onClick={shut}
          className="self-end rounded-md px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:hidden"
        >
          {t('nav.close')}
        </button>
      ) : null}
      {/* The everyday pages first, never folded; then a person's own lists; then More. */}
      <SidebarMain workspaceId={workspaceId} role={role} />
      <FavouritesSection workspaceId={workspaceId} />
      <StarredIssues workspaceId={workspaceId} />
      <Boards workspaceId={workspaceId} activeId={projectId} role={role} />
      <Docs workspaceId={workspaceId} role={role} />
      <SidebarMore workspaceId={workspaceId} />

      {/* On a phone the workspace's name opens this drawer, so its settings are here too. */}
      {open ? (
        <div className="mt-auto pt-2">
          <SettingsLink workspaceId={workspaceId} />
        </div>
      ) : null}
    </nav>
  );

  if (!open) return rail;
  return (
    <>
      <button
        type="button"
        aria-label={t('nav.closeMenu')}
        onClick={shut}
        tabIndex={-1}
        className="sheet-backdrop fixed inset-0 z-20 bg-black/40 md:hidden"
      />
      {rail}
    </>
  );
}

/** The workspace's settings, from the phone's drawer, where the top bar has no room for its name's menu. */
function SettingsLink({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  const { t } = useT();
  const href = settingsHref(workspaceId);
  return (
    <Link
      href={href}
      aria-current={pathname === href ? 'page' : undefined}
      // A finger's height: it shows only in the phone's drawer.
      className={`flex h-11 w-full items-center rounded-md px-2 text-[0.8125rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:hidden ${rowTone(isAt(pathname, href))}`}
    >
      {t('settings.title')}
    </Link>
  );
}
