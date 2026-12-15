import { type Forecast, methodLines } from './forecast-model.ts';

/**
 * "How is this worked out?": the method in two sentences, folded away as
 * Insights folds its own rules, for anyone who wants to check the dates.
 */
export function HowWorkedOut({
  forecast,
  kind,
  className = '',
}: {
  forecast: Forecast;
  kind: 'release' | 'cycle';
  className?: string;
}) {
  return (
    <details className={`text-xs text-muted ${className}`}>
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-faint underline-offset-4 hover:text-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        How is this worked out?
      </summary>
      <div className="mt-1.5 max-w-[65ch] space-y-1 text-pretty leading-relaxed">
        {methodLines(forecast, kind).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}
