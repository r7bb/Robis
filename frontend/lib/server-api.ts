import { contracts, isDocumentLinkToken, PROOF_SLUG, PUBLIC_PAGE_TOKEN } from '@robis/shared';

/**
 * The API as the web app's own server reaches it, for the few pages rendered
 * there from public data (a published release's notes). Inside the stack
 * that is the API's container, `API_INTERNAL_URL`; in development, the API
 * the dev server already proxies. Unset in production, nothing is fetched
 * and the page says it cannot be read, rather than guessing an address.
 */
function apiBase(): string | null {
  const configured = process.env.API_INTERNAL_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') return null;
  return process.env.DEV_API_ORIGIN ?? 'http://localhost:4000';
}

/** How long a page waits for the API before saying not found. */
const FETCH_TIMEOUT_MS = 5000;
/** The shape of a page's token: anything else is not found without asking. */
const TOKEN_SHAPE = PUBLIC_PAGE_TOKEN;

const schema = contracts['releaseNotes.public'].response;
export type PublicReleaseNotes = ReturnType<typeof schema.parse>;

/**
 * A published release's notes, or null for an address that is not a live page.
 * Only the API's own not found is null: anything else (busy, down, slow, a
 * shape it should never send) is thrown, so the page shows an error rather
 * than telling a reader a live page does not exist, and the reason is logged.
 */
export async function publicReleaseNotes(token: string): Promise<PublicReleaseNotes | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('release notes: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Release notes are not set up on this server');
  }
  const response = await fetch(`${base}/public/release-notes/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    console.warn(`release notes: the API answered ${response.status}`);
    throw new Error('Release notes could not be read just now');
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('release notes: the API answered in an unexpected shape');
    throw new Error('Release notes could not be read just now');
  }
  return parsed.data;
}

const changelogSchema = contracts['releaseNotes.changelog'].response;
export type PublicChangelog = ReturnType<typeof changelogSchema.parse>;

/** A workspace's public changelog, or null for an address that is not a live one; see above. */
export async function publicChangelog(token: string): Promise<PublicChangelog | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('changelog: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Release notes are not set up on this server');
  }
  const response = await fetch(`${base}/public/changelog/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    console.warn(`changelog: the API answered ${response.status}`);
    throw new Error('The changelog could not be read just now');
  }
  const parsed = changelogSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('changelog: the API answered in an unexpected shape');
    throw new Error('The changelog could not be read just now');
  }
  return parsed.data;
}

const requestFormSchema = contracts['requestForms.public'].response;
export type PublicRequestForm = ReturnType<typeof requestFormSchema.parse>;

/** A project's request form, or null for an address that is not a form that is on; see above. */
export async function publicRequestForm(token: string): Promise<PublicRequestForm | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('request form: API_INTERNAL_URL is not set, so no form can be read');
    throw new Error('Request forms are not set up on this server');
  }
  const response = await fetch(`${base}/public/request-forms/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    console.warn(`request form: the API answered ${response.status}`);
    throw new Error('The form could not be read just now');
  }
  const parsed = requestFormSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('request form: the API answered in an unexpected shape');
    throw new Error('The form could not be read just now');
  }
  return parsed.data;
}

const documentSchema = contracts['publicDocuments.read'].response;
export type PublicDocument = ReturnType<typeof documentSchema.parse>;

/**
 * A document shared by link, or null for an address that is not a live
 * link; see above. The API counts reads per network, so the reader's
 * address is passed on as the edge proxy gave it (`X-Forwarded-For`,
 * unchanged): the API trusts this server as one hop, as it trusts the
 * proxy, and so reads the same address it would from the reader directly.
 */
export async function publicDocument(
  token: string,
  forwardedFor: string | null,
): Promise<PublicDocument | null> {
  if (!isDocumentLinkToken(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('shared document: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Shared documents are not set up on this server');
  }
  const response = await fetch(`${base}/public/documents/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
  });
  if (response.status === 404) return null;
  if (response.status === 429) throw new Error('Too many pages read from here just now');
  if (!response.ok) {
    console.warn(`shared document: the API answered ${response.status}`);
    throw new Error('The document could not be read just now');
  }
  const parsed = documentSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('shared document: the API answered in an unexpected shape');
    throw new Error('The document could not be read just now');
  }
  return parsed.data;
}

const ideasSchema = contracts['ideas.public'].response;
export type PublicIdeas = ReturnType<typeof ideasSchema.parse>;

/** The API's answer when one network or one page has read too much just now. */
export const IDEAS_BUSY = 'busy';

/**
 * A board's feedback page, or null for an address that is not a page that
 * is on, or IDEAS_BUSY when the API asks for patience (429), so the page
 * can say so calmly; anything else is thrown, as above. The reader's
 * address is passed on as the edge proxy gave it, as for a shared
 * document, so the API counts reads per network.
 */
export async function publicIdeas(
  token: string,
  forwardedFor: string | null,
): Promise<PublicIdeas | null | typeof IDEAS_BUSY> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('feedback page: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Feedback pages are not set up on this server');
  }
  const response = await fetch(`${base}/public/feedback/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
  });
  if (response.status === 404) return null;
  if (response.status === 429) return IDEAS_BUSY;
  if (!response.ok) {
    console.warn(`feedback page: the API answered ${response.status}`);
    throw new Error('The page could not be read just now');
  }
  const parsed = ideasSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('feedback page: the API answered in an unexpected shape');
    throw new Error('The page could not be read just now');
  }
  return parsed.data;
}

const statusSchema = contracts['status.get'].response;
export type PublicStatus = ReturnType<typeof statusSchema.parse>;

/**
 * The status page's figures, for its link picture. Null when they cannot be
 * read: the picture then says only what the page is, rather than guessing.
 */
export async function publicStatus(): Promise<PublicStatus | null> {
  const base = apiBase();
  if (!base) return null;
  try {
    const response = await fetch(`${base}/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return null;
    const parsed = statusSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const proofSchema = contracts['proofs.public'].response;
export type PublicProof = ReturnType<typeof proofSchema.parse>;

/**
 * A published proof of work page, `gone` for one its owner took down, or
 * null for an address that never was a page; anything else is thrown, as
 * above. Read fresh every time, so a page taken down ends at once.
 */
export async function publicProof(
  slug: string,
  forwardedFor: string | null,
): Promise<PublicProof | 'gone' | null> {
  if (!PROOF_SLUG.test(slug)) return null;
  const base = apiBase();
  if (!base) {
    console.error('proof page: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Proof of work pages are not set up on this server');
  }
  const response = await fetch(`${base}/public/proofs/${slug}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
  });
  if (response.status === 404) return null;
  if (response.status === 410) return 'gone';
  if (response.status === 429) throw new Error('Too many pages read from here just now');
  if (!response.ok) {
    console.warn(`proof page: the API answered ${response.status}`);
    throw new Error('The page could not be read just now');
  }
  const parsed = proofSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('proof page: the API answered in an unexpected shape');
    throw new Error('The page could not be read just now');
  }
  return parsed.data;
}

const proofKeysSchema = contracts['proofs.keys'].response;

/** The keys that check proof of work files, as the API lists them. */
export async function proofKeys(
  forwardedFor: string | null,
): Promise<ReturnType<typeof proofKeysSchema.parse>> {
  const base = apiBase();
  if (!base) throw new Error('Proof of work keys are not set up on this server');
  const response = await fetch(`${base}/public/proof-keys`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
  });
  if (!response.ok) throw new Error(`The key list could not be read: ${response.status}`);
  return proofKeysSchema.parse(await response.json());
}

const publicRecordSchema = contracts['publicRecord.public'].response;
export type PublicRecord = ReturnType<typeof publicRecordSchema.parse>;

/**
 * An organization's public record (O6), or null for an address that is not
 * a live one; see above. The reader's network is passed on, so the API
 * limits each reader, not this server.
 */
export async function publicRecord(
  token: string,
  forwardedFor: string | null,
): Promise<PublicRecord | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const base = apiBase();
  if (!base) {
    console.error('public record: API_INTERNAL_URL is not set, so no page can be read');
    throw new Error('Public records are not set up on this server');
  }
  const response = await fetch(`${base}/public/record/${token}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
  });
  if (response.status === 404) return null;
  if (response.status === 429) throw new Error('Too many pages read from here just now');
  if (!response.ok) {
    console.warn(`public record: the API answered ${response.status}`);
    throw new Error('The record could not be read just now');
  }
  const parsed = publicRecordSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error('public record: the API answered in an unexpected shape');
    throw new Error('The record could not be read just now');
  }
  return parsed.data;
}
