# Design

How the signed-in app looks, and why. The landing pages have their own
direction (features/landing) and are left out of everything below.

## Direction: quiet precision

Robis is a place people spend the whole working day in, so the interface
should step back and let the work be the brightest thing on screen. It
borrows from tools that feel calm under load: one typeface used well,
surfaces told apart by tone rather than by lines, one accent, and motion that
answers what you did and then stops.

### Principles

1. **The work reads first.** Titles, names and words people wrote are in
   `content`; everything around them (counts, times, hints) steps down to
   `muted` and `faint`. Chrome never competes with a card's title.
2. **Depth by layering, not by lines.** Three layers: the page (`surface`),
   things on it (`raised`, with a hairline and a card shadow), and things
   over it (menus, popovers, the peek, dialogs, with a deeper shadow). A
   border alone is not a layer.
3. **One accent, three jobs.** The workspace's accent marks the action to
   take, what is selected, and where focus is. It is not decoration. Status,
   priority and label colours keep their fixed meaning in every theme.
4. **Type carries hierarchy.** Size and weight do the work before colour
   does; headings are tight, numbers are tabular.
5. **Motion answers, then stops.** Feedback and state changes only, short,
   on `transform` and `opacity`, never looping, and gone under
   `prefers-reduced-motion`.
6. **Phone first.** Every control has a 44px target on touch, sheets rise
   from the bottom, and nothing sits under the notch or the home bar.

## Scope of the tokens

The signed-in app is marked with `data-app` (on a `display: contents`
wrapper in `app/workspaces/layout.tsx` and on the account page). The type
and the radius scale below are set on that element, so the landing pages,
which sit outside it, keep Tailwind's defaults. Tailwind classes read the
tokens through `var(--token, default)`, so the same `rounded-xl` means 14px in
the app and 12px on the landing.

## Brand

The brand palette, from darkest: Midnight Violet `#22162B`, Dark Amethyst
`#451F55`, Dusty Grape `#724E91`, Blush Rose `#E54F6D` and Saffron
`#F8C630`. The Midnight theme is built from it: Midnight Violet underneath,
neutrals carrying a little of the violet, and Blush Rose as the accent with
Midnight Violet text on it (white on this rose is 3.6:1, too faint for a
label). Grape and Saffron appear in the mark and the textures rather than as
interface colours, so the accent keeps its one job.

The mark is a lowercase r in two strokes, a Grape stem and a Rose shoulder,
reaching for a Saffron spark (`components/brand/logo.tsx`, `app/icon.svg`;
the PNGs in `public/icons` are drawn from the same paths). On Midnight
Violet the stem uses Grape lifted a step, `#8D68B0`, so it holds.

Texture: every page has a fixed glow of the theme's accent and line colour
behind it and a fine grain over it, both static (`globals.css`), and solid
accent fills carry a soft sheen along the top edge.

## Type

Geist Sans for everything, Geist Mono for keys and code (both from the
`geist` package, SIL Open Font License 1.1, already a dependency).

| Role | Class | Size / line | Notes |
| --- | --- | --- | --- |
| Page title | `text-xl font-semibold tracking-tight` | 20 / 28 | One per page, `h1` |
| Content title | `text-2xl font-semibold tracking-tight` | 24 / 32 | A page that is one thing: an issue, a document, a person |
| Section title | `text-sm font-semibold` | 14 / 20 | `h2`, in `content` |
| Body | `text-sm` | 14 / 20 | Titles, comments, rows |
| Meta | `text-xs` | 12 / 16 | Times, counts, helper text |
| Micro | `text-[11px] font-medium` | 11 / 16 | Badges, chips, keycaps |

Headings get a small negative tracking from the base layer (`h1` -0.02em,
`h2`/`h3` -0.01em). Numbers that change or line up use `tabular-nums`.
Never `uppercase`: labels are sentence case.

## Spacing

A 4px grid. Page gutters are `px-4` on a phone and `sm:px-6`; a page's
sections are `mt-8` apart, groups inside a section `gap-4`, rows `gap-2`.
Text measures stop at `max-w-[65ch]`.

## Radius

| Token | Tailwind | App | Used for |
| --- | --- | --- | --- |
| `--radius-xs` | `rounded` | 5px | Keycaps, tiny chips, the drag handle |
| `--radius-md` | `rounded-md` | 8px | Controls: buttons, fields, menu items, cards on the board |
| `--radius-lg` | `rounded-lg` | 10px | Rows and cards in lists |
| `--radius-xl` | `rounded-xl` | 14px | Panels, popovers, board columns, empty states |
| `--radius-2xl` | `rounded-2xl` | 18px | Dialogs and sheets |
| | `rounded-full` | | Avatars, pills, counts, the phone's New button |

A thing inside another thing has the smaller radius of the two steps, so
nested corners stay concentric.

## Elevation

| Layer | Class | Dark themes | Light themes |
| --- | --- | --- | --- |
| Card | `shadow-card` | 1px top highlight, a short dark shadow | A soft shadow tinted with the theme's ink |
| Pop (menus, popovers, the peek) | `shadow-pop` (also `shadow-lg`, `shadow-xl`) | Highlight, a deep diffuse shadow | Tinted, diffuse |
| Dialog | `shadow-dialog` (also `shadow-2xl`) | Highlight, the deepest shadow | Tinted, deepest |

Shadows on light themes are tinted with `--content`, never pure black, so
they belong to the palette. The tokens live in `app/globals.css`, keyed off
`data-scheme`, which the theme hook sets.

## Borders

`border-line` stays the boundary of anything you can type in or press.
Dividers inside a panel use `border-line/60`, so a panel reads as one thing
with quiet rows rather than a grid of boxes.

## Surfaces and states

- **Hover on a row or menu item** is a wash of the theme's ink,
  `hover:bg-content/5`: lighter on a dark theme, darker on a light one, so
  one class works on every surface.
- **A segmented choice** (the board's views, the phone's column strip) is a
  recessed track (`bg-surface`) with the chosen option lifted out of it as a
  `raised` pill with the card shadow.
- **A board** is lanes and cards: each column a quiet lane
  (`bg-raised/40`, `border-line/50`, `rounded-xl`), each card lifted off it
  (`bg-raised`, `shadow-card`, `rounded-lg`), rising a pixel under the
  pointer when nothing is being carried.
- **Settings** are grouped: a plain `h2` over one raised panel per group,
  with lists and fields inside sat in recessed `bg-surface` wells.
- **Trails** (the path above an issue or a document) are `faint` links that
  turn `content` on hover, with the slashes drawn in `line` and hidden from
  screen readers.

## Colour use per theme

The themes themselves (surface, raised, border, three text tones, accent)
are defined in `shared/contracts/src/themes.ts` and tested for WCAG AA. The
refresh does not change them; it changes how much of each is used.

| Theme | Scheme | Accent's job | Notes |
| --- | --- | --- | --- |
| Midnight | dark | Blush Rose for the primary action, selection, focus | The default and the brand palette; Midnight Violet ink on the rose |
| Graphite | dark | Teal | Dark ink on the accent (`accent-contrast`) |
| Forest | dark | Green | Dark ink on the accent |
| Ember | dark | Orange | Dark ink on the accent |
| Orchid | dark | Magenta | Dark ink on the accent |
| Daylight | light | Indigo | Tinted shadows; status colours deepen (C9) |
| Mist | light | Periwinkle | Tinted page, lighter cards |
| Meadow | light | Deep green | Tinted page, lighter cards |

On every theme: selection is `accent/10` to `accent/15` with `content` text,
focus is a 2px `accent-soft` ring, and the one solid accent fill on a screen
is its primary action.

## Motion

One curve (`--ease`, an ease-out quint) and three durations: `--micro` for
colour, `--quick` for something moving a short way, `--entrance` for a
reveal. Presses scale to 0.98; cards lift by 1px on hover. All of it sits
behind `motion-safe:` or `prefers-reduced-motion: no-preference`, and
nothing loops: an endless animation keeps the screen redrawing and costs
battery.

## Focus

Interactive things carry `focus-visible:ring-2 focus-visible:ring-accent-soft`.
Anything that does not gets a 2px `accent-soft` outline from the base layer
instead of the browser's own, so focus looks the same everywhere.

## Empty states

An empty place says what goes there and offers the one thing that fills it
(`components/empty-view.tsx`, copy in `lib/empty-views.ts`). It sits in a
soft panel with an icon in the accent, a title, one sentence and one button,
not a dashed box.
