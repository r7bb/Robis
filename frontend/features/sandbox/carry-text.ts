/**
 * Text carried from the landing into a sandbox (`carried-plan.ts`,
 * `carried-rule.ts`), as one plain line: line breaks and tabs as spaces,
 * other control, format and separator characters dropped, at most `max`
 * characters, cut between whole characters so an emoji is never split.
 */
export function carriedLine(text: string, max: number): string {
  const line = text
    .replace(/[\n\r\t]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  return Array.from(line).slice(0, max).join('').trim();
}
