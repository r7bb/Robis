import { COMMENT_MAX_LENGTH } from '@robis/shared';
import { z } from 'zod';

/**
 * What the Worker posts for each mail (see
 * `integrations/cloudflare-email-worker`), and how its words are written
 * into an issue or a comment: what they wrote, then a line saying it came
 * by email and from whom, so the team can answer. Plain text throughout.
 */

/** The largest body a hook reads: a mail with a few attachments, in base64. */
export const MAIL_BODY_MAX_BYTES = 10 * 1024 * 1024;
/** Attachments read from one mail at most; past this they are left off, with a note. */
export const MAIL_ATTACHMENTS_MAX = 10;

const optionalText = (max: number) => z.string().max(max).nullish();

const attachment = z.object({
  filename: z.string().max(1000).nullish(),
  contentType: z.string().max(255).nullish(),
  base64: z.string(),
});

export const mailPayload = z.object({
  from: z.string().min(1).max(1000),
  to: z.string().max(4000).nullish(),
  subject: z.string().max(10_000).nullish(),
  text: z.string().nullish(),
  html: z.string().nullish(),
  messageId: z.string().min(1).max(1000),
  inReplyTo: optionalText(1000),
  references: optionalText(50_000),
  /** The Auto-Submitted header, or what the Worker read from other auto-reply headers. */
  autoSubmitted: optionalText(200),
  attachments: z.array(attachment).max(100).nullish(),
});

export type MailPayload = z.infer<typeof mailPayload>;
export type MailAttachment = z.infer<typeof attachment>;

/** The longest an issue's description may be. */
const DESCRIPTION_MAX = 20_000;

/** Said where words were cut to fit. */
const CUT = '\n\n[The rest of this email was cut to fit.]';

/** A file's name as a note may say it: one line, short. */
export function noteName(filename: string | null | undefined): string {
  // No control characters: a name is one line of words.
  const name = [...(filename ?? '')]
    .filter((char) => char.charCodeAt(0) >= 32 && char !== '\u007f')
    .join('')
    .trim()
    .slice(0, 100);
  return name || 'a file with no name';
}

/** The lines saying which files were left off, and why. */
function notesBlock(notes: readonly string[]): string {
  return notes.length === 0 ? '' : `\n\n${notes.map((note) => `Not attached: ${note}`).join('\n')}`;
}

/** Words, then the footer and notes, cut so the whole fits in `max` characters. */
function fitted(words: string, footer: string, max: number): string {
  const room = max - footer.length;
  const body =
    words.length > room ? `${words.slice(0, Math.max(0, room - CUT.length))}${CUT}` : words;
  return body ? `${body}${footer}` : footer.trimStart();
}

/** An issue's description for a new mail. */
export function mailDescription(words: string, sender: string, notes: readonly string[]): string {
  return fitted(
    words,
    `\n\nSent by email\nReply to: ${sender}${notesBlock(notes)}`,
    DESCRIPTION_MAX,
  );
}

/** A comment's words for a reply. */
export function mailComment(words: string, sender: string, notes: readonly string[]): string {
  return fitted(
    words,
    `\n\nReplied by email from ${sender}${notesBlock(notes)}`,
    COMMENT_MAX_LENGTH,
  );
}
