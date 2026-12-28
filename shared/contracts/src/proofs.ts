import {
  CONTRIBUTION_CATEGORIES,
  CONTRIBUTION_FROM_TRAIL,
  type ContributionCategory,
  canonicalJson,
} from './contribution.ts';

/**
 * Proof of work pages: a person publishes a signed summary of their own
 * contribution record for one workspace, as a page anyone with its link
 * can read and a file anyone can check without asking Robis.
 *
 * What is signed is the summary's canonical JSON (see `canonicalJson`):
 * every object's keys in UTF-16 code unit order, no whitespace, strings and
 * whole numbers written as `JSON.stringify` writes them. For the values a
 * summary holds (strings, whole numbers, null, arrays and objects) that is
 * the same text RFC 8785 gives, so any JCS library makes the same bytes.
 *
 * Counts and kinds only: no issue titles, document names, decision titles
 * or teammates' names, since those can be the team's or a client's.
 */

/** What a summary's `format` says, and the file's. */
export const PROOF_FORMAT = 'robis-proof' as const;
export const PROOF_FILE_FORMAT = 'robis-proof-file' as const;
export const PROOF_VERSION = 1 as const;
/** The one signature scheme a proof uses. */
export const PROOF_ALGORITHM = 'Ed25519' as const;

/** Where the keys that check a proof are listed, on the site's own address. */
export const PROOF_KEYS_PATH = '/.well-known/robis-proof-keys.json';
/** Where anyone may check a downloaded file. */
export const PROOF_CHECK_PATH = '/proof/verify';

/** A page's address: 128 random bits as base64url, never the person's id. */
export const PROOF_SLUG = /^[A-Za-z0-9_-]{22}$/;
/** A key's id: the first 16 hex digits of SHA-256 over its 32 raw bytes. */
export const PROOF_KEY_ID = /^[0-9a-f]{16}$/;

/** The page's path for a slug. */
export const proofPathOf = (slug: string) => `/proof/${slug}`;

/**
 * Where a category's events come from: the audit trail, which no member
 * can edit, or tables members can edit after the fact.
 */
export type ProofSource = 'audit_trail' | 'editable';

export type ProofCategory = {
  category: ContributionCategory;
  /** Every event in the period, however few. */
  count: number;
  /** Time logged: the minutes over every entry. Null for every other category. */
  minutes: number | null;
  source: ProofSource;
};

/** The summary that is signed, as the page shows it. */
export type ProofSummary = {
  format: typeof PROOF_FORMAT;
  version: typeof PROOF_VERSION;
  /** The site that issued it, whose key list checks it. */
  issuer: string;
  slug: string;
  person: { name: string; username: string | null };
  /** Its name, and how many people (not guests, not agents) were in it when published. */
  workspace: { name: string; members: number };
  period: { from: string; to: string; timeZone: string };
  categories: ProofCategory[];
  /** When it was signed, as an ISO 8601 instant. */
  publishedAt: string;
};

/** The downloadable file: the exact signed text, its signature and where the keys are. */
export type ProofFile = {
  format: typeof PROOF_FILE_FORMAT;
  version: typeof PROOF_VERSION;
  /** The summary's canonical JSON: the very bytes that were signed. */
  summary: string;
  signature: { algorithm: typeof PROOF_ALGORITHM; keyId: string; value: string };
  /** The key list's full address. */
  keys: string;
};

/** A category of the contribution record, as far as a summary needs it. */
type RecordCategory = {
  category: ContributionCategory;
  count: number | null;
  items: readonly { minutes: number | null }[];
  total: { minutes: number } | null;
};

/**
 * Where a category comes from, for its badge: Verifiable from the trail,
 * Editable from tables.
 */
export function proofSourceOf(category: ContributionCategory): ProofSource {
  return CONTRIBUTION_FROM_TRAIL.includes(category) ? 'audit_trail' : 'editable';
}

/**
 * Every category of a record as counts alone, in the record's order. Below
 * the ten rule the record lists every event and gives no figure, so the
 * count is the list's length; from it the figure counts them all.
 */
export function proofCategoriesOf(categories: readonly RecordCategory[]): ProofCategory[] {
  return CONTRIBUTION_CATEGORIES.flatMap((name) => {
    const entry = categories.find((found) => found.category === name);
    if (!entry) return [];
    const count = entry.count ?? entry.items.length;
    const minutes =
      name === 'time'
        ? (entry.total?.minutes ?? entry.items.reduce((sum, item) => sum + (item.minutes ?? 0), 0))
        : null;
    return [{ category: name, count, minutes, source: proofSourceOf(name) }];
  });
}

/**
 * Characters that change the direction text is shown in (U+202A to U+202E,
 * U+2066 to U+2069, U+200E and U+200F): taken out of names before signing,
 * so a name cannot make the page read differently from what was signed.
 */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g;

export function withoutBidi(text: string): string {
  return text.replace(BIDI_CONTROLS, '');
}

/** The exact text a summary is signed as. */
export function proofSignedText(summary: ProofSummary): string {
  return canonicalJson(summary);
}

/** Whether a text is already in canonical form: what a well-made file's summary is. */
export function isCanonicalJson(text: string): boolean {
  try {
    return canonicalJson(JSON.parse(text)) === text;
  } catch {
    return false;
  }
}

/** A file's name: the person and the period, in plain letters. */
export function proofFileName(name: string, from: string, to: string): string {
  const plain = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `robis-proof-${plain || 'person'}-${from}-to-${to}.json`;
}
