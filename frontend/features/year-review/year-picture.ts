import type { Locale } from '../../lib/i18n/locales.ts';
import { type PluralKey, translate, translatePlural } from '../../lib/i18n/translate.ts';
import { type YearCounts, type YearStats, yearNumber } from './year-review-model.ts';

/**
 * The year in review as a picture to keep or post: numbers and the year's
 * title only. No workspace, project or person's name goes on it, so it
 * says nothing about the team that the person did not mean to share.
 * Drawn in the browser and saved by the browser; nothing is uploaded.
 */

const WIDTH = 1080;
const HEIGHT = 1350;
const PAD = 96;

/** The lines the picture shows, biggest first; the ones with nothing are left off. */
export function pictureLines(
  counts: YearCounts,
  stats: YearStats,
  locale: Locale = 'en',
): string[] {
  const line = (key: PluralKey, count: number) =>
    translatePlural(locale, key, count, undefined, (n) => yearNumber(n, locale));
  return [
    stats.activeDays > 0 ? line('yearPicture.days', stats.activeDays) : '',
    stats.longestRun > 1 ? line('yearPicture.run', stats.longestRun) : '',
    counts.finished > 0 ? line('yearPicture.finished', counts.finished) : '',
    counts.messages > 0 ? line('yearPicture.messages', counts.messages) : '',
    counts.comments > 0 ? line('yearPicture.comments', counts.comments) : '',
    counts.documents > 0 ? line('yearPicture.documents', counts.documents) : '',
  ].filter(Boolean);
}

function draw(
  context: CanvasRenderingContext2D,
  counts: YearCounts,
  stats: YearStats,
  title: string,
  locale: Locale,
) {
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  context.fillStyle = '#0b0b0e';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = context.createRadialGradient(200, 0, 0, 200, 0, 1100);
  glow.addColorStop(0, 'rgba(91,93,238,0.6)');
  glow.addColorStop(1, 'rgba(91,93,238,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = 'rgba(255,255,255,0.6)';
  context.font = `600 34px ${font}`;
  context.fillText(translate(locale, 'yearPicture.heading'), PAD, PAD + 30);

  context.fillStyle = '#ffffff';
  context.font = `700 260px ${font}`;
  context.fillText(String(counts.year), PAD - 12, PAD + 300);

  context.font = `600 52px ${font}`;
  context.fillStyle = 'rgba(255,255,255,0.88)';
  context.fillText(title, PAD, PAD + 400, WIDTH - PAD * 2);

  context.font = `500 48px ${font}`;
  pictureLines(counts, stats, locale).forEach((line, index) => {
    const y = PAD + 560 + index * 92;
    context.fillStyle = '#a5b4fc';
    context.fillRect(PAD, y - 34, 10, 40);
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.fillText(line, PAD + 36, y, WIDTH - PAD * 2 - 36);
  });

  context.font = `500 32px ${font}`;
  context.fillStyle = 'rgba(255,255,255,0.45)';
  context.fillText('robis.me', PAD, HEIGHT - PAD);
}

/** Draw the picture and hand it to the browser to save. False when the browser cannot draw it. */
export async function saveYearPicture(
  counts: YearCounts,
  stats: YearStats,
  title: string,
  locale: Locale = 'en',
): Promise<boolean> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) return false;
  draw(context, counts, stats, title, locale);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `my-${counts.year}-in-robis.png`;
  link.click();
  // Long enough for the browser to start the save.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
