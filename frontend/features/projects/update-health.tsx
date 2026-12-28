import { PROJECT_UPDATE_HEALTH, type ProjectUpdateHealth } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/** The team's own judgement of a board, as a word. */
const UPDATE_HEALTH_NAMES: Record<ProjectUpdateHealth, MessageKey> = {
  on_track: 'update.on_track',
  at_risk: 'update.at_risk',
  off_track: 'update.off_track',
};

const TONES: Record<ProjectUpdateHealth, string> = {
  on_track: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  at_risk: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  off_track: 'border-rose-400/40 bg-rose-400/10 text-rose-300',
};

/** On track, at risk or off track, said in words and tone. */
export function UpdateHealth({ health }: { health: ProjectUpdateHealth }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex shrink-0 rounded-full border px-1.5 py-0.5 text-[0.625rem] font-medium ${TONES[health]}`}
    >
      {t(UPDATE_HEALTH_NAMES[health])}
    </span>
  );
}

/** On track, at risk or off track, picked from three pressed buttons. */
export function HealthPicker({
  value,
  onChange,
}: {
  value: ProjectUpdateHealth;
  onChange: (health: ProjectUpdateHealth) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className="sr-only">{t('update.how')}</legend>
      {PROJECT_UPDATE_HEALTH.map((health) => (
        <button
          key={health}
          type="button"
          aria-pressed={value === health}
          onClick={() => onChange(health)}
          className={`min-h-9 rounded-full px-3 text-xs ring-1 transition-colors sm:min-h-0 sm:px-2.5 sm:py-0.5 ${
            value === health
              ? 'bg-accent/15 font-medium text-content ring-accent/50'
              : 'text-muted ring-line hover:text-content'
          }`}
        >
          {t(UPDATE_HEALTH_NAMES[health])}
        </button>
      ))}
    </fieldset>
  );
}
