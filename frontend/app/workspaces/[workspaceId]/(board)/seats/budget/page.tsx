'use client';

import { BudgetsView } from '../../../../../../features/budgets/budgets-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * Term budgets (organization mode), beside the dues record: the owners
 * and admins plan a term's spending and income line by line, and every
 * member reads what is committed, paid and left against the plan.
 */
export default function BudgetPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.budget')}
      lead={t('budgets.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <BudgetsView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
