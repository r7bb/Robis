import { PROOF_ALGORITHM, PROOF_KEYS_PATH } from '@robis/shared';
import type { Metadata } from 'next';
import { CheckProof } from '../../../features/proof/check-proof.tsx';

export const metadata: Metadata = {
  title: 'Check a proof of work file',
  description:
    'Check that a Robis proof of work file holds a summary Robis signed, unchanged, with a key it lists.',
};

/**
 * Anyone may check a downloaded proof of work file here, without an
 * account; or with nothing from Robis but its listed public keys.
 */
export default function CheckProofPage() {
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <p className="text-xs font-medium text-faint">Proof of work</p>
      <h1 className="mt-3 text-balance text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        Check a proof of work file
      </h1>
      <p className="mt-4 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
        A proof of work file holds a summary of someone’s counts in one workspace, as the exact text
        Robis signed, and an {PROOF_ALGORITHM} signature over it. A match shows that Robis issued
        that summary, unchanged, on the date it names. It shows nothing more than the summary says.
      </p>
      <div className="mt-8">
        <CheckProof />
      </div>
      <section aria-labelledby="without-robis" className="mt-12 space-y-3">
        <h2 id="without-robis" className="text-sm font-semibold text-content">
          Without this page
        </h2>
        <p className="max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
          The public keys are listed by key id at{' '}
          <a className="text-content underline underline-offset-2" href={PROOF_KEYS_PATH}>
            {PROOF_KEYS_PATH}
          </a>
          . Check the file’s <code>summary</code> text, as it is, against its{' '}
          <code>signature.value</code> (base64) with the key named by <code>signature.keyId</code>.
          In Node 18 or later:
        </p>
        <pre className="overflow-x-auto rounded-lg border border-line/70 bg-raised p-4 text-xs leading-relaxed text-muted">
          {NODE_CHECK}
        </pre>
      </section>
    </main>
  );
}

const NODE_CHECK = `// check.mjs: node check.mjs proof.json
import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
const file = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { keys } = await (await fetch(file.keys)).json();
const key = keys.find((k) => k.keyId === file.signature.keyId);
console.log(verify(null, Buffer.from(file.summary), createPublicKey(key.publicKeyPem),
  Buffer.from(file.signature.value, 'base64')) ? 'Signed by Robis' : 'No match');`;
