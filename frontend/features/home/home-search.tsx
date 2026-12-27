'use client';

import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { isPaletteShortcut } from '../../lib/commands.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { lastWorkspace } from '../../lib/last-workspace.ts';
import { searchHref } from '../../lib/search-links.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { type HomeSearchResult, homeSearchResults } from './home-search-model.ts';

type Workspace = { id: string; name: string };

const hrefOf = (result: HomeSearchResult) =>
  result.kind === 'search'
    ? searchHref(result.workspace.id, result.query)
    : `/workspaces/${result.workspace.id}`;

/**
 * Search on Home, in its top bar: a button, or Ctrl K (Cmd K on a Mac) as
 * inside a workspace, opening a box that finds a workspace by name or
 * searches inside one (home-search-model.ts).
 */
export function HomeSearch({ workspaces }: { workspaces: readonly Workspace[] }) {
  const [open, setOpen] = useState(false);
  const mod = useModKey();
  const { t } = useT();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event) || event.repeat) return;
      // Ahead of the browser's own Ctrl K, which jumps to its search bar.
      event.preventDefault();
      setOpen((was) => !was);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Meta+K Control+K"
        className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-raised px-3 text-sm text-muted transition-colors hover:border-muted/50 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-8 sm:px-2.5"
      >
        <MagnifyingGlassIcon size={15} aria-hidden="true" />
        {t('top.search')}
        <span aria-hidden="true" className="hidden items-center gap-0.5 sm:inline-flex">
          <Kbd>{mod}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      {open ? <SearchDialog workspaces={workspaces} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SearchDialog({
  workspaces,
  onClose,
}: {
  workspaces: readonly Workspace[];
  onClose: () => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const [typed, setTyped] = useState('');
  const router = useRouter();
  const { t } = useT();
  const listId = useId();
  const titleId = useId();
  const results = homeSearchResults(typed, workspaces, lastWorkspace());

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the dimmed page around it puts it away; from the keyboard, Escape does
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      className="action-sheet m-0 mx-auto mt-auto w-full max-w-lg rounded-t-2xl border border-b-0 border-line bg-raised p-0 pb-[env(safe-area-inset-bottom)] text-content shadow-2xl backdrop:bg-black/45 sm:mb-auto sm:mt-[14vh] sm:rounded-2xl sm:border-b"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const first = results[0];
          if (!first) return;
          router.push(hrefOf(first));
          onClose();
        }}
        className="p-3"
      >
        <h2 id={titleId} className="sr-only">
          {t('top.search')}
        </h2>
        <input
          autoFocus
          type="search"
          name="q"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-label={t('top.search')}
          aria-controls={listId}
          placeholder={t('top.searchPlaceholder')}
          autoComplete="off"
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-content placeholder:text-faint focus:border-accent-soft focus:outline-none sm:text-sm"
        />
      </form>
      {workspaces.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted">{t('top.searchNothing')}</p>
      ) : (
        <ul id={listId} className="max-h-[50vh] space-y-px overflow-y-auto px-3 pb-3">
          {results.map((result) => (
            <li key={`${result.kind}-${result.workspace.id}`}>
              <Link
                href={hrefOf(result)}
                onClick={onClose}
                className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-9"
              >
                <span className="min-w-0 truncate">
                  {result.kind === 'search'
                    ? t('top.searchIn', { query: result.query, name: result.workspace.name })
                    : t('top.openWorkspace', { name: result.workspace.name })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}
