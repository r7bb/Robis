/**
 * `bun run icons`: the installable app's icons (C8), drawn from the same
 * geometry as frontend/app/icon.svg so the home-screen icon and the
 * favicon cannot drift. The tiles are the logo; the maskable icon keeps
 * them inside the middle 80% (the safe zone launchers crop to) on a
 * full-bleed background, since a launcher may cut it to any shape.
 */
import { MARK_GROUND, markPaths } from '@robis/web/components/brand/mark.ts';
import sharp from 'sharp';

const OUT = new URL('../../frontend/public/icons/', import.meta.url);

/** The mark's tiles on its dark ground, the 32-unit mark scaled into `size`. */
function svg(size: number, { rounded, inset }: { rounded: boolean; inset: number }) {
  const scale = (size * (1 - 2 * inset)) / 32;
  const offset = size * inset;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" rx="${rounded ? size * 0.22 : 0}" fill="${MARK_GROUND}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${markPaths()}</g>
</svg>`;
}

const ICONS = [
  { name: 'icon-192.png', size: 192, rounded: true, inset: 0.14 },
  { name: 'icon-512.png', size: 512, rounded: true, inset: 0.14 },
  { name: 'maskable-512.png', size: 512, rounded: false, inset: 0.2 },
  // iOS rounds the corners itself and shows no transparency.
  { name: 'apple-touch-icon.png', size: 180, rounded: false, inset: 0.16 },
];

for (const icon of ICONS) {
  const file = new URL(icon.name, OUT);
  await sharp(Buffer.from(svg(icon.size, icon)))
    .png()
    .toFile(file.pathname);
  console.log(`Wrote ${file.pathname}`);
}

/** The favicon: the same drawing at 32 units, a little inside its rounded ground. */
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <title>Robis</title>
  <!-- Written by \`bun run icons\` from components/brand/mark.ts; do not edit by hand. -->
  <rect width="32" height="32" rx="7" fill="${MARK_GROUND}"/>
  <g transform="translate(3.5 3.5) scale(0.78)">${markPaths()}</g>
</svg>
`;
const faviconFile = new URL('../../frontend/app/icon.svg', import.meta.url);
await Bun.write(faviconFile.pathname, favicon);
console.log(`Wrote ${faviconFile.pathname}`);
