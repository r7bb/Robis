'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { attachableKind, titleFromFileName } from '../../lib/attachable.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { boardHref, triageHref } from '../../lib/links.ts';
import { remembered } from '../../lib/remembered.ts';
import { type LinkShare, shareFromQuery } from '../../lib/share-link.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { AttachmentFiles } from '../issues/attachment-files.tsx';

/**
 * What another app shared to Robis (C8), waiting in the service worker's
 * share cache: pick the board, check the title, and it becomes an issue,
 * with the pictures and PDFs attached and any link or words as its first
 * comment.
 * Every step goes through the offline queue, so it works with no signal and
 * lands once the phone is back online.
 */

const SHARE_CACHE = 'robis-share';
const TITLE_MAX = 200;

/** A shared PDF, with the name it came under. */
type SharedPdf = { blob: Blob; name: string };
type Shared = { title: string; text: string; url: string; images: Blob[]; pdfs: SharedPdf[] };
/** A board to share onto; with triage on, what is shared waits in its inbox first. */
type Board = { workspaceId: string; projectId: string; label: string; triage: boolean };

async function readShare(): Promise<Shared | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(SHARE_CACHE);
  const meta = await cache.match('/share/inbox/meta');
  if (!meta) return null;
  const head = (await meta.json()) as {
    title: string;
    text: string;
    url: string;
    files: number;
    names?: string[];
  };
  const images: Blob[] = [];
  const pdfs: SharedPdf[] = [];
  for (let i = 0; i < head.files; i++) {
    const file = await cache.match(`/share/inbox/file-${i}`);
    // Read whole into memory: a blob straight from the cache can be backed
    // by its entry, and the cache is emptied once the share is filed, which
    // could leave the queued picture with nothing to send.
    if (file) {
      const type = file.headers.get('content-type') ?? '';
      const blob = new Blob([await file.arrayBuffer()], { type });
      if (attachableKind(type) === 'pdf')
        pdfs.push({ blob, name: head.names?.[i] || 'document.pdf' });
      else images.push(blob);
    }
  }
  return { title: head.title, text: head.text, url: head.url, images, pdfs };
}

/**
 * Keep a share made by a link where a share from another app waits, so it
 * lasts through signing in. Never in place of photos or PDFs still waiting
 * to be filed: a link cannot throw those away.
 */
async function keepLinkedShare(linked: LinkShare) {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(SHARE_CACHE);
  const waiting = await cache.match('/share/inbox/meta');
  if (waiting && ((await waiting.json()) as { files?: number }).files) return;
  for (const key of await cache.keys()) await cache.delete(key);
  await cache.put('/share/inbox/meta', Response.json({ ...linked, files: 0, names: [] }));
}

/** What waits to be filed: a link's share kept first, or whatever another app shared. */
async function loadShare(linked: LinkShare | null): Promise<Shared | null> {
  const fromLink = linked ? { ...linked, images: [], pdfs: [] } : null;
  try {
    if (linked) await keepLinkedShare(linked);
    return (await readShare()) ?? fromLink;
  } catch {
    // No cache to keep it in (a private window, say): it is still shown.
    return fromLink;
  }
}

async function forgetShare() {
  if (typeof caches !== 'undefined') await caches.delete(SHARE_CACHE);
}

function firstTitle(shared: Shared, locale: Locale): string {
  const pdf = shared.pdfs[0] ? titleFromFileName(shared.pdfs[0].name) : '';
  const line = [
    shared.title,
    shared.text,
    pdf,
    shared.url,
    shared.images.length ? translate(locale, 'share.photo') : '',
  ]
    .map((value) => value.split('\n')[0]?.trim() ?? '')
    .find(Boolean);
  return (line ?? translate(locale, 'share.fromApp')).slice(0, TITLE_MAX);
}

const FIELD =
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** Every board the person can put an issue on, as "Workspace / Board". */
function useBoards() {
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: remembered('workspaces', () => call(contracts['workspaces.list'])),
    retry: false,
  });
  const list = workspaces.data?.workspaces ?? [];
  const boards = useQuery({
    queryKey: ['share-boards', list.map((w) => w.id).join(',')],
    enabled: list.length > 0,
    queryFn: async () => {
      const all: Board[] = [];
      for (const workspace of list) {
        const { projects } = await remembered(`projects:${workspace.id}`, () =>
          call(contracts['projects.list'], { params: { workspaceId: workspace.id } }),
        )();
        for (const project of projects) {
          all.push({
            workspaceId: workspace.id,
            projectId: project.id,
            label: `${workspace.name} / ${project.name}`,
            triage: project.triageEnabled,
          });
        }
      }
      return all;
    },
  });
  const signedOut = workspaces.error instanceof ApiError && workspaces.error.status === 401;
  return { boards: boards.data ?? [], ready: boards.isSuccess, signedOut };
}

/** Make the issue, attach the pictures and PDFs and leave the words, all through the queue. */
async function fileShare(shared: Shared, board: Board, title: string, locale: Locale) {
  const engine = getSyncEngine();
  const { workspaceId, projectId } = board;
  const issue = await engine.createIssue(workspaceId, projectId, {
    title: title.trim().slice(0, TITLE_MAX) || firstTitle(shared, locale),
    // Something from outside: where the board has triage on, it waits there to be decided.
    triage: true,
  });
  for (const image of shared.images) {
    await engine.queueAttachment(workspaceId, issue.id, image, image.type);
  }
  for (const pdf of shared.pdfs) {
    await engine.queueAttachment(workspaceId, issue.id, pdf.blob, 'application/pdf', pdf.name);
  }
  const words = [shared.text, shared.url].filter(Boolean).join('\n\n').trim();
  if (words) await engine.queueComment(workspaceId, issue.id, words);
  await forgetShare();
  void engine.flush();
}

export function ShareView() {
  const { t, locale } = useT();
  const router = useRouter();
  const [shared, setShared] = useState<Shared | null | undefined>(undefined);
  const [picked, setPicked] = useState('');
  // Unset until edited, so the suggested title follows the language once it is read.
  const [editedTitle, setTitle] = useState<string | null>(null);
  const title = editedTitle ?? (shared ? firstTitle(shared, locale) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read once: a second run (a remount, strict mode) would race the first's keeping.
  const loaded = useRef(false);
  const { boards, ready, signedOut } = useBoards();

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const linked = shareFromQuery(window.location.search);
    // Read once and kept: the address is left plain, so a reload shows what is kept.
    if (linked) window.history.replaceState(null, '', '/share');
    loadShare(linked).then(setShared);
  }, []);

  const chosen = boards.find((b) => `${b.workspaceId}:${b.projectId}` === picked) ?? boards[0];
  const preview = useMemo(
    () => (shared?.images ?? []).map((image) => URL.createObjectURL(image)),
    [shared],
  );
  useEffect(
    () => () => {
      for (const url of preview) URL.revokeObjectURL(url);
    },
    [preview],
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!shared || !chosen) return;
    setBusy(true);
    setError(null);
    try {
      await fileShare(shared, chosen, title, locale);
      router.replace(
        chosen.triage
          ? triageHref(chosen.workspaceId, chosen.projectId)
          : boardHref(chosen.workspaceId, chosen.projectId),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('share.failed'));
      setBusy(false);
    }
  }

  if (signedOut) {
    return (
      <p className="text-sm text-muted">
        {t('share.signInFirst')}{' '}
        <Link href="/login" className="text-accent-soft hover:underline">
          {t('share.signIn')}
        </Link>
      </p>
    );
  }
  if (shared === undefined) return <p className="text-sm text-faint">{t('share.looking')}</p>;
  if (shared === null) {
    return (
      <p className="text-sm text-muted">
        {t('share.nothing')}{' '}
        <code className="break-all font-mono text-xs text-content">/share?title=…&amp;url=…</code>
      </p>
    );
  }

  return (
    <form onSubmit={save} className="space-y-4" aria-label={t('share.formLabel')}>
      {preview.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2">
          {preview.map((url, i) => (
            <li key={url}>
              {/* biome-ignore lint/performance/noImgElement: a local blob, not an optimisable asset */}
              <img
                src={url}
                alt={t('share.imageAlt', { number: i + 1, count: preview.length })}
                className="aspect-square w-full rounded-lg object-cover"
              />
            </li>
          ))}
        </ul>
      ) : null}
      <AttachmentFiles
        rows={shared.pdfs.map((pdf, i) => ({
          id: `shared-${i}`,
          name: pdf.name,
          bytes: pdf.blob.size,
          note: t('share.attached'),
        }))}
      />
      {shared.text || shared.url ? (
        <p className="whitespace-pre-wrap break-words rounded-lg border border-line p-3 text-sm text-muted">
          {[shared.text, shared.url].filter(Boolean).join('\n')}
        </p>
      ) : null}
      <label className="block text-xs text-faint">
        {t('share.title')}
        <input
          className={`${FIELD} mt-1`}
          required
          maxLength={TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block text-xs text-faint">
        {t('share.board')}
        <select
          className={`${FIELD} mt-1`}
          value={chosen ? `${chosen.workspaceId}:${chosen.projectId}` : ''}
          onChange={(e) => setPicked(e.target.value)}
        >
          {boards.map((b) => (
            <option
              key={`${b.workspaceId}:${b.projectId}`}
              value={`${b.workspaceId}:${b.projectId}`}
            >
              {b.triage ? t('share.toTriage', { board: b.label }) : b.label}
            </option>
          ))}
        </select>
      </label>
      {boards.length === 0 && ready ? (
        <p className="text-xs text-faint">{t('share.noBoards')}</p>
      ) : null}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || !chosen}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {busy ? t('share.saving') : t('share.make')}
        </button>
        <button
          type="button"
          className="text-sm text-muted hover:text-content"
          onClick={() => void forgetShare().then(() => setShared(null))}
        >
          {t('share.discard')}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger-soft">
          {error}
        </p>
      ) : null}
    </form>
  );
}
