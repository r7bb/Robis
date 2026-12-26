'use client';

import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useOpenPalette } from './command-provider.tsx';

/** The palette's shortcut, shown where people look for search, and a way in by pointer. */
export function PaletteButton({ className = '' }: { className?: string }) {
  const open = useOpenPalette();
  const mod = useModKey();
  const { t } = useT();
  if (!open) return null;
  return (
    <button
      type="button"
      onClick={open}
      title={t('top.palette', { key: mod })}
      aria-keyshortcuts="Meta+K Control+K"
      className={`flex items-center gap-0.5 rounded px-1 py-0.5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${className}`}
    >
      {/* Named by hidden text, with the shortcut shown but not read (C9). */}
      <span className="sr-only">{t('top.paletteOpen')}</span>
      <span aria-hidden="true" className="flex items-center gap-0.5">
        <Kbd>{mod}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}
