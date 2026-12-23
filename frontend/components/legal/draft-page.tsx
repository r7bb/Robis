import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { type LegalSection, sectionIds } from './legal-contents.ts';
import './legal.css';

type Heading = ReactElement<{ id?: string; children?: ReactNode }>;

/** A top-level `<h2>` whose words are plain text: the headings the contents list is made of. */
function plainHeading(child: ReactNode): child is Heading {
  if (!isValidElement(child) || child.type !== 'h2') return false;
  const words = Children.toArray((child as Heading).props.children);
  return words.length > 0 && words.every((word) => typeof word === 'string');
}

/** The page's children with each plain heading given its anchor, and the list of those anchors. */
function withAnchors(children: ReactNode): { body: ReactNode[]; sections: LegalSection[] } {
  const parts = Children.toArray(children);
  const headings = parts.filter(plainHeading);
  const sections = sectionIds(
    headings.map((heading) => ({
      title: Children.toArray(heading.props.children).join(''),
      id: heading.props.id,
    })),
  );
  const body = parts.map((part) =>
    plainHeading(part) ? cloneElement(part, { id: sections[headings.indexOf(part)]?.id }) : part,
  );
  return { body, sections };
}

/**
 * Shared frame for the legal pages.
 *
 * Both are placeholders written for a portfolio project, not legal advice,
 * and say so at the top in words nobody can miss. They describe what the
 * code stores and does, and claim nothing about compliance with anything.
 *
 * Set as a quiet document: a sheet on the paper under a ruled masthead,
 * the text at a size and measure meant for reading every word, and a
 * contents list taken from the page's own headings, which stays beside it
 * on a wide screen. Only the setting is shared; the words are each page's.
 */
export function DraftLegalPage({ title, children }: { title: string; children: ReactNode }) {
  const { body, sections } = withAnchors(children);

  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader />
      <main className="mx-auto w-full max-w-[1100px] px-[clamp(1rem,3vw,2.5rem)] pb-24 pt-[clamp(2.5rem,7vh,5rem)]">
        <nav aria-label="Breadcrumb" className="text-sm text-faint">
          <Link
            href="/"
            className="rounded hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Robis
          </Link>
          <span aria-hidden="true" className="mx-2">
            /
          </span>
          <span className="text-muted">{title}</span>
        </nav>

        <header data-legal-masthead="" className="mt-6 pb-8">
          <h1 className="text-[clamp(2.25rem,4.5vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-content">
            {title}
          </h1>
          <p
            role="note"
            className="mt-6 max-w-[66ch] rounded-xl border border-tint-amber-name/40 bg-tint-amber/30 px-4 py-3 text-sm leading-relaxed text-content"
          >
            Draft for legal review. This is a placeholder for a portfolio project and has not been
            reviewed by a lawyer. Do not rely on it.
          </p>
        </header>

        <div className="mt-10 grid gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
          {sections.length > 1 ? (
            <nav aria-label="Contents" className="lg:sticky lg:top-28 lg:self-start">
              <ol className="space-y-1 border-l border-line text-sm">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="-ml-px block border-l-2 border-transparent py-1.5 pl-4 text-muted transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : (
            <div aria-hidden="true" className="hidden lg:block" />
          )}

          <article
            data-legal-sheet=""
            className="max-w-[68ch] rounded-[1.5rem] bg-raised px-[clamp(1.25rem,4vw,3.5rem)] py-[clamp(1.75rem,4vw,3rem)] text-[1.0625rem] leading-[1.75] text-muted ring-1 ring-line [&_h2:first-child]:mt-0 [&_h2]:mt-12 [&_h2]:scroll-mt-28 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_h2]:text-content [&_h2+p]:mt-3 [&_p+p]:mt-5 [&_p:first-child]:text-lg [&_p:first-child]:text-content"
          >
            {body}
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
