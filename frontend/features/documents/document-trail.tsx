'use client';

import { ancestorTrail } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Fragment } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { documentsQuery } from './documents-query.ts';

/** A step back in the trail above the title. */
const CRUMB =
  'rounded transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

function Slash() {
  return (
    <span aria-hidden="true" className="mx-2 text-line">
      /
    </span>
  );
}

/**
 * The pages a nested document sits inside, above its title, the outermost
 * first, each a link back. Nothing for a document at the top level: the
 * frame around the page already says which workspace this is.
 */
export function DocumentTrail({
  workspaceId,
  documentId,
}: {
  workspaceId: string;
  documentId: string;
}) {
  const { t } = useT();
  // The flat list the rail shows too: enough to say which pages this one sits in.
  const documents = useQuery(documentsQuery(workspaceId));
  const trail = ancestorTrail(documents.data?.documents ?? [], documentId);
  if (trail.length === 0) return null;

  return (
    <nav
      aria-label={t('doc.trail')}
      className="mb-2 flex min-w-0 flex-wrap items-center text-sm text-faint"
    >
      {trail.map((ancestor, index) => (
        <Fragment key={ancestor.id}>
          {index > 0 ? <Slash /> : null}
          <Link
            href={documentHref(workspaceId, ancestor.id)}
            // Cut short when long: the whole title shows on hover.
            title={ancestor.title}
            className={`${CRUMB} min-w-0 max-w-[12rem] truncate`}
          >
            {ancestor.title}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
