'use client';

import { CameraIcon, ImageIcon } from '@phosphor-icons/react';
import { useId, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCoarsePointer } from '../../lib/use-coarse-pointer.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { CameraCapture } from '../welcome/camera-capture.tsx';

/**
 * The ways to put a picture in the room (B2), beside the message box:
 * choose one, or take one. A phone opens its own camera from the file
 * input; a desktop shows a live preview in a small window. Pasting a
 * screenshot into the box is the third way, handled by the composer.
 */

/** A 28px icon button, quiet until pointed at, as Replies beside it is. */
const ICON_BUTTON =
  'inline-flex size-7 items-center justify-center rounded-md text-faint transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export function PictureButtons({
  disabled,
  sending,
  onPicture,
}: {
  disabled: boolean;
  sending: boolean;
  onPicture: (image: Blob) => void;
}) {
  const coarse = useCoarsePointer();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const { t } = useT();

  function picked(files: FileList | null) {
    for (const file of files ?? []) onPicture(file);
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        aria-label={t('composer.choosePictures')}
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          picked(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInput}
        type="file"
        aria-label={t('chat.box.takePhoto')}
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          picked(e.target.files);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        className={ICON_BUTTON}
        disabled={disabled || sending}
        onClick={() => fileInput.current?.click()}
        // Names start with the word in the tooltip, so speech control can say it (C9).
        aria-label={sending ? t('chat.box.sendingPicture') : t('chat.box.photoName')}
        title={sending ? t('chat.box.sendingPicture') : t('composer.photo')}
      >
        <ImageIcon size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={ICON_BUTTON}
        disabled={disabled || sending}
        onClick={() => (coarse ? cameraInput.current?.click() : setCamera(true))}
        aria-label={t('chat.box.cameraName')}
        title={t('chat.box.camera')}
      >
        <CameraIcon size={16} aria-hidden="true" />
      </button>
      {camera ? (
        <CameraDialog
          onClose={() => setCamera(false)}
          onCapture={(frame) => {
            setCamera(false);
            onPicture(frame);
          }}
        />
      ) : null}
    </>
  );
}

/** A live preview, on a desktop, and the button that takes the picture. */
function CameraDialog({
  onClose,
  onCapture,
}: {
  onClose: () => void;
  onCapture: (frame: Blob) => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const { t } = useT();

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[8vh] w-[min(30rem,calc(100%-2rem))] overscroll-contain rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {t('chat.box.takePhoto')}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('chat.close')}
        </button>
      </div>
      <div className="p-5">
        <CameraCapture shape="landscape" busy={false} onCapture={onCapture} />
      </div>
    </dialog>
  );
}
