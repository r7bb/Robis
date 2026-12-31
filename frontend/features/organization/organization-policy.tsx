'use client';

import { ORGANIZATION_TEMPLATES, type OrganizationTemplate } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { NoticePolicy } from './notice-policy.tsx';
import { useSetOrganization, useSetProxies } from './use-organization.ts';

/** What the switch turns on, in the order a year meets them. */
const TURNS_ON: readonly MessageKey[] = [
  'organization.turnsOn.seats',
  'organization.turnsOn.handover',
  'organization.turnsOn.motions',
  'organization.turnsOn.minutes',
  'organization.turnsOn.calendar',
];

const TEMPLATE_WORDS: Record<OrganizationTemplate, { name: MessageKey; about: MessageKey }> = {
  club: { name: 'organization.template.club', about: 'organization.template.clubAbout' },
  student_government: {
    name: 'organization.template.government',
    about: 'organization.template.governmentAbout',
  },
};

/**
 * An admin's setting "This is a member organization" (O8): one switch that
 * turns on seats, handovers, motions, minutes and the organization calendar
 * together, saying first what each is. On, it offers the two templates to
 * start from.
 */
export function OrganizationPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const set = useSetOrganization(workspaceId);
  const loaded = workspace.data?.workspace;
  const on = loaded?.organizationMode === true;

  return (
    <section
      id="organization-policy"
      aria-labelledby="organization-policy-title"
      className="scroll-mt-24 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="organization-policy-title" className="text-sm font-medium text-content">
            {t('organization.title')}
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            {on ? t('organization.on') : t('organization.off')}
          </p>
        </div>
        <Switch
          checked={on}
          onChange={(next) => set.mutate({ on: next })}
          disabled={!loaded || set.isPending}
          labelledBy="organization-policy-title"
        />
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-xs font-medium text-content">{t('organization.turnsOnTitle')}</h3>
        <ul className="mt-2 max-w-[60ch] list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted">
          {TURNS_ON.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <p className="mt-3 max-w-[60ch] text-xs leading-relaxed text-faint">
          {t('organization.offNote')}
        </p>
      </div>
      {on ? <ProxiesPolicy workspaceId={workspaceId} /> : null}
      {on ? <NoticePolicy workspaceId={workspaceId} /> : null}
      {on ? <Templates workspaceId={workspaceId} /> : null}
      <div aria-live="polite">
        {set.error ? (
          <div className="mt-3">
            <InlineError>
              {set.error instanceof ApiError ? set.error.message : t('organization.notChanged')}
            </InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Allow proxies (organization mode): off until an owner or admin turns it
 * on. Says what it allows, that a seat voting by proxy never counts toward
 * quorum, and what turning it off does.
 */
function ProxiesPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const set = useSetProxies(workspaceId);
  const loaded = workspace.data?.workspace;
  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 id="organization-proxies-title" className="text-xs font-medium text-content">
            {t('organization.proxies.title')}
          </h3>
          <p className="mt-1 max-w-[60ch] text-xs leading-relaxed text-muted">
            {t('organization.proxies.about')}
          </p>
        </div>
        <Switch
          checked={loaded?.allowProxies === true}
          onChange={(next) => set.mutate(next)}
          disabled={!loaded || set.isPending}
          labelledBy="organization-proxies-title"
        />
      </div>
      <p className="mt-2 max-w-[60ch] text-xs leading-relaxed text-muted">
        {t('organization.proxies.quorum')}
      </p>
      <p className="mt-2 max-w-[60ch] text-xs leading-relaxed text-faint">
        {t('organization.proxies.offNote')}
      </p>
      <div aria-live="polite">
        {set.error ? (
          <div className="mt-3">
            <InlineError>
              {set.error instanceof ApiError
                ? set.error.message
                : t('organization.proxies.notChanged')}
            </InlineError>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The two templates, each with what it adds, and where the seats are. */
function Templates({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const apply = useSetOrganization(workspaceId);
  const added = apply.data?.applied ?? null;

  return (
    <div className="mt-4 border-t border-line pt-4">
      <h3 className="text-xs font-medium text-content">{t('organization.templatesTitle')}</h3>
      <p className="mt-1 max-w-[60ch] text-xs leading-relaxed text-muted">
        {t('organization.templatesLead')}
      </p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {ORGANIZATION_TEMPLATES.map((template) => {
          const words = TEMPLATE_WORDS[template];
          return (
            <li
              key={template}
              className="flex flex-col justify-between gap-3 rounded-lg border border-line p-3"
            >
              <div>
                <p className="text-sm font-medium text-content">{t(words.name)}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{t(words.about)}</p>
              </div>
              <Button
                size="sm"
                className="self-start"
                disabled={apply.isPending}
                onClick={() => apply.mutate({ on: true, template })}
              >
                {t('organization.templateUse', { name: t(words.name) })}
              </Button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite" className="mt-3 text-xs text-muted">
        {added ? (
          <p>
            {added.seatsAdded + added.datesAdded === 0 && !added.quorumSet
              ? t('organization.templateNothing')
              : t('organization.templateAdded', {
                  seats: plural('organization.seatCount', added.seatsAdded),
                  dates: plural('organization.dateCount', added.datesAdded),
                })}{' '}
            <Link
              href={`/workspaces/${workspaceId}/seats`}
              className="rounded font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('organization.openSeats')}
            </Link>
          </p>
        ) : null}
        {apply.error ? (
          <InlineError>
            {apply.error instanceof ApiError ? apply.error.message : t('organization.notChanged')}
          </InlineError>
        ) : null}
      </div>
    </div>
  );
}
