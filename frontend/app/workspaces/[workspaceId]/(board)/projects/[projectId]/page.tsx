'use client';

import { useParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ProjectBoard } from '../../../../../../features/board/project-board.tsx';
import {
  EstimateScaleContext,
  useProjectEstimateScale,
} from '../../../../../../lib/estimate-scale.ts';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { rememberBoard } from '../../../../../../lib/last-board.ts';
import { useHydrated } from '../../../../../../lib/use-hydrated.ts';

/**
 * A project's board, in the middle of the workspace frame. Remembered, so
 * coming back to the workspace opens it again. `useSearchParams` (the
 * board's filters) needs a boundary so the route can still be prerendered.
 *
 * The board is drawn once the page has hydrated. Its boundary can hydrate
 * after the frame, whose queries share the board's cache; drawn while
 * hydrating, the board could read answers the server never had and differ
 * from the page as sent (React error 418).
 */
export default function BoardPage() {
  const { workspaceId, projectId } = useParams<{ workspaceId: string; projectId: string }>();
  const hydrated = useHydrated();
  const { t } = useT();
  // How this board estimates, for its cards, rows and sums.
  const scale = useProjectEstimateScale(workspaceId, projectId);

  useEffect(() => rememberBoard(workspaceId, projectId), [workspaceId, projectId]);

  const loading = <p className="px-6 py-6 text-sm text-faint">{t('boards.loading')}</p>;
  return (
    <EstimateScaleContext value={scale}>
      <Suspense fallback={loading}>
        {/* Keyed, so another board starts clean rather than with this one's state. */}
        {hydrated ? (
          <ProjectBoard key={projectId} workspaceId={workspaceId} projectId={projectId} />
        ) : (
          loading
        )}
      </Suspense>
    </EstimateScaleContext>
  );
}
