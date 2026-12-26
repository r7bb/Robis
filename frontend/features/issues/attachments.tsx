'use client';

import { can, contracts, type ResponseOf, type Role, sniffImage, sniffPdf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BASE_URL, call } from '../../lib/api.ts';
import { ATTACHABLE_ACCEPT, fileBadge, textTypeOf } from '../../lib/attachable.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { meQuery } from '../../lib/me-query.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { useFileDrop } from '../../lib/use-file-drop.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOverlay } from '../../lib/use-overlay.ts';
import { AttachmentFiles, type FileRow } from './attachment-files.tsx';

/** An image or PDF on an issue or comment, as the contract describes it. */
export type Attachment = ResponseOf<(typeof contracts)['attachments.list']>['attachments'][number];

const MAX_BYTES = 8 * 1024 * 1024;

/** Redraw on a white canvas as a JPEG, scaled to fit. White, so a transparent PNG is not flattened onto black. */
async function redraw(file: Blob, locale: Locale): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(translate(locale, 'files.cannotOpen'));
  }
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error(translate(locale, 'files.cannotPrepare'));
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9),
  );
  if (!blob) throw new Error(translate(locale, 'files.notPrepared'));
  if (blob.size > MAX_BYTES) throw new Error(translate(locale, 'files.stillLarge'));
  return blob;
}

/**
 * Something the server will take.
 *
 * The real format is read from the file's first bytes, not trusted from its
 * name, so a mislabelled file is sent under the type it actually is. A
 * supported image under the limit goes up unchanged, so a screenshot stays a
 * crisp PNG; anything else (a phone's HEIC, an oversized photo) is redrawn
 * as a JPEG first.
 */
export async function uploadable(file: Blob, locale: Locale = 'en'): Promise<Blob> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const actual = sniffImage(head);
  if (actual && file.size <= MAX_BYTES) {
    return actual === file.type ? file : new Blob([file], { type: actual });
  }
  return redraw(file, locale);
}

/**
 * A PDF the server will take, as it is: read by its first bytes, under the
 * size limit. Null for anything that is not a PDF, so it can try the image
 * path instead.
 */
async function pdfOf(file: File, locale: Locale): Promise<File | null> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (!sniffPdf(head)) return null;
  if (file.size > MAX_BYTES)
    throw new Error(translate(locale, 'files.tooLarge', { name: file.name }));
  return file;
}

/**
 * Put one chosen file in the offline queue: a PDF or a text file as it is,
 * under its name, an image as something the server will take. Throws a
 * message to show for anything else.
 */
async function queueFile(workspaceId: string, issueId: string, file: File, locale: Locale) {
  const pdf = await pdfOf(file, locale);
  if (pdf) {
    await getSyncEngine().queueAttachment(workspaceId, issueId, pdf, 'application/pdf', pdf.name);
    return;
  }
  const text = file.type.startsWith('image/') ? null : textTypeOf(file.type, file.name);
  if (text) {
    if (file.size > MAX_BYTES) {
      throw new Error(translate(locale, 'files.tooLarge', { name: file.name }));
    }
    await getSyncEngine().queueAttachment(workspaceId, issueId, file, text, file.name);
    return;
  }
  if (!file.type.startsWith('image/')) {
    throw new Error(translate(locale, 'files.notAttachable', { name: file.name }));
  }
  const image = await uploadable(file, locale);
  await getSyncEngine().queueAttachment(workspaceId, issueId, image, image.type);
}

/** What waits on the device: an image with a preview URL, or a PDF or text file with its name. */
type Pending = {
  id: string;
  src: string | null;
  name: string | null;
  bytes: number;
  contentType: string;
};

/** Whether this person may remove this file: their own, or as an admin, anyone's. */
function canRemove(role: Role | undefined, me: string | undefined, item: Attachment): boolean {
  if (role === undefined) return false;
  const mine = me === item.uploaderId;
  return mine ? can(role, 'attachment:delete_own') : can(role, 'attachment:delete_any');
}

/** The PDFs, stored and waiting, as rows; `removal` says how to remove a stored one, if allowed. */
function fileRows(
  stored: Attachment[],
  pending: Pending[],
  removal: (item: Attachment) => (() => void) | undefined,
): FileRow[] {
  const rows: FileRow[] = [];
  for (const item of stored) {
    if (item.name === null) continue;
    const onRemove = removal(item);
    rows.push({
      id: item.id,
      name: item.name,
      bytes: item.bytes,
      url: item.url,
      badge: fileBadge(item.contentType),
      ...(onRemove ? { onRemove } : {}),
    });
  }
  for (const item of pending) {
    if (item.name !== null) {
      rows.push({
        id: item.id,
        name: item.name,
        bytes: item.bytes,
        badge: fileBadge(item.contentType),
      });
    }
  }
  return rows;
}

/** Object URLs for queued images, revoked when they are no longer shown. */
function usePendingPreviews(issueId: string, revision: number) {
  const [previews, setPreviews] = useState<Pending[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `revision` is the signal that the queue changed and must be read again
  useEffect(() => {
    let cancelled = false;
    const made: string[] = [];

    void getSyncEngine()
      .pendingAttachments(issueId)
      .then((waiting) => {
        if (cancelled) return;
        setPreviews(
          waiting.map((item) => {
            // A PDF has nothing to preview: it is shown by its name.
            const isImage = item.name === undefined;
            const src = isImage ? URL.createObjectURL(item.image) : null;
            if (src) made.push(src);
            return {
              id: item.id,
              src,
              name: item.name ?? null,
              bytes: item.image.size,
              contentType: item.contentType,
            };
          }),
        );
      });

    return () => {
      cancelled = true;
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [issueId, revision]);

  return previews;
}

/** The images, stored and waiting, as a grid of squares; a stored one opens full size. */
function ImageGrid({
  items,
  pending,
  deletable,
  onOpen,
  onRemove,
}: {
  items: Attachment[];
  pending: Pending[];
  deletable: (item: Attachment) => boolean;
  onOpen: (item: Attachment) => void;
  onRemove: (item: Attachment) => void;
}) {
  const { t } = useT();
  if (items.length === 0 && pending.length === 0) return null;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {items.map((item) => {
        return (
          <li key={item.id} className="group relative">
            <button
              type="button"
              data-attachment={item.id}
              onClick={() => onOpen(item)}
              className="block aspect-square w-full overflow-hidden rounded-lg border border-line bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              aria-label={t('files.openImage')}
            >
              {/* biome-ignore lint/performance/noImgElement: served by the API with the session cookie */}
              <img
                src={`${BASE_URL}${item.url}`}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </button>
            {deletable(item) ? (
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={t('files.removeImage')}
                className="absolute right-1.5 top-1.5 rounded-full bg-surface/85 px-2 py-0.5 text-xs text-muted backdrop-blur transition-opacity hover:text-danger-soft [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {t('issue.remove')}
              </button>
            ) : null}
          </li>
        );
      })}
      {pending.map((item) => (
        <li key={item.id} className="relative">
          {/* biome-ignore lint/performance/noImgElement: a local object URL */}
          <img
            src={item.src ?? undefined}
            alt=""
            className="aspect-square w-full rounded-lg border border-dashed border-line object-cover opacity-60"
          />
          <span className="absolute inset-x-1.5 bottom-1.5 rounded bg-surface/85 px-1.5 py-0.5 text-center text-[11px] text-muted backdrop-blur">
            {t('files.waiting')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Where files dragged onto the page will go: over everything, never in the way of the drop. */
function DropZone({ shown }: { shown: boolean }) {
  const { t } = useT();
  if (!shown) return null;
  return (
    <div
      aria-hidden
      className="drop-zone pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-surface/85 backdrop-blur-sm"
    >
      <div className="text-center">
        <p className="text-base font-medium text-content">{t('files.dropTitle')}</p>
        <p className="mt-1 text-sm text-muted">{t('files.dropNote')}</p>
      </div>
    </div>
  );
}

/**
 * Images and PDFs on an issue: add from the device or the camera, drop
 * them anywhere on the page, or paste a screenshot.
 *
 * Every file goes through the offline queue, so one added on a train waits
 * on the device -- shown here as waiting -- and uploads exactly once when the
 * network returns. Clicking an image opens it full size; clicking a PDF
 * downloads it.
 */
export function IssueAttachments({
  workspaceId,
  issueId,
  role,
}: {
  workspaceId: string;
  issueId: string;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Attachment | null>(null);
  const viewer = useRef<HTMLDivElement>(null);
  // Tab kept inside the full-size view, Escape closing it, and focus back on
  // the picture that opened it (C9).
  const shut = useLeaving(viewer, () => setOpen(null));
  // Back to the picture it opened from, even when the list was drawn anew meanwhile.
  // Kept past closing, as focus goes back after the viewer has gone.
  const lastOpened = useRef<string | null>(null);
  if (open) lastOpened.current = open.id;
  useOverlay({
    active: open !== null,
    onClose: shut,
    panel: viewer,
    returnFocus: () => {
      const id = lastOpened.current;
      return id
        ? document.querySelector<HTMLElement>(`[data-attachment="${CSS.escape(id)}"]`)
        : null;
    },
  });

  const key = useMemo(() => ['attachments', workspaceId, issueId] as const, [workspaceId, issueId]);
  const list = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['attachments.list'], { params: { workspaceId, issueId } }),
  });
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  const pending = usePendingPreviews(issueId, revision);

  const canAdd = role !== undefined && can(role, 'attachment:create');

  const flush = useCallback(async () => {
    const result = await getSyncEngine().flush();
    // An image the server will never take is dropped from the queue; say so
    // rather than let its "waiting" tile quietly disappear.
    const refused = result.refused.find((item) => item.kind === 'attachment.upload');
    if (refused) setError(t('files.refused', { reason: refused.message }));
    setRevision((n) => n + 1);
    await queryClient.invalidateQueries({ queryKey: key });
  }, [queryClient, key, t]);

  // The network coming back is the moment a queued image can go up.
  useEffect(() => {
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [flush]);

  async function add(files: FileList | File[] | null) {
    setError(null);
    for (const file of files ?? []) {
      try {
        await queueFile(workspaceId, issueId, file, locale);
      } catch (cause) {
        setError((cause as Error).message);
      }
    }
    setRevision((n) => n + 1);
    await flush();
  }

  const remove = useMutation({
    mutationFn: (attachment: Attachment) =>
      call(contracts['attachments.delete'], {
        params: { workspaceId, attachmentId: attachment.id },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  const dragging = useFileDrop((files) => void add(files), canAdd);

  // Paste a screenshot anywhere on the page, unless typing in a field.
  useEffect(() => {
    if (!canAdd) return;
    function onPaste(event: globalThis.ClipboardEvent) {
      // The target can be the window or a text node, neither of which has
      // `closest`; only an element can be a field someone is typing in.
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, [contenteditable="true"]')
      ) {
        return;
      }
      const images = [...(event.clipboardData?.items ?? [])]
        .filter((item) => item.type.startsWith('image/'))
        .flatMap((item) => item.getAsFile() ?? []);
      if (images.length > 0) {
        event.preventDefault();
        void add(images);
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // A comment's images are shown under that comment, not here.
  const all = (list.data?.attachments ?? []).filter((item) => item.commentId === null);
  const items = all.filter((item) => item.name === null);
  const pendingImages = pending.filter((item) => item.src !== null);
  const deletable = (item: Attachment) => canRemove(role, me.data?.user.id, item);
  const files = fileRows(all, pending, (item) =>
    deletable(item) ? () => remove.mutate(item) : undefined,
  );
  const nothing = all.length === 0 && pending.length === 0;
  if (nothing && !canAdd) return null;

  return (
    <section className="mt-8" aria-labelledby={`${issueId}-attachments`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={`${issueId}-attachments`} className="text-sm font-semibold text-content">
          {t('files.heading')}
          {all.length > 0 ? (
            <span className="ml-2 font-normal tabular-nums text-faint">{all.length}</span>
          ) : null}
        </h2>

        {canAdd ? (
          <div className="flex items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              aria-label={t('files.choose')}
              accept={ATTACHABLE_ACCEPT}
              multiple
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                void add(event.target.files);
                event.target.value = '';
              }}
            />
            <input
              ref={cameraInput}
              type="file"
              aria-label={t('files.takePhoto')}
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                void add(event.target.files);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => cameraInput.current?.click()}
              className="rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:hidden"
            >
              {t('files.camera')}
            </button>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="rounded-md border border-line px-2.5 py-1 text-xs text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('files.addFile')}
            </button>
          </div>
        ) : null}
      </div>

      {nothing ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-4 text-center text-sm text-faint sm:py-6">
          {t('files.none')}
          {/* Dropping and pasting need a mouse and a keyboard: a touch screen is told only what it can do. */}
          <span className="[@media(pointer:coarse)]:hidden">{t('files.noneMore')}</span>.
        </p>
      ) : null}
      <ImageGrid
        items={items}
        pending={pendingImages}
        deletable={deletable}
        onOpen={setOpen}
        onRemove={(item) => remove.mutate(item)}
      />
      <AttachmentFiles rows={files} />
      <DropZone shown={dragging} />

      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {error}
        </p>
      ) : null}

      {open ? (
        // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; from the keyboard Escape (useOverlay) and the Close button do
        <div
          ref={viewer}
          role="dialog"
          aria-modal="true"
          aria-label={t('files.fullSize')}
          tabIndex={-1}
          onClick={shut}
          className="modal-layer fixed inset-0 z-50 grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
        >
          {/* Something to hold focus, and a way out for anyone who does not know Escape (C9). */}
          <button
            type="button"
            onClick={shut}
            className="absolute right-4 top-4 rounded-md bg-raised px-3 py-1.5 text-sm text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('files.close')}
          </button>
          {/* biome-ignore lint/performance/noImgElement: served by the API with the session cookie */}
          <img
            src={`${BASE_URL}${open.url}`}
            alt=""
            className="modal-panel max-h-full max-w-full rounded-lg shadow-2xl"
            style={
              open.width && open.height ? { aspectRatio: `${open.width} / ${open.height}` } : {}
            }
          />
        </div>
      ) : null}
    </section>
  );
}
