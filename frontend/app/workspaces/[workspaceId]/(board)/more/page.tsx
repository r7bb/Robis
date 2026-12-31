'use client';

import {
  BookmarkSimpleIcon,
  BroadcastIcon,
  CalendarCheckIcon,
  ChartBarHorizontalIcon,
  ChartLineUpIcon,
  ClipboardTextIcon,
  FlagBannerIcon,
  GaugeIcon,
  HandshakeIcon,
  type Icon,
  IdentificationBadgeIcon,
  ListChecksIcon,
  RocketLaunchIcon,
  ScalesIcon,
  ShieldWarningIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useSidebarAllowed } from '../../../../../features/workspace/use-sidebar-allowed.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { MORE_SECTIONS, type MoreLink, moreLinksFor } from '../../../../../lib/sidebar-nav.ts';

/** Each page's mark, by its path. Decorative: the name beside it says it. */
const MARKS: Readonly<Record<string, Icon>> = {
  initiatives: FlagBannerIcon,
  releases: RocketLaunchIcon,
  customers: HandshakeIcon,
  decisions: ScalesIcon,
  risks: ShieldWarningIcon,
  surveys: ChartBarHorizontalIcon,
  seats: IdentificationBadgeIcon,
  signals: BroadcastIcon,
  plan: CalendarCheckIcon,
  insights: ChartLineUpIcon,
  saved: BookmarkSimpleIcon,
  dashboards: GaugeIcon,
  contribution: ListChecksIcon,
  checkins: ClipboardTextIcon,
};

const CARD =
  'group flex h-full items-start gap-3 rounded-xl border border-line/70 bg-raised px-4 py-3.5 shadow-card transition-[border-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:border-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.995]';

function MoreCard({ workspaceId, link }: { workspaceId: string; link: MoreLink }) {
  const { t } = useT();
  const Mark = MARKS[link.path] ?? SquaresFourIcon;
  return (
    <li>
      <Link href={`/workspaces/${workspaceId}/${link.path}`} className={CARD}>
        <Mark
          size={20}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-muted transition-colors group-hover:text-content"
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-content group-hover:underline">
            {t(link.label)}
          </span>
          <span className="mt-0.5 block text-pretty text-sm leading-relaxed text-muted">
            {t(link.about)}
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * More, from the rail's last row: every page that is not a main page,
 * under Plan and Know, each a card with what it is for. Pages kept to some
 * people (Contribution, Check ins, the observer view) show only to them,
 * as they did in the rail.
 */
export default function MorePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const allowed = useSidebarAllowed(workspaceId, role);
  const { t } = useT();
  return (
    <PageFrame title={t('nav.more')} lead={t('more.lead')}>
      <div className="space-y-8">
        {MORE_SECTIONS.map((section) => (
          <section key={section.id} aria-labelledby={`more-${section.id}`}>
            <h2 id={`more-${section.id}`} className="text-sm font-semibold text-content">
              {t(section.name)}
            </h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {moreLinksFor(section.id, allowed).map((link) => (
                <MoreCard key={link.path} workspaceId={workspaceId} link={link} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
