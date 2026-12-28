'use client';

import {
  contracts,
  isNudgeKind,
  NUDGE_GUIDES,
  SAMPLE_DOCUMENT_BODY,
  SAMPLE_DOCUMENT_TITLE,
} from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ErrorState } from '../../../components/ui/primitives.tsx';
import { stepParts } from '../../../features/guide/step-parts.ts';
import '../../../features/guide/guide.css';
import { call } from '../../../lib/api.ts';
import { usePageTitle } from '../../../lib/page-title.ts';
import { lastTheme, useApplyTheme } from '../../../lib/theme.ts';

/**
 * A short how-to, opened from a nudge.
 *
 * A prompt that only says "you should try documents" puts the work back on the
 * reader. This explains the thing in four lines and ends in a button that
 * actually does it, so the nudge is a shortcut rather than a chore.
 */
function Guide() {
  const { topic } = useParams<{ topic: string }>();
  const params = useSearchParams();
  const router = useRouter();

  const workspaceId = params.get('w');

  // Guides are rendered outside any workspace, so there is no theme to load;
  // reuse whichever one the reader last saw.
  useApplyTheme(lastTheme());
  usePageTitle(isNudgeKind(topic) ? NUDGE_GUIDES[topic].title : null);

  const createSample = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error('No workspace to create a document in');

      const { document } = await call(contracts['documents.create'], {
        params: { workspaceId },
        body: { title: SAMPLE_DOCUMENT_TITLE },
      });

      return document;
    },
    onSuccess: (document) => {
      // The starter text is typed into the CRDT by the editor once it connects;
      // seeding it server-side would mean the API writing Yjs updates, which is
      // the gateway's job.
      router.push(
        `/workspaces/${workspaceId}/documents/${document.id}?seed=${encodeURIComponent(
          SAMPLE_DOCUMENT_BODY,
        )}`,
      );
    },
  });

  if (!isNudgeKind(topic)) {
    return <ErrorState message="That guide does not exist." />;
  }

  const guide = NUDGE_GUIDES[topic];

  return (
    <main className={`overflow-hidden ${GeistSans.className}`}>
      <div className="relative isolate mx-auto max-w-2xl px-6 pb-20 pt-16 sm:pl-16">
        <div aria-hidden="true" data-guide-ruling="" />
        <nav className="text-sm text-faint">
          <Link href="/workspaces" className="hover:text-content">
            Workspaces
          </Link>
          <span className="mx-2">/</span>
          <span className="text-muted">Tips</span>
        </nav>

        <h1 className="mt-8 text-balance text-[clamp(2rem,5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.035em] text-content">
          {guide.title}
        </h1>
        <p className="mt-4 text-pretty text-lg leading-relaxed text-muted">{guide.summary}</p>

        <ol className="mt-10 space-y-5">
          {guide.steps.map((step, index) => (
            <li key={step} className="flex gap-4">
              <span
                aria-hidden
                data-guide-step-key=""
                className="shrink-0 font-mono text-sm font-semibold"
              >
                {index + 1}
              </span>
              <span className="pt-1.5 text-base leading-relaxed text-muted">
                <StepWords step={step} />
              </span>
            </li>
          ))}
        </ol>

        {guide.note && (
          <p className="mt-10 border-l-2 border-tint-lime-name/60 py-1 pl-4 text-sm leading-relaxed text-muted">
            {guide.note}
          </p>
        )}

        <div className="mt-12 flex items-center gap-3">
          <GuideAction
            guide={guide}
            workspaceId={workspaceId}
            onSample={() => createSample.mutate()}
            pending={createSample.isPending}
          />

          <Link href="/workspaces" className="text-sm text-faint hover:text-content">
            Not now
          </Link>
        </div>

        {createSample.isError && (
          <p role="alert" className="mt-3 text-sm text-danger-soft">
            {(createSample.error as Error).message}
          </p>
        )}
      </div>
    </main>
  );
}

/** A step's words, with what to press set as a key and what to type in the mono face. */
function StepWords({ step }: { step: string }) {
  return (
    <>
      {stepParts(step).map((part, index) => {
        const key = `${index}-${part.text}`;
        if (part.kind === 'key') {
          return (
            <kbd key={key} data-guide-key="">
              {part.text}
            </kbd>
          );
        }
        if (part.kind === 'typed') {
          return (
            <code
              key={key}
              className="rounded bg-content/[0.06] px-1 font-mono text-[0.9em] text-content"
            >
              {part.text}
            </code>
          );
        }
        return <span key={key}>{part.text}</span>;
      })}
    </>
  );
}

function GuideAction({
  guide,
  workspaceId,
  onSample,
  pending,
}: {
  guide: (typeof NUDGE_GUIDES)[keyof typeof NUDGE_GUIDES];
  workspaceId: string | null;
  onSample: () => void;
  pending: boolean;
}) {
  const className =
    'rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50';

  if (guide.action.kind === 'sample-document') {
    // Falls back to a plain link when we do not know which workspace to put
    // the document in -- better than a button that cannot work.
    if (!workspaceId) {
      return (
        <Link href="/workspaces" className={className}>
          Go to workspaces
        </Link>
      );
    }

    return (
      <button type="button" onClick={onSample} disabled={pending} className={className}>
        {pending ? 'Creating…' : guide.action.label}
      </button>
    );
  }

  const href =
    guide.action.kind === 'workspace' && workspaceId ? `/workspaces/${workspaceId}` : '/workspaces';

  return (
    <Link href={href} className={className}>
      {guide.action.label}
    </Link>
  );
}

/**
 * `useSearchParams` opts a route into client-side rendering, and Next requires
 * a boundary so the rest of the page can still be prerendered.
 */
export default function GuidePage() {
  return (
    <Suspense
      fallback={<main className="mx-auto max-w-2xl px-6 py-16 text-sm text-faint">Loading…</main>}
    >
      <Guide />
    </Suspense>
  );
}
