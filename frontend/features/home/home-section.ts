/** The signed-in home's two sections, and how the address names them. */
export const HOME_SECTIONS = ['today', 'workspaces'] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

/** `#workspaces` opens the workspaces; anything else is Today. */
export function sectionFromHash(hash: string): HomeSection {
  return hash.replace(/^#/, '').toLowerCase() === 'workspaces' ? 'workspaces' : 'today';
}

/** The address's hash for a section: Today is the bare page. */
export function hashFor(section: HomeSection): string {
  return section === 'today' ? '' : `#${section}`;
}

/** The section an arrow key moves to, round the ends. */
export function stepSection(from: HomeSection, key: string): HomeSection | null {
  const count = HOME_SECTIONS.length;
  const at = HOME_SECTIONS.indexOf(from);
  const index: Record<string, number> = {
    ArrowRight: (at + 1) % count,
    ArrowLeft: (at - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  const to = index[key];
  return to === undefined ? null : (HOME_SECTIONS[to] ?? null);
}
