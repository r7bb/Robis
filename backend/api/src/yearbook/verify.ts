/**
 * Checking a yearbook (X4): whether a folder of files is the yearbook it
 * says it is. verify.html carries these functions as they are, written
 * into its one script, so the page and the tests run the same code. Each
 * one therefore stands alone: no imports, no constants from this module,
 * and nothing that names another function but those listed in
 * `YEARBOOK_CHECK_FUNCTIONS`.
 *
 * What is checked: the manifest lists every file with its SHA-256; each
 * file's bytes still have that hash; no file is missing and none was
 * added; and, where the browser can check Ed25519, the signature over the
 * manifest's exact bytes holds for the public key the yearbook names,
 * whose key id is worked out again from the key itself.
 */

export type YearbookFile = { path: string; bytes: Uint8Array };

/** The parts of WebCrypto the check uses: `crypto.subtle`, in a browser or in Bun. */
export type YearbookCrypto = {
  digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer>;
  importKey(
    format: 'raw',
    keyData: Uint8Array,
    algorithm: { name: 'Ed25519' },
    extractable: false,
    usages: ['verify'],
  ): Promise<unknown>;
  verify(
    algorithm: { name: 'Ed25519' },
    key: never,
    signature: Uint8Array,
    data: Uint8Array,
  ): Promise<boolean>;
};

/**
 * What became of the signature: it holds; it does not; this browser cannot
 * check Ed25519; the yearbook was made with no signing key; or there is no
 * signature file that can be read.
 */
export type YearbookSignature = 'valid' | 'invalid' | 'unsupported' | 'unsigned' | 'unreadable';

export type YearbookReport = {
  /**
   * `passed`: every file matches and the signature holds. `files-only`:
   * every file matches, but the signature could not be checked here or
   * there is none. `failed`: anything else.
   */
  outcome: 'passed' | 'files-only' | 'failed';
  signature: YearbookSignature;
  keyId: string | null;
  /** Files the manifest lists whose bytes still match. */
  matched: number;
  changed: string[];
  missing: string[];
  /** Files in the folder that the manifest does not list. */
  extra: string[];
  /** Why nothing could be checked, when that is so. */
  problem: 'no-manifest' | 'bad-manifest' | null;
};

/** Bytes as lower case hex. */
export function yearbookHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Standard base64 as bytes, or null when it is not base64. */
export function yearbookBase64(text: unknown): Uint8Array | null {
  if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * The files by their path inside the yearbook, whatever folder it was
 * opened from: the folder that holds the shallowest manifest.json is the
 * yearbook's. Files a computer adds by itself (names starting with a dot,
 * such as .DS_Store, and __MACOSX folders) are passed over. Null when no
 * manifest.json is among them.
 */
export function yearbookFilesByPath(
  files: readonly YearbookFile[],
): Map<string, Uint8Array> | null {
  const paths = files.map((file) => file.path.replace(/\\/g, '/'));
  const manifests = paths
    .filter((path) => path === 'manifest.json' || path.endsWith('/manifest.json'))
    .sort((a, b) => a.length - b.length);
  const first = manifests[0];
  if (first === undefined) return null;
  const root = first.slice(0, first.length - 'manifest.json'.length);
  const byPath = new Map<string, Uint8Array>();
  files.forEach((file, index) => {
    const path = paths[index] ?? '';
    if (!path.startsWith(root)) return;
    const inner = path.slice(root.length);
    const ignored = inner.split('/').some((part) => part.startsWith('.') || part === '__MACOSX');
    if (!ignored) byPath.set(inner, file.bytes);
  });
  return byPath;
}

/** The files a manifest lists, with their hashes, or null when it is not a yearbook's. */
export function yearbookManifestEntries(
  bytes: Uint8Array,
): { path: string; sha256: string }[] | null {
  let manifest: { format?: unknown; files?: unknown };
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (manifest?.format !== 'robis-yearbook' || !Array.isArray(manifest.files)) {
    return null;
  }
  const entries: { path: string; sha256: string }[] = [];
  for (const entry of manifest.files as { path?: unknown; sha256?: unknown }[]) {
    if (typeof entry?.path !== 'string' || typeof entry.sha256 !== 'string') return null;
    if (!/^[0-9a-f]{64}$/.test(entry.sha256)) return null;
    entries.push({ path: entry.path, sha256: entry.sha256 });
  }
  return entries;
}

/**
 * Whether signature.json's signature holds over the manifest's exact
 * bytes. The key id is worked out again from the public key (the first 16
 * hex digits of its SHA-256), so a file naming one key and carrying
 * another fails.
 */
export async function yearbookSignatureCheck(
  signatureFile: Uint8Array | undefined,
  manifest: Uint8Array,
  subtle: YearbookCrypto,
): Promise<{ signature: YearbookSignature; keyId: string | null }> {
  let parsed: { format?: unknown; keyId?: unknown; publicKey?: unknown; signature?: unknown };
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(signatureFile));
  } catch {
    return { signature: 'unreadable', keyId: null };
  }
  if (parsed?.format !== 'robis-yearbook-signature') {
    return { signature: 'unreadable', keyId: null };
  }
  if (parsed.signature === null) return { signature: 'unsigned', keyId: null };
  const named = typeof parsed.keyId === 'string' ? parsed.keyId : null;
  const publicKey = yearbookBase64(parsed.publicKey);
  const signature = yearbookBase64(parsed.signature);
  if (publicKey?.length !== 32 || signature?.length !== 64) {
    return { signature: 'invalid', keyId: named };
  }
  const keyId = yearbookHex(await subtle.digest('SHA-256', publicKey)).slice(0, 16);
  if (named !== keyId) return { signature: 'invalid', keyId: named };
  let key: unknown;
  try {
    key = await subtle.importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']);
  } catch {
    return { signature: 'unsupported', keyId };
  }
  try {
    const holds = await subtle.verify({ name: 'Ed25519' }, key as never, signature, manifest);
    return { signature: holds ? 'valid' : 'invalid', keyId };
  } catch {
    return { signature: 'unsupported', keyId };
  }
}

/** Check a yearbook's files: what the page shows, and what the tests assert. */
export async function verifyYearbook(
  files: readonly YearbookFile[],
  subtle: YearbookCrypto,
): Promise<YearbookReport> {
  const failed = (problem: 'no-manifest' | 'bad-manifest'): YearbookReport => ({
    outcome: 'failed',
    signature: 'unreadable',
    keyId: null,
    matched: 0,
    changed: [],
    missing: [],
    extra: [],
    problem,
  });
  const byPath = yearbookFilesByPath(files);
  const manifest = byPath?.get('manifest.json');
  if (!byPath || !manifest) return failed('no-manifest');
  const listed = yearbookManifestEntries(manifest);
  if (!listed) return failed('bad-manifest');
  const { signature, keyId } = await yearbookSignatureCheck(
    byPath.get('signature.json'),
    manifest,
    subtle,
  );
  const changed: string[] = [];
  const missing: string[] = [];
  let matched = 0;
  for (const entry of listed) {
    const bytes = byPath.get(entry.path);
    if (!bytes) missing.push(entry.path);
    else if (yearbookHex(await subtle.digest('SHA-256', bytes)) === entry.sha256) matched += 1;
    else changed.push(entry.path);
  }
  const known = new Set(['manifest.json', 'signature.json', ...listed.map((entry) => entry.path)]);
  const extra = [...byPath.keys()].filter((path) => !known.has(path)).sort();
  const filesMatch = changed.length === 0 && missing.length === 0 && extra.length === 0;
  const signatureFails = signature === 'invalid' || signature === 'unreadable';
  let outcome: YearbookReport['outcome'] = 'files-only';
  if (!filesMatch || signatureFails) outcome = 'failed';
  else if (signature === 'valid') outcome = 'passed';
  return { outcome, signature, keyId, matched, changed, missing, extra, problem: null };
}

/** Every function verify.html carries, in the order it writes them. */
export const YEARBOOK_CHECK_FUNCTIONS = [
  yearbookHex,
  yearbookBase64,
  yearbookFilesByPath,
  yearbookManifestEntries,
  yearbookSignatureCheck,
  verifyYearbook,
] as const;
