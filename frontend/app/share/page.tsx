'use client';

import { ShareView } from '../../features/share/share-view.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { lastTheme, useApplyTheme } from '../../lib/theme.ts';

/** Where a photo or link shared to Robis from another app lands (C8). */
export default function SharePage() {
  const { t } = useT();
  useApplyTheme(lastTheme());
  usePageTitle(t('share.heading'));
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10">
      <h1 className="text-xl font-semibold tracking-tight text-content">{t('share.heading')}</h1>
      <p className="mt-1 text-sm text-muted">{t('share.lead')}</p>
      <div className="mt-6">
        <ShareView />
      </div>
    </main>
  );
}
