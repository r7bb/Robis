import {
  PROOF_CHECK_PATH,
  PROOF_KEYS_PATH,
  type ProofCategory,
  proofFileName,
} from '@robis/shared';
import type { PublicProof } from '../../lib/server-api.ts';
import { DownloadProof } from './download-proof.tsx';
import { ProofShareArea } from './proof-share-area.tsx';
import {
  categoryName,
  NAMES_NOTE,
  proofDay,
  proofFigure,
  proofTitle,
  sourceWords,
  workspaceSize,
} from './proof-words.ts';

/**
 * A published proof of work page, as anyone with the link sees it: whose,
 * where, the period and each category's count with where it comes from.
 * No titles and no teammates. It says what the signature shows and no
 * more: that Robis issued this summary, unchanged, on that date. `origin`
 * is the site's public address, for the links it shares.
 */
export function PublicProofPage({ proof, origin }: { proof: PublicProof; origin: URL }) {
  const { summary, file } = proof;
  const publishedOn = summary.publishedAt.slice(0, 10);
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <p className="text-xs font-medium text-faint">Proof of work</p>
      <h1 className="mt-3 text-balance text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        {proofTitle(summary)}
      </h1>
      <p className="mt-3 text-sm text-muted">
        {summary.person.username ? <>@{summary.person.username} · </> : null}
        <time dateTime={summary.period.from}>{proofDay(summary.period.from)}</time> to{' '}
        <time dateTime={summary.period.to}>{proofDay(summary.period.to)}</time> · in{' '}
        {workspaceSize(summary.workspace.members)}
      </p>
      <p className="mt-2 text-xs text-faint">{NAMES_NOTE}</p>

      <ul className="mt-10 divide-y divide-line/60 rounded-xl border border-line/70 bg-raised px-4 shadow-card">
        {summary.categories.map((entry) => (
          <CountLine key={entry.category} entry={entry} />
        ))}
      </ul>

      <p className="mt-4 text-xs text-muted">
        Published on <time dateTime={summary.publishedAt}>{proofDay(publishedOn)}</time>. Days
        counted in {summary.period.timeZone}.
      </p>

      <section aria-labelledby="what-it-shows" className="mt-12 space-y-3">
        <h2 id="what-it-shows" className="text-sm font-semibold text-content">
          What this page shows
        </h2>
        <p className="max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
          The person published this summary themself. Robis signed it when it was published, so the
          signature shows that Robis issued these counts, unchanged, on that date. It does not show
          who the person is: the names are the ones they and their workspace chose. The workspace’s
          size is the number of members, guests aside, when it was published. Verifiable counts come
          from the workspace’s audit trail, which members cannot edit; Editable counts come from
          things members can edit, such as documents and time logged. The counts say how much of
          each kind of work there was, not how good it was.
        </p>
      </section>

      <section aria-labelledby="check-it" className="mt-10 space-y-3">
        <h2 id="check-it" className="text-sm font-semibold text-content">
          Check it yourself
        </h2>
        <p className="max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
          Download the signed file. It holds the summary as the exact text that was signed, an
          Ed25519 signature over it and the id of the key. Anyone can check it with the public key
          listed at{' '}
          <a className="text-content underline underline-offset-2" href={PROOF_KEYS_PATH}>
            {PROOF_KEYS_PATH}
          </a>
          , using{' '}
          <a className="text-content underline underline-offset-2" href={PROOF_CHECK_PATH}>
            the check on this site
          </a>
          , OpenSSL 3 or a few lines of Node, without asking Robis.
        </p>
        <DownloadProof file={file} name={summary.person.name} period={summary.period} />
        <details className="max-w-[65ch] rounded-lg border border-line/70 bg-raised px-4 py-3 text-sm">
          <summary className="cursor-pointer text-content">With OpenSSL 3</summary>
          <pre className="mt-3 overflow-x-auto whitespace-pre text-xs leading-relaxed text-muted">
            {opensslSteps(
              file.signature.keyId,
              file.keys,
              proofFileName(summary.person.name, summary.period.from, summary.period.to),
            )}
          </pre>
        </details>
      </section>

      <ProofShareArea proof={proof} origin={origin} />

      <p className="mt-16 border-t border-line pt-5 text-xs text-faint">
        Published with Robis by the person named above, who can take it down at any time.
      </p>
    </main>
  );
}

function CountLine({ entry }: { entry: ProofCategory }) {
  const source = sourceWords(entry);
  const verifiable = entry.source === 'audit_trail';
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 py-2">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm text-content">{categoryName(entry.category)}</span>
        <span
          title={source.means}
          className={`rounded-full border px-1.5 py-px text-[0.6875rem] font-medium leading-4 ${
            verifiable ? 'border-accent/40 text-accent-soft' : 'border-line text-muted'
          }`}
        >
          {source.badge}
        </span>
        <span className="sr-only">{source.means}</span>
      </span>
      <span className="shrink-0 text-base font-semibold tabular-nums text-content">
        {proofFigure(entry)}
      </span>
    </li>
  );
}

/** The commands, with this file's name, key list and key id in them. */
function opensslSteps(keyId: string, keysUrl: string, fileName: string): string {
  return [
    `jq -j .summary ${fileName} > summary.json`,
    `jq -r .signature.value ${fileName} | openssl base64 -d -A > summary.sig`,
    `curl -s ${keysUrl} | jq -r '.keys[] | select(.keyId=="${keyId}") | .publicKeyPem' > key.pem`,
    'openssl pkeyutl -verify -pubin -inkey key.pem -rawin -in summary.json -sigfile summary.sig',
  ].join('\n');
}
