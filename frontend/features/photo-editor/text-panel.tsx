'use client';

import { useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  changed,
  OVERLAY_COLOURS,
  OVERLAY_TEXT_MAX,
  type Overlay,
  removed,
  STICKERS,
  stickerOverlay,
  textOverlay,
} from '../../lib/photo-edit/overlays.ts';

/**
 * Words and stickers for a story photo: write something and add it, or tap
 * a sticker; then drag it into place on the photo. The one picked can be
 * recoloured, boxed, resized or taken off.
 */
export function TextPanel({
  overlays,
  picked,
  onChange,
  onPick,
}: {
  overlays: readonly Overlay[];
  picked: string | null;
  onChange: (next: Overlay[]) => void;
  onPick: (id: string | null) => void;
}) {
  const [draft, setDraft] = useState('');
  const sizeId = useId();
  const { t } = useT();
  const chosen = overlays.find((overlay) => overlay.id === picked) ?? null;

  function add(overlay: Overlay) {
    onChange([...overlays, overlay]);
    onPick(overlay.id);
  }

  const chip =
    'rounded-lg border border-line px-3 py-1.5 text-xs text-content transition-[background-color,transform] hover:bg-surface active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40';

  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          add(textOverlay(draft, chosen?.colour));
          setDraft('');
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={OVERLAY_TEXT_MAX}
          placeholder={t('photo.writePlaceholder')}
          aria-label={t('photo.writeLabel')}
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-content placeholder:text-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        />
        <button type="submit" disabled={!draft.trim()} className={chip}>
          {t('photo.add')}
        </button>
      </form>

      <fieldset className="flex flex-wrap gap-1">
        <legend className="sr-only">{t('photo.stickers')}</legend>
        {STICKERS.map((mark) => (
          <button
            key={mark}
            type="button"
            aria-label={t('photo.addSticker', { mark })}
            onClick={() => add(stickerOverlay(mark))}
            className="grid h-8 w-8 place-items-center rounded-lg text-lg transition-[background-color,transform] hover:bg-surface active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {mark}
          </button>
        ))}
      </fieldset>

      {chosen ? (
        <div className="space-y-2 rounded-lg border border-line p-2.5">
          {chosen.kind === 'text' ? (
            <div className="flex items-center gap-1.5">
              {OVERLAY_COLOURS.map((colour) => (
                <button
                  key={colour}
                  type="button"
                  aria-label={t('photo.colour', { colour })}
                  aria-pressed={chosen.colour === colour}
                  onClick={() => onChange(changed(overlays, chosen.id, { colour }))}
                  style={{ backgroundColor: colour }}
                  className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-raised transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                    chosen.colour === colour ? 'ring-2 ring-content' : 'ring-1 ring-line'
                  }`}
                />
              ))}
              <span className="flex-1" />
              <button
                type="button"
                aria-pressed={chosen.boxed}
                onClick={() => onChange(changed(overlays, chosen.id, { boxed: !chosen.boxed }))}
                className={chip}
              >
                {t('photo.box')}
              </button>
            </div>
          ) : null}
          <div className="flex items-center gap-3">
            <label htmlFor={sizeId} className="text-xs text-muted">
              {t('photo.size')}
            </label>
            <input
              id={sizeId}
              type="range"
              min={0.03}
              max={0.3}
              step={0.005}
              value={chosen.size}
              onChange={(event) =>
                onChange(changed(overlays, chosen.id, { size: Number(event.target.value) }))
              }
              className="photo-slider flex-1"
            />
            <button
              type="button"
              onClick={() => {
                onChange(removed(overlays, chosen.id));
                onPick(null);
              }}
              className={chip}
            >
              {t('photo.takeOff')}
            </button>
          </div>
        </div>
      ) : overlays.length > 0 ? (
        <p className="text-[0.6875rem] text-faint">{t('photo.tapToChange')}</p>
      ) : null}
    </div>
  );
}
