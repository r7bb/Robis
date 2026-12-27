import { redirect } from 'next/navigation';
import { movedPageHref } from '../../../../../lib/page-tabs.ts';

/**
 * Calendar is a view inside Meetings now. The old address still works: links and bookmarks
 * land on the new one, with whatever they asked for kept.
 */
export default async function Moved({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  redirect(movedPageHref(workspaceId, 'meetings/calendar', await searchParams));
}
