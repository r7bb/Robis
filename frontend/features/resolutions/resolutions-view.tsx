'use client';

import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ResolutionCard } from './resolution-card.tsx';
import { ResolutionForm } from './resolution-form.tsx';
import { useResolutions } from './use-resolutions.ts';

/**
 * Written resolutions' page (organization mode), beside Seats: the form to
 * propose one for whoever may, then every open resolution, soonest to
 * close first, and the latest closed, read only.
 */
export function ResolutionsView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const [proposing, setProposing] = useState(false);
  const list = useResolutions(workspaceId);
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('resolutions.listFailed')}
      </p>
    );
  }
  if (list.isPending) return <LoadingCards />;
  const { resolutions, canPropose } = list.data;
  return (
    <div className="space-y-6">
      {canPropose ? (
        proposing ? (
          <ResolutionForm workspaceId={workspaceId} onDone={() => setProposing(false)} />
        ) : (
          <Button variant="primary" onClick={() => setProposing(true)}>
            {t('resolutions.propose')}
          </Button>
        )
      ) : null}
      {resolutions.length === 0 ? (
        <p className="text-pretty text-sm text-muted">{t('resolutions.empty')}</p>
      ) : (
        <ul className="space-y-4">
          {resolutions.map((resolution) => (
            <ResolutionCard key={resolution.id} workspaceId={workspaceId} resolution={resolution} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LoadingCards() {
  return (
    <div aria-hidden="true" className="space-y-3">
      {[0, 1].map((n) => (
        <div key={n} className="h-32 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}
