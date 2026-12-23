import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_THEME, resolveTheme, THEME_IDS, THEMES, themeVariables } from '@robis/shared';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('theme definitions', () => {
  test('every theme defines every token', () => {
    const expected = Object.keys(THEMES[DEFAULT_THEME].tokens).sort();

    for (const id of THEME_IDS) {
      expect(Object.keys(THEMES[id].tokens).sort()).toEqual(expected);
    }
  });

  /** Tailwind composes these as `rgb(var(--x) / <alpha>)`, so anything that is
   * not three plain channels silently produces an invalid colour. */
  test('tokens are space-separated RGB channels', () => {
    for (const id of THEME_IDS) {
      for (const [name, value] of Object.entries(THEMES[id].tokens)) {
        const channels = value.split(' ');

        expect(channels, `${id}.${name}`).toHaveLength(3);
        for (const channel of channels) {
          const n = Number(channel);
          expect(Number.isInteger(n), `${id}.${name}`).toBe(true);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(255);
        }
      }
    }
  });

  /**
   * Body text against the page background. Below roughly 4.5:1 the theme is
   * unreadable, which is a bug however nice the palette looks.
   */
  test('content has adequate contrast against the surface in every theme', () => {
    for (const id of THEME_IDS) {
      const { surface, raised, content, muted, faint } = THEMES[id].tokens;

      // WCAG AA for small text (C9): 4.5:1, on the page and on a card, for
      // every text colour, the dimmest included, since all of them are used
      // for words people have to read.
      for (const [name, colour] of Object.entries({ content, muted, faint })) {
        expect(contrastRatio(colour, surface), `${id} ${name} on surface`).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrastRatio(colour, raised), `${id} ${name} on raised`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  test('accent contrast text is readable on the accent', () => {
    for (const id of THEME_IDS) {
      const { accent, accentContrast } = THEMES[id].tokens;
      // Buttons carry small text, so AA for small text (C9), hovered too.
      expect(contrastRatio(accentContrast, accent), `${id} accent`).toBeGreaterThanOrEqual(4.5);
      const { accentHover } = THEMES[id].tokens;
      expect(
        contrastRatio(accentContrast, accentHover),
        `${id} accent hovered`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('an unknown or missing id falls back rather than rendering unstyled', () => {
    expect(resolveTheme('nonsense').id).toBe(DEFAULT_THEME);
    expect(resolveTheme(null).id).toBe(DEFAULT_THEME);
    expect(resolveTheme(undefined).id).toBe(DEFAULT_THEME);
    expect(resolveTheme('forest').id).toBe('forest');
  });

  test('variables are emitted as CSS custom properties', () => {
    const vars = themeVariables(THEMES.forest);

    expect(vars['--surface']).toBe(THEMES.forest.tokens.surface);
    expect(vars['--accent-hover']).toBe(THEMES.forest.tokens.accentHover);
    expect(Object.keys(vars).every((key) => key.startsWith('--'))).toBe(true);
  });
});

describe('workspace theme', () => {
  test('a new workspace starts on the default', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    const response = await request(`/workspaces/${workspace.id}`, { actor: owner });
    expect(response.json().workspace.theme).toBe(DEFAULT_THEME);
  });

  test('an owner can change it, and everyone sees the change', async () => {
    const owner = await createActor('Owner');
    const member = await createActor('Member');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, member, 'MEMBER');

    const updated = await request(`/workspaces/${workspace.id}`, {
      method: 'PATCH',
      payload: { theme: 'ember' },
      actor: owner,
    });
    expect(updated.statusCode).toBe(200);

    // The theme belongs to the workspace, not the viewer.
    const asMember = await request(`/workspaces/${workspace.id}`, { actor: member });
    expect(asMember.json().workspace.theme).toBe('ember');
  });

  test('changing the theme leaves the name alone', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Keep This Name');

    await request(`/workspaces/${workspace.id}`, {
      method: 'PATCH',
      payload: { theme: 'orchid' },
      actor: owner,
    });

    const after = await request(`/workspaces/${workspace.id}`, { actor: owner });
    expect(after.json().workspace.name).toBe('Keep This Name');
    expect(after.json().workspace.theme).toBe('orchid');
  });

  test('an unknown theme id is rejected', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    const response = await request(`/workspaces/${workspace.id}`, {
      method: 'PATCH',
      payload: { theme: 'hot-pink' },
      actor: owner,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('validation_failed');
  });

  /** Presentation is still workspace state, so it needs `workspace:update`. */
  test('a member cannot change the theme', async () => {
    const owner = await createActor('Owner');
    const member = await createActor('Member');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, member, 'MEMBER');

    const response = await request(`/workspaces/${workspace.id}`, {
      method: 'PATCH',
      payload: { theme: 'forest' },
      actor: member,
    });

    expect(response.statusCode).toBe(403);
  });

  test('the workspace list carries the theme, so navigation does not flash', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    await request(`/workspaces/${workspace.id}`, {
      method: 'PATCH',
      payload: { theme: 'graphite' },
      actor: owner,
    });

    const list = await request('/workspaces', { actor: owner });
    expect(list.json().workspaces[0].theme).toBe('graphite');
  });
});

/**
 * A palette only works if nothing bypasses it.
 *
 * This caught a real bug: page headings kept `text-white` after the token
 * migration, which was invisible against the light theme's surface. A grep is
 * a blunt instrument, but it is the only thing that checks the classes the
 * tests never render.
 */
describe('no hardcoded colours outside the palette', () => {
  const SOURCE_DIRS = ['frontend/app', 'frontend/components', 'frontend/features'];

  /** Fixed by design: avatar initials sit on saturated, unthemed backgrounds. */
  const ALLOWED = new Set([
    'frontend/components/presence.tsx',
    // White initials on a fixed dark circle, the same in every theme.
    'frontend/components/ui/avatar.tsx',
    // The online dot and the ring that cuts it out of the avatar. Green
    // means "here" in every theme, so it must not move with one.
    'frontend/features/chat/people-stack.tsx',
    /*
     * Status and priority colours, for the same reason the danger colour is
     * literal in tailwind.config.ts: red means the same thing in every
     * workspace, and an urgency scale that shifts with the theme is a scale
     * nobody learns to read.
     */
    'frontend/components/ui/badges.tsx',
    /*
     * The landing page is a marketing surface, not the themed product. It
     * deliberately carries its own palette -- one hue per section, so
     * scrolling reads as moving between places -- and a workspace theme has
     * no business reaching a page you see before signing in.
     */
    'frontend/features/landing/sections.tsx',
    /*
     * The band primitives the public pages share. Same reason as
     * `sections.tsx`: the landing and how-it-works pages carry their own
     * palette, and the hairline around a screenshot is a fixed white at
     * 10% rather than a themed border, because it has to read against
     * every screenshot rather than against a workspace's surface.
     */
    'frontend/features/landing/band.tsx',
    /*
     * The hero and its live demo, moved out of `sections.tsx` and allowed
     * for the same reason: they sit on the landing page's fixed near-black,
     * and their hairlines and the switch's white knob have to read against
     * the moving field behind them, not against a workspace theme.
     */
    'frontend/features/landing/hero.tsx',
    'frontend/features/landing/sync-demo.tsx',
    /*
     * The chapters after the hero, on the same fixed near-black, whose
     * hairline rules are white at 10% for the same reason. The say-it
     * section's own comment says it stays on tokens; its rule and chips are
     * now the shared landing hairline, so it moves onto the list.
     */
    'frontend/features/landing/chapter.tsx',
    'frontend/features/landing/offline-story.tsx',
    'frontend/features/landing/live-paragraph.tsx',
    'frontend/features/landing/faq.tsx',
    'frontend/features/landing/say-it.tsx',
    /*
     * The "Get started" intro: reached from the landing page and built from
     * its parts (the field, the sync demo, the chapter near-black), so it
     * shares the same fixed dark surface and the same white hairlines.
     */
    'frontend/features/start/intro.tsx',
    'frontend/features/start/slides.tsx',
    'frontend/features/start/sort-desk.tsx',
    'frontend/features/start/tunnel.tsx',
    'frontend/features/landing/whats-new.tsx',
    'frontend/features/landing/whats-new-list.tsx',
    'frontend/features/landing/chapter-frame.ts',
    'frontend/app/whats-new/page.tsx',
    /*
     * Stories (B2): the viewer is a photo on black, and words stories sit
     * on fixed dark gradients in the composer and the viewer, whatever the
     * theme, so their text and controls are white on purpose.
     */
    'frontend/features/stories/story-viewer.tsx',
    'frontend/features/stories/story-reactions.tsx',
    'frontend/features/stories/story-replies.tsx',
    'frontend/features/stories/story-keep.tsx',
    'frontend/features/stories/highlights-row.tsx',
    'frontend/features/stories/story-composer.tsx',
    // The year in review: slides on fixed dark gradients like a story, whatever the theme.
    'frontend/features/year-review/year-review.tsx',
    'frontend/features/year-review/year-slides.tsx',
    // The Different shots stack: the same fixed dark gradients as a words story.
    'frontend/features/feed/shots-stack.tsx',
    // The photo editor: a photo framed on black whatever the theme, with a white hairline.
    'frontend/features/photo-editor/preview.tsx',
  ]);

  function sourceFiles(): string[] {
    const files: string[] = [];

    for (const dir of SOURCE_DIRS) {
      const stack = [dir];
      while (stack.length > 0) {
        const current = stack.pop()!;
        for (const entry of readdirSync(current, { withFileTypes: true })) {
          const path = join(current, entry.name);
          if (entry.isDirectory()) stack.push(path);
          else if (path.endsWith('.tsx') || path.endsWith('.ts')) files.push(path);
        }
      }
    }

    return files;
  }

  test('text and surface colours come from theme tokens', () => {
    const offenders: string[] = [];

    for (const file of sourceFiles()) {
      if (ALLOWED.has(file)) continue;

      const source = readFileSync(file, 'utf8');
      // Slate and indigo were the pre-token palette; white is the one that
      // actually disappeared on a light background.
      for (const match of source.matchAll(
        /\b(?:text|bg|border|ring|divide)-(?:white|slate-\d{2,3}|indigo-\d{2,3})\b/g,
      )) {
        offenders.push(`${file}: ${match[0]}`);
      }
    }

    expect(offenders).toEqual([]);
  });
});

/** WCAG relative luminance and contrast ratio, for the readability checks. */
function relativeLuminance(rgb: string): number {
  const [r, g, b] = rgb.split(' ').map((channel) => {
    const value = Number(channel) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (lighter! + 0.05) / (darker! + 0.05);
}
