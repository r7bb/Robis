'use client';

import type { Avatar as AvatarRef } from '@robis/shared';
import { contracts } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  type ClipboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Avatar, initialsOf, initialsTone, LETTERS } from '../../components/ui/avatar.tsx';
import { ApiError, BASE_URL, call, type Me } from '../../lib/api.ts';
import { segmentedStyle } from '../../lib/segmented.ts';
import { tintOf } from '../../lib/tints.ts';
import { PhotoEditor } from '../photo-editor/photo-editor.tsx';
import { CameraCapture } from './camera-capture.tsx';
import { patternSeeds } from './pattern-seeds.ts';
import { preparePhoto } from './prepare-photo.ts';

type Mode = 'upload' | 'camera' | 'pattern';

const MODES: { id: Mode; label: string }[] = [
  { id: 'upload', label: 'Upload a photo' },
  { id: 'camera', label: 'Take one now' },
  { id: 'pattern', label: 'Pick a pattern' },
];

/**
 * Patterns to offer: one in each tint of the colour family. The first is
 * the pattern already chosen, if there is one, so it shows as picked;
 * otherwise the one derived from the account id, so the same person is
 * offered the same "own" pattern on every device. The rest are fresh.
 */
function seedsFor(user: Me['user'] | undefined): string[] {
  const chosen = user?.avatar?.kind === 'generated' ? user.avatar.seed : null;
  const own = chosen ?? (user ? `id-${user.id.replaceAll('-', '').slice(0, 12)}` : null);
  return patternSeeds(own, `orb-${Math.random().toString(36).slice(2, 10)}`);
}

async function uploadPhoto(source: Blob): Promise<AvatarRef> {
  const body = await preparePhoto(source);
  const response = await fetch(`${BASE_URL}/auth/me/avatar`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': body.type },
    body,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error ?? 'unknown',
      payload?.message ?? 'That picture could not be saved',
    );
  }
  return payload.avatar as AvatarRef;
}

type Props = {
  user: Me['user'] | undefined;
  /** Told when a save starts and ends, for a caller's own buttons. */
  onBusyChange?: (busy: boolean) => void;
  /**
   * `center` for a page of its own (the welcome step); `start` inside a
   * page that reads from the left (Account), the preview beside its words.
   */
  align?: 'center' | 'start';
  /** Patterns alone, for an account that may not upload: a visitor's sandbox. */
  patternsOnly?: boolean;
};

/**
 * Choosing how someone appears: a photo from a file or the clipboard, one
 * from the camera, or a pattern, with one preview. Used by the welcome step
 * and by Account, so a picture can be changed as easily as it was chosen.
 */
export function AvatarPicker({
  user,
  onBusyChange,
  align = 'center',
  patternsOnly = false,
}: Props) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const tabsId = useId();
  const [mode, setMode] = useState<Mode>(patternsOnly ? 'pattern' : 'upload');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A photo chosen and being edited before it is saved.
  const [editing, setEditing] = useState<Blob | null>(null);

  const chosen = user?.avatar ?? null;
  // Built once per account, not per render or per pick: a fresh set each
  // time would move the pattern someone just picked out from under them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately keyed on the account alone
  const patterns = useMemo(() => seedsFor(user), [user?.id]);

  // Held, not depended on: a caller passing a fresh function each render
  // would otherwise re-run this every time.
  const busyListener = useRef(onBusyChange);
  busyListener.current = onBusyChange;
  useEffect(() => {
    busyListener.current?.(busy);
  }, [busy]);

  const save = useCallback(
    async (work: () => Promise<AvatarRef>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        const avatar = await work();
        queryClient.setQueryData<Me>(['me'], (current) =>
          current ? { ...current, user: { ...current.user, avatar } } : current,
        );
        // Every list that shows this person's picture is now stale.
        await queryClient.invalidateQueries({ queryKey: ['members'] });
        return true;
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : 'That picture could not be saved');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [queryClient],
  );

  // A photo is edited (cropped, a look, adjusted) before it is saved.
  const choosePhoto = (blob: Blob) => {
    setError(null);
    setEditing(blob);
  };
  // The editor closes only once the picture is saved, so a failed save keeps the edit.
  const saveEdited = async (edited: Blob) => {
    if (await save(() => uploadPhoto(edited))) setEditing(null);
  };
  // The picture already saved, opened in the editor to change its crop or look.
  const editCurrent = async () => {
    if (chosen?.kind !== 'photo') return;
    try {
      const response = await fetch(`${BASE_URL}${chosen.url}`, { credentials: 'include' });
      if (!response.ok) throw new Error('not found');
      setEditing(await response.blob());
    } catch {
      setError('That picture could not be opened to edit. Upload it again instead.');
    }
  };
  const choosePattern = (seed: string) =>
    save(async () => {
      const response = await call(contracts['auth.generatedAvatar'], { body: { seed } });
      return response.avatar;
    });

  function onPaste(event: ClipboardEvent<HTMLElement>) {
    // One picture at a time: a second paste while the first is saving would
    // race it and leave one of the two files orphaned.
    if (busy || editing || patternsOnly) return;
    const item = [...event.clipboardData.items].find((entry) => entry.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (file) {
      event.preventDefault();
      void choosePhoto(file);
    }
  }

  return (
    <div onPaste={onPaste}>
      <Preview
        align={align}
        user={user}
        chosen={chosen}
        busy={busy}
        onEdit={chosen?.kind === 'photo' && !editing ? () => void editCurrent() : undefined}
      />

      {editing ? (
        <div className="mt-6">
          <PhotoEditor
            source={editing}
            aspect={1}
            round
            output={{ width: 1024, height: 1024 }}
            doneLabel="Use this picture"
            busy={busy}
            onDone={(edited) => void saveEdited(edited)}
            onCancel={() => setEditing(null)}
          />
        </div>
      ) : null}

      <div
        hidden={editing !== null || patternsOnly}
        role="tablist"
        aria-label="How to add a picture"
        className="segmented mt-6 grid grid-cols-3 [&[hidden]]:hidden gap-1 rounded-full border border-line bg-raised p-1"
        style={segmentedStyle(
          MODES.length,
          MODES.findIndex((option) => option.id === mode),
          {
            radius: '9999px',
            pill: 'surface',
          },
        )}
      >
        {MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            id={`${tabsId}-${option.id}`}
            aria-selected={mode === option.id}
            aria-controls={`${tabsId}-panel`}
            onClick={() => {
              setMode(option.id);
              setError(null);
            }}
            className={`rounded-full px-2 py-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:text-sm ${
              mode === option.id ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div
        hidden={editing !== null}
        id={`${tabsId}-panel`}
        role="tabpanel"
        aria-labelledby={`${tabsId}-${mode}`}
        // On its own page the panel keeps its height between modes, so
        // nothing below jumps; within Account it takes only what it needs.
        className={panelClass(align)}
      >
        {mode === 'upload' && !editing ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              // Opened by the button below; named for anyone who reaches it.
              aria-label="Choose a photo"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void choosePhoto(file);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
              className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-contrast transition-[background-color,transform] duration-200 hover:bg-accent-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              Choose a photo
            </button>
            <p className="text-xs leading-relaxed text-faint">
              Or paste a screenshot here. Location and other details stored in the file are removed.
            </p>
          </div>
        ) : null}

        {mode === 'camera' && !editing ? (
          <CameraCapture onCapture={choosePhoto} busy={busy} />
        ) : null}

        {mode === 'pattern' ? (
          <PatternGrid
            patterns={patterns}
            chosen={chosen}
            busy={busy}
            compact={align === 'start'}
            initials={initialsOf(user?.name ?? '?')}
            onPick={(seed) => void choosePattern(seed)}
          />
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-soft">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The picture as it stands, and a line saying whose it is. */
function Preview({
  align,
  user,
  chosen,
  busy,
  onEdit,
}: {
  align: 'center' | 'start';
  user: Me['user'] | undefined;
  chosen: AvatarRef | null;
  busy: boolean;
  onEdit: (() => void) | undefined;
}) {
  const start = align === 'start';
  return (
    <div className={start ? 'flex items-center gap-5' : 'flex flex-col items-center'}>
      <div className="shrink-0 rounded-full p-1 ring-1 ring-line">
        <Avatar
          name={user?.name ?? '?'}
          seed={user?.id}
          avatar={chosen}
          size="2xl"
          className="transition-transform duration-500"
        />
      </div>
      <div className={start ? 'flex flex-col items-start' : 'flex flex-col items-center'}>
        <p aria-live="polite" className={`h-5 text-xs text-faint ${start ? '' : 'mt-3'}`}>
          {busy ? 'Saving…' : chosen ? `This is you, @${user?.username}.` : 'No picture yet.'}
        </p>
        {onEdit ? (
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            className="mt-1 text-xs text-accent-soft underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
          >
            Edit this picture
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** On its own page the panel keeps its height between modes, so nothing below jumps; within Account it takes only what it needs. */
const panelClass = (align: 'center' | 'start') =>
  align === 'center' ? 'mt-5 min-h-[17rem]' : 'mt-5';

/** The patterns to choose from, one per tint: three to a row on a page of their own, one row within Account. */
function PatternGrid({
  patterns,
  chosen,
  busy,
  compact,
  initials,
  onPick,
}: {
  patterns: readonly string[];
  /** Shown on each pattern, so it previews the picture it would make. */
  initials: string;
  chosen: AvatarRef | null;
  busy: boolean;
  compact: boolean;
  onPick: (seed: string) => void;
}) {
  return (
    <div>
      <ul className={compact ? 'grid max-w-sm grid-cols-6 gap-2' : 'grid grid-cols-3 gap-3'}>
        {patterns.map((seed) => {
          const selected = chosen?.kind === 'generated' && chosen.seed === seed;
          return (
            <li key={seed}>
              <button
                type="button"
                aria-label={`Use the ${tintOf(seed)} pattern`}
                data-pattern
                aria-pressed={selected}
                onClick={() => onPick(seed)}
                disabled={busy}
                // The initials as they would look on this tint, hidden from
                // the button's name, which stays its own label.
                className={`grid aspect-square w-full place-items-center rounded-full font-medium ${compact ? 'text-xs' : 'text-lg'} ${initialsTone(seed)} transition-[transform,box-shadow] duration-200 hover:scale-105 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                  selected ? 'ring-2 ring-content ring-offset-2 ring-offset-surface' : ''
                }`}
              >
                <span aria-hidden="true" data-letters={initials} className={LETTERS} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
