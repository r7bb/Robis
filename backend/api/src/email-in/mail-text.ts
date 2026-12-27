import { createHash } from 'node:crypto';
import { cleanPublicText } from '@robis/shared';

/**
 * The words of a mail a board took (email in), made plain: HTML turned into
 * text (never rendered), the quoted thread below a reply cut off, the issue
 * key a subject names, and the keys mails are known by. Pure, so each rule
 * is tested on its own.
 */

/** Read this much HTML at most: past it is a newsletter, not a request. */
const HTML_READ_MAX = 2 * 1024 * 1024;

/** Elements whose content is never words to read. */
const SKIPPED = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'xml']);
/** Elements that start a new line where they open or close. */
const BLOCKS = new Set([
  'address',
  'article',
  'blockquote',
  'br',
  'dd',
  'div',
  'dl',
  'dt',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tr',
  'ul',
]);

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '-',
  mdash: '-',
  bull: '•',
  middot: '·',
  euro: '€',
  pound: '£',
};

/** `&amp;`, `&#39;` and `&#x27;` as the characters they stand for; anything else as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      // Nothing hidden, nothing out of range, no lone surrogate halves.
      if (code < 32 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '';
      return String.fromCodePoint(code);
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

/** The tag's name in lower case, or null for a stray `<`. */
function tagName(tag: string): string | null {
  const match = /^<\/?\s*([a-z][a-z0-9:-]*)/i.exec(tag);
  return match ? match[1]!.toLowerCase() : null;
}

/** Where the text continues after `from`, past the end of `closing`; the end if it never comes. */
function past(source: string, lower: string, from: number, closing: string): number {
  const end = lower.indexOf(closing, from);
  if (end === -1) return source.length;
  const after = source.indexOf('>', end);
  return after === -1 ? source.length : after + 1;
}

/**
 * The tag that opens at `open`: what it adds to the words (a line break, a
 * list item's dash, or nothing) and where reading goes on. A comment, and
 * a script's or style's content, are passed over whole.
 */
function readTag(source: string, lower: string, open: number): { words: string; next: number } {
  if (lower.startsWith('<!--', open)) {
    const end = lower.indexOf('-->', open + 4);
    return { words: '', next: end === -1 ? source.length : end + 3 };
  }
  const close = source.indexOf('>', open + 1);
  if (close === -1) return { words: '', next: source.length };
  const tag = source.slice(open, close + 1);
  const name = tagName(tag);
  const closing = tag.startsWith('</');
  if (!name) return { words: '', next: close + 1 };
  if (SKIPPED.has(name) && !closing && !tag.endsWith('/>')) {
    return { words: '', next: past(source, lower, close + 1, `</${name}`) };
  }
  // The next item starts its own line, so the end of one adds none.
  if (name === 'li') return { words: closing ? '' : '\n- ', next: close + 1 };
  return { words: BLOCKS.has(name) ? '\n' : '', next: close + 1 };
}

/**
 * A mail's HTML as plain text: tags taken out and never interpreted, the
 * content of scripts, styles and the head dropped, a line break where a
 * block or a `<br>` was, list items as "- ", entities decoded. A scanner
 * that only moves forward, so no input can make it slow.
 */
export function htmlToText(html: string): string {
  const source = html.slice(0, HTML_READ_MAX);
  const lower = source.toLowerCase();
  let out = '';
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    if (open === -1) {
      out += source.slice(at);
      break;
    }
    out += source.slice(at, open);
    const step = readTag(source, lower, open);
    out += step.words;
    at = step.next;
  }
  return decodeEntities(out)
    .replace(/[ \t ]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "On Tue, 3 May 2026 at 10:02, Sam <sam@example.com> wrote:", in the languages mail apps write it in. */
const ATTRIBUTION =
  /^(?:on|le|el|am|il|op|em)\s.{1,300}(?:wrote|a écrit|escribió|schrieb|ha scritto|schreef|escreveu)\s*:?\s*$/i;
/** German puts the name after the verb: "Am 03.05.2026 schrieb Sam <sam@example.com>:". */
const ATTRIBUTION_AFTER = /^am\s.{1,300}\sschrieb\s.{1,300}:\s*$/i;
/** Outlook's and older clients' line above the quoted mail. */
const ORIGINAL = /^-{2,}\s*(?:original message|mensaje original|ursprüngliche nachricht)\s*-{2,}/i;
/** Outlook's header block: a From: line with a Sent: or Date: line soon after. */
const HEADER_FROM = /^\*?(?:from|de|von):\*?\s/i;
const HEADER_SENT = /^\*?(?:sent|date|enviado|fecha|gesendet|datum):\*?\s/i;
/** A line of underscores Outlook puts above that block. */
const RULE = /^_{10,}$/;
/** The signature separator, "-- " on a line of its own. */
const SIGNATURE = /^-- ?$/;

/** Whether line `i` is an attribution: "On ... wrote:", perhaps wrapped onto the next line. */
function isAttribution(lines: readonly string[], i: number): boolean {
  const line = lines[i]!.trim();
  if (ATTRIBUTION.test(line) || ATTRIBUTION_AFTER.test(line)) return true;
  const next = lines[i + 1]?.trim() ?? '';
  return /^(?:on|le|el|am)\s/i.test(line) && ATTRIBUTION.test(`${line} ${next}`);
}

/** Whether line `i` starts Outlook's block: a rule above From:, or From: with Sent: soon after. */
function isHeaderBlock(lines: readonly string[], i: number): boolean {
  const line = lines[i]!.trim();
  if (RULE.test(line)) return HEADER_FROM.test(lines[i + 1]?.trim() ?? '');
  if (!HEADER_FROM.test(line)) return false;
  return lines.slice(i + 1, i + 5).some((l) => HEADER_SENT.test(l.trim()));
}

/** Where the quoted thread starts, as a line number, or -1 when nothing is quoted. */
function quoteStart(lines: readonly string[]): number {
  return lines.findIndex(
    (line, i) =>
      isAttribution(lines, i) ||
      ORIGINAL.test(line.trim()) ||
      SIGNATURE.test(line) ||
      isHeaderBlock(lines, i),
  );
}

/**
 * What someone wrote above the thread they replied to: everything from the
 * first common quote marker down is cut, then any quoted lines ("> ") left
 * at the end. Text that is all quote is kept whole rather than lost.
 */
export function trimQuoted(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const start = quoteStart(lines);
  const kept = start === -1 ? lines : lines.slice(0, start);
  while (kept.length > 0 && /^\s*(?:>.*)?$/.test(kept[kept.length - 1]!)) kept.pop();
  const trimmed = kept.join('\n').trim();
  return trimmed || text.trim();
}

/** The words of a mail: its text part, else its HTML made plain; the quoted thread cut, hidden characters gone. */
export function mailWords(mail: { text?: string | null; html?: string | null }): string {
  const text = mail.text?.trim() ? mail.text : htmlToText(mail.html ?? '');
  return cleanPublicText(trimQuoted(text));
}

/** An issue key in square brackets in a subject, `[WEB-12]`, the first one. */
export function keyTag(subject: string): { key: string; number: number } | null {
  const match = /\[([A-Za-z][A-Za-z0-9]{0,9})-(\d{1,9})\]/.exec(subject);
  return match ? { key: match[1]!.toUpperCase(), number: Number(match[2]) } : null;
}

/** The longest title an issue may have. */
const TITLE_MAX = 200;

/** A subject as an issue's title: one line, without "Re:" or "Fwd:" in front. */
export function subjectTitle(subject: string): string {
  const line = cleanPublicText(subject).replace(/\s*\n+\s*/g, ' ');
  const bare = line.replace(/^(?:\s*(?:re|fwd?|aw|sv|wg|tr|rv|enc)\s*(?:\[\d+\])?\s*:\s*)+/i, '');
  const title = bare.trim().slice(0, TITLE_MAX).trim();
  return title || 'Email with no subject';
}

/** A Message-ID without its angle brackets or spaces, or null when there is none. */
function bareId(id: string): string | null {
  const bare = id.trim().replace(/^<|>$/g, '').trim();
  return bare.length > 0 && bare.length <= 998 && !/\s/.test(bare) ? bare : null;
}

/** What a mail is known by here: a SHA-256 of its Message-ID, never the ID itself. */
export function messageKey(messageId: string): string | null {
  const bare = bareId(messageId);
  return bare ? createHash('sha256').update(bare, 'utf8').digest('hex') : null;
}

/** The Message-IDs a mail answers, nearest first, at most this many. */
const REFERENCES_MAX = 20;

/** The keys of the mails a reply names in In-Reply-To and References, nearest first. */
export function referencedKeys(inReplyTo?: string | null, references?: string | null): string[] {
  const ids = [
    ...(inReplyTo?.match(/<[^<>\s]{1,998}>/g) ?? (inReplyTo ? [inReplyTo] : [])),
    // References lists the oldest first: the nearest is the last.
    ...(references?.match(/<[^<>\s]{1,998}>/g) ?? []).reverse(),
  ];
  const keys = new Set<string>();
  for (const id of ids) {
    const key = messageKey(id);
    if (key) keys.add(key);
    if (keys.size >= REFERENCES_MAX) break;
  }
  return [...keys];
}

/** The address in a From line, "Sam <sam@example.com>" or bare, lower case; null if none. */
export function senderAddress(from: string): string | null {
  const angled = /<([^<>\s]+@[^<>\s]+)>/.exec(from);
  const address = (angled ? angled[1]! : from).trim().toLowerCase();
  return /^[^\s@<>"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,63}$/.test(address) ? address : null;
}

/** Senders that are a mail system, not a person: bounces come from these. */
const SYSTEM_SENDERS = /^(?:mailer-daemon|postmaster|mail-daemon)(?:[+.-].*)?$/i;

/**
 * Whether a mail is a machine's: an auto-reply or a bounce. The Worker
 * passes the Auto-Submitted header (RFC 3834; anything but "no" is a
 * machine's) and marks other auto-reply headers the same way; a bounce
 * comes from the mailer daemon or the postmaster.
 */
export function isAutomatedMail(mail: { from: string; autoSubmitted?: string | null }): boolean {
  const flag = mail.autoSubmitted?.trim().toLowerCase();
  if (flag && flag !== 'no') return true;
  const sender = senderAddress(mail.from);
  if (!sender) return true;
  return SYSTEM_SENDERS.test(sender.split('@')[0]!);
}

/**
 * Whether a mail is one to file: who sent it and the key it is known by,
 * or why it is left out (no sender, no Message-ID, or a machine's).
 */
export function screenMail(mail: {
  from: string;
  messageId: string;
  autoSubmitted?: string | null;
}): { sender: string; key: string } | { dropped: 'no_sender' | 'no_message_id' | 'automated' } {
  const sender = senderAddress(mail.from);
  if (!sender) return { dropped: 'no_sender' };
  const key = messageKey(mail.messageId);
  if (!key) return { dropped: 'no_message_id' };
  if (isAutomatedMail(mail)) return { dropped: 'automated' };
  return { sender, key };
}
