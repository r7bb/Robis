import type { AgendaPurpose } from '@robis/shared';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';

/** How each purpose reads: For decision, For discussion, For information. */
export const PURPOSE_LABEL: Record<AgendaPurpose, MessageKey> = {
  decision: 'meetingAgenda.purpose.decision',
  discussion: 'meetingAgenda.purpose.discussion',
  information: 'meetingAgenda.purpose.information',
};

/** A decision stands out from the rest, which read as plain marks. */
export const PURPOSE_PILL: Record<AgendaPurpose, string> = {
  decision: 'bg-accent/15 text-accent-soft',
  discussion: 'bg-content/5 text-muted',
  information: 'bg-content/5 text-muted',
};
