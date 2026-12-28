import { menuLabel } from './overflow-fit.ts';

/** One entry in an action menu: what it says, and what pressing it does. */
export type MenuAction = {
  label: string;
  /** Runs it; a promise when it finishes later (a copy), so the menu can say how it went. */
  run: () => unknown;
  /** Takes something away (Delete): marked so it is not pressed by mistake. */
  danger?: boolean;
  /** For an on-or-off action (Star, Watch, Mute): whether it is on now. */
  pressed?: boolean;
  /** The control it stands for, so its words can be read again after it runs; none for an action of its own. */
  target?: HTMLElement;
  /** The heading it sits under in the menu (Move to, Priority). */
  group?: string;
  /** For an action of its own: what it says, a moment, once done (Link copied). */
  done?: string;
  /** And what it says if that did not work (Could not copy). */
  failed?: string;
  /**
   * The keyboard shortcut that does the same, printed beside it so the slow
   * way teaches the fast one: one key, or a key then another (P, then 1).
   */
  keys?: readonly string[];
};

/** Controls inside these belong to something already open, not to the row. */
const NOT_AN_ACTION = 'dialog, [popover], fieldset, [data-proxy-skip]';
/** In each language a menu speaks: English, then Spanish (borrar, retirar, quitar). */
const DANGER = /^(delete|take down|remove|borrar|retirar|quitar)\b/i;

/** What a control is called: its words, or its name when it shows only a mark. */
export function labelOf(control: HTMLElement): string {
  const named = control.dataset.menuLabel;
  if (named) return named;
  return menuLabel(
    control.textContent ?? '',
    control.getAttribute('aria-label'),
    control.getAttribute('title'),
  );
}

/** Whether a control is drawn at all (a phone hides some, as Copy branch). */
function drawn(control: HTMLElement): boolean {
  return control.getClientRects().length > 0;
}

/**
 * The actions a menu offers for the controls inside `roots`, each one
 * pressing the real control, so a menu never does anything the row would
 * not. `before` runs first (it moves focus where it should come back to,
 * or into the row so a control's own panel shows beside it).
 */
export function actionsIn(
  roots: readonly Element[],
  before: (control: HTMLElement) => void,
): MenuAction[] {
  const controls = roots.flatMap((root) =>
    [...root.querySelectorAll<HTMLElement>('button, a[href]')].filter(
      (control) =>
        !control.closest(NOT_AN_ACTION) &&
        !(control as HTMLButtonElement).disabled &&
        drawn(control),
    ),
  );
  return controls.flatMap((control) => {
    const label = labelOf(control);
    if (!label) return [];
    const pressed = control.getAttribute('aria-pressed');
    return [
      {
        label,
        target: control,
        danger: DANGER.test(label),
        ...(pressed === null ? {} : { pressed: pressed === 'true' }),
        run: () => {
          before(control);
          control.click();
        },
      },
    ];
  });
}
