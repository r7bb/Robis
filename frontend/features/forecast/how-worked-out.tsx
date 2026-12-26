import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { type Forecast, methodLines } from './forecast-model.ts';

/**
 * "How is this worked out?": the method in two sentences, folded away as
 * Insights folds its own rules, for anyone who wants to check the dates.
 * In `locale`, English unless the card around it says otherwise.
 */
export function HowWorkedOut({
  forecast,
  kind,
  className = '',
  locale = 'en',
}: {
  forecast: Forecast;
  kind: 'release' | 'cycle';
  className?: string;
  locale?: Locale;
}) {
  return (
    <details className={`text-xs text-muted ${className}`}>
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-faint underline-offset-4 hover:text-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {translate(locale, 'forecast.how')}
      </summary>
      <div className="mt-1.5 max-w-[65ch] space-y-1 text-pretty leading-relaxed">
        {methodLines(forecast, kind, locale).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}
