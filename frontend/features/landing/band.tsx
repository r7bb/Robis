import Image from 'next/image';

/**
 * The shared pieces of the public pages: the two button styles and a
 * framed screenshot.
 *
 * The centred bands on alternating greys that used to live here are gone:
 * How it works now uses the landing page's chapters (`chapter.tsx`), so the
 * two pages cannot drift apart.
 */

export const FILLED =
  'inline-flex items-center justify-center rounded-full border border-transparent bg-accent px-7 py-3 text-base font-medium text-accent-contrast transition-[background-color,transform] duration-[var(--quick)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-4 focus-visible:ring-offset-surface active:scale-[0.98]';

export const OUTLINED =
  'inline-flex items-center justify-center rounded-full border border-accent-soft/50 px-7 py-3 text-base font-medium text-accent-soft transition-[background-color,border-color,transform] duration-[var(--quick)] ease-[var(--ease)] hover:border-accent-soft hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-4 focus-visible:ring-offset-surface active:scale-[0.98]';

/** A screenshot at its natural aspect ratio. */
export function Shot({
  src,
  alt,
  priority,
  className = '',
}: {
  src: string;
  alt: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={1440}
      height={900}
      priority={priority}
      sizes="(max-width: 1024px) 100vw, 1100px"
      className={`mx-auto h-auto w-full rounded-xl border border-white/10 shadow-2xl shadow-black/60 ${className}`}
    />
  );
}
