import { TOOLS, type Tool } from './tools.ts';

export type KeyAction =
  | { type: 'tool'; tool: Tool }
  | { type: 'delete' }
  | { type: 'escape' }
  | { type: 'enter' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'cycle'; step: 1 | -1 }
  | { type: 'zoom'; factor: number }
  | { type: 'fit' };

type Keys = { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

const NUDGE = 8;
const NUDGE_FAR = 40;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const PLAIN: Record<string, KeyAction> = {
  Delete: { type: 'delete' },
  Backspace: { type: 'delete' },
  Escape: { type: 'escape' },
  Enter: { type: 'enter' },
  ']': { type: 'cycle', step: 1 },
  '[': { type: 'cycle', step: -1 },
  '+': { type: 'zoom', factor: 1.2 },
  '=': { type: 'zoom', factor: 1.2 },
  '-': { type: 'zoom', factor: 1 / 1.2 },
  '0': { type: 'fit' },
};

/**
 * The whiteboard by keyboard: a letter picks a tool (V, N, R, O, T, A),
 * Enter places the tool's shape in the middle or writes on the chosen
 * one, [ and ] step through the shapes, arrows nudge (further with
 * Shift), Delete takes it away. Keys held with Cmd, Ctrl or Alt belong
 * to the browser and are left alone.
 */
export function keyAction(keys: Keys): KeyAction | null {
  if (keys.metaKey || keys.ctrlKey || keys.altKey) return null;
  const arrow = ARROWS[keys.key];
  if (arrow) {
    const step = keys.shiftKey ? NUDGE_FAR : NUDGE;
    return { type: 'nudge', dx: arrow[0] * step, dy: arrow[1] * step };
  }
  const plain = PLAIN[keys.key];
  if (plain) return plain;
  const tool = TOOLS.find((t) => t.key === keys.key.toLowerCase());
  return tool ? { type: 'tool', tool: tool.id } : null;
}
