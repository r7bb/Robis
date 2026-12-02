'use client';

import { useEffect, useRef, useState } from 'react';
import { LOOKS } from '../../lib/photo-edit/color.ts';
import { drawEdit, type Edit } from '../../lib/photo-edit/render.ts';

/** A look's thumbnail side, in pixels drawn (shown at half that). */
const THUMB_PX = 128;

/**
 * Each look as a small picture of this photo, framed as it is now, so the
 * choice is made by seeing rather than by name. Drawn once per framing,
 * after the photo itself has been drawn.
 */
export function LookStrip({
  photo,
  edit,
  aspect,
  onChoose,
}: {
  photo: ImageBitmap;
  edit: Edit;
  aspect: number;
  onChoose: (lookId: string) => void;
}) {
  const thumbs = useThumbs(photo, edit, aspect);
  return (
    <div
      role="radiogroup"
      aria-label="Looks"
      className="photo-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,black_10px,black_calc(100%-24px),transparent)]"
    >
      {LOOKS.map((look) => {
        const chosen = edit.lookId === look.id;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a strip of picture buttons, each a radio by role
          <button
            key={look.id}
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={() => onChoose(look.id)}
            className="group flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-lg p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <span
              className={`block h-16 w-16 overflow-hidden rounded-lg bg-surface ring-2 transition-[box-shadow,transform] duration-200 group-active:scale-95 ${
                chosen ? 'ring-accent' : 'ring-transparent group-hover:ring-line'
              }`}
            >
              {thumbs[look.id] ? (
                // biome-ignore lint/performance/noImgElement: a local object URL, never fetched
                <img
                  src={thumbs[look.id]}
                  alt=""
                  width={64}
                  height={64}
                  className="h-full w-full object-cover"
                />
              ) : null}
            </span>
            <span className={`text-[11px] ${chosen ? 'text-content' : 'text-muted'}`}>
              {look.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Object URLs of each look's thumbnail, made again only when the framing or
 * sliders change. The last set stays shown until the next is ready, and is
 * let go then, or when the strip closes.
 */
function useThumbs(photo: ImageBitmap, edit: Edit, aspect: number): Record<string, string> {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const shown = useRef<string[]>([]);
  const { framing, sliders } = edit;

  useEffect(
    () => () => {
      for (const url of shown.current) URL.revokeObjectURL(url);
    },
    [],
  );

  useEffect(() => {
    let gone = false;
    // After the preview has had its frame, so choosing stays quick.
    const timer = setTimeout(async () => {
      const made = await makeThumbs(photo, { framing, sliders }, aspect);
      if (gone) {
        for (const url of Object.values(made)) URL.revokeObjectURL(url);
        return;
      }
      for (const url of shown.current) URL.revokeObjectURL(url);
      shown.current = Object.values(made);
      setThumbs(made);
    }, 120);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [photo, framing, sliders, aspect]);
  return thumbs;
}

/** Each look drawn small, in the frame's own shape so nothing is stretched, as object URLs. */
async function makeThumbs(
  photo: ImageBitmap,
  { framing, sliders }: Pick<Edit, 'framing' | 'sliders'>,
  aspect: number,
): Promise<Record<string, string>> {
  const made: Record<string, string> = {};
  for (const look of LOOKS) {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_PX;
    canvas.height = Math.round(THUMB_PX / aspect);
    drawEdit(canvas, photo, { lookId: look.id, sliders, framing }, aspect);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
    if (blob) made[look.id] = URL.createObjectURL(blob);
  }
  return made;
}
