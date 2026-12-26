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
 * The trail above a document's title: the workspaces, this workspace, then
 * each page this one sits inside, the outermost first, every step a link.
 */
export function DocumentTrail({
  workspaceId,
  workspaceName,
  documentId,
  title,
}: {
  workspaceId: string;
  workspaceName: string | undefined;
  documentId: string;
  title: string | undefined;
}) {
  const { t } = useT();
  // The flat list the rail shows too: enough to say which pages this one sits in.
  const documents = useQuery(documentsQuery(workspaceId));
  const trail = ancestorTrail(documents.data?.documents ?? [], documentId);

  return (
    <nav className="flex min-w-0 flex-wrap items-center text-sm text-faint">
      <Link href="/workspaces" className={CRUMB}>
        {t('doc.workspaces')}
      </Link>
      <Slash />
      <Link href={`/workspaces/${workspaceId}`} className={CRUMB}>
        {workspaceName ?? '…'}
      </Link>
      <Slash />
      {trail.map((ancestor) => (
        <Fragment key={ancestor.id}>
          <Link
            href={documentHref(workspaceId, ancestor.id)}
            className={`${CRUMB} min-w-0 max-w-[12rem] truncate`}
          >
            {ancestor.title}
          </Link>
          <Slash />
        </Fragment>
      ))}
      <span className="text-muted">{title ?? t('doc.document')}</span>
    </nav>
  );
}
