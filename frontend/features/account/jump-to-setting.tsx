import { ACCOUNT_GROUPS } from '../../lib/account-sections.ts';

const LINK =
  'rounded text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * Every section of the account page, by group, folded away until asked
 * for: the page is long, and most visits come for one setting.
 */
export function JumpToSetting() {
  return (
    <details className="group mt-4 rounded-xl border border-line/70 bg-raised text-sm">
      <summary className="cursor-pointer select-none rounded-xl px-4 py-2.5 text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        Jump to a setting
      </summary>
      <nav
        aria-label="Account settings"
        className="grid gap-x-6 gap-y-4 border-t border-line/60 px-4 py-3 sm:grid-cols-2"
      >
        {ACCOUNT_GROUPS.map((group) => (
          <div key={group.name}>
            <p className="text-xs font-medium text-faint">{group.name}</p>
            <ul className="mt-1.5 space-y-1">
              {group.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className={LINK}>
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </details>
  );
}
