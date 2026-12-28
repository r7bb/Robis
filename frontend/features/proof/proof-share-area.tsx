import { en } from '../../lib/i18n/messages/en.ts';
import type { PublicProof } from '../../lib/server-api.ts';
import { CopyText, type CopyWords } from './copy-text.tsx';
import { badgeMarkdown, linkedInAddUrl, proofPageUrl } from './proof-share.ts';

/**
 * The page's Share section: copy its link, add it to LinkedIn, or copy a
 * README badge that links to it. Shown only for a live page: a page taken
 * down has no LinkedIn address, and so no section.
 */

const COPY_LINK: CopyWords = {
  copy: en['proofShare.copyLink'],
  copied: en['proofShare.copied'],
  failed: en['proofShare.failed'],
};

const COPY_MARKDOWN: CopyWords = { ...COPY_LINK, copy: en['proofShare.copyMarkdown'] };

const LINK_BUTTON =
  'inline-flex min-h-8 items-center rounded-md border border-line bg-raised px-2.5 text-xs font-medium text-content shadow-card transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

export function ProofShareArea({ proof, origin }: { proof: PublicProof; origin: URL }) {
  const linkedIn = linkedInAddUrl(proof, origin);
  if (!linkedIn) return null;
  const { slug } = proof.summary;
  const markdown = badgeMarkdown(origin, slug);
  return (
    <section aria-labelledby="share-it" className="mt-10 space-y-3">
      <h2 id="share-it" className="text-sm font-semibold text-content">
        {en['proofShare.heading']}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <CopyText text={proofPageUrl(origin, slug)} words={COPY_LINK} />
        <a href={linkedIn} target="_blank" rel="noopener noreferrer" className={LINK_BUTTON}>
          {en['proofShare.linkedIn']}
          <span className="sr-only"> {en['proofShare.newTab']}</span>
        </a>
      </div>
      <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {en['proofShare.linkedInNote']}
      </p>
      <h3 className="pt-3 text-sm font-medium text-content">{en['proofShare.badge']}</h3>
      <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {en['proofShare.badgeNote']}
      </p>
      <pre className="max-w-[65ch] overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-line/70 bg-raised px-3 py-2 font-mono text-xs leading-relaxed text-muted">
        {markdown}
      </pre>
      <CopyText text={markdown} words={COPY_MARKDOWN} />
    </section>
  );
}
