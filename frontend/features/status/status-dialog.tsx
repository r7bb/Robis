'use client';

import {
  CLEAR_AFTER,
  type ClearAfter,
  clearAt,
  contracts,
  STATUS_PRESETS,
  STATUS_TEXT_MAX,
  type UserStatus,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { untilLine } from './status-line.ts';

/** Emoji offered for a status: the presets', then a few more for the day. */
const EMOJI_CHOICES = [
  '🗓️',
  '🎧',
  '🚌',
  '🤒',
  '🌴',
  '🍽️',
  '☕',
  '🏠',
  '✈️',
  '🎉',
  '🔥',
  '💬',
  '👀',
  '🚀',
  '🧠',
  '😴',
] as const;

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * Setting your status: a ready-made one in a tap, or an emoji, a few words
 * and how long it lasts. Teammates see it beside your name until then.
 */
export function StatusDialog({
  current,
  onClose,
}: {
  current: UserStatus | null;
  onClose: () => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const queryClient = useQueryClient();
  const [emoji, setEmoji] = useState(current?.emoji ?? '');
  const [text, setText] = useState(current?.text ?? '');
  const [clear, setClear] = useState<ClearAfter>(current?.until ? '1h' : 'never');
  const [keepTime, setKeepTime] = useState(Boolean(current?.until));

  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ['me'] });
    void queryClient.invalidateQueries({ queryKey: ['members'] });
    leave();
  };
  const save = useMutation({
    mutationFn: () => {
      // Unchanged timing keeps the time already set; a new choice counts from now.
      const until =
        keepTime && current?.until
          ? current.until
          : (clearAt(clear, new Date())?.toISOString() ?? null);
      return call(contracts['auth.setStatus'], { body: { emoji, text, until } });
    },
    onSuccess: settle,
  });
  const remove = useMutation({
    mutationFn: () => call(contracts['auth.clearStatus']),
    onSuccess: settle,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  const empty = !emoji && !text.trim();
  const failed = save.error ?? remove.error;
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(28rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id={titleId} className="text-sm font-semibold">
            Set a status
          </h2>
          <button
            type="button"
            onClick={leave}
            className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Close
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <fieldset>
            <legend className="text-[11px] font-medium uppercase tracking-wide text-faint">
              Emoji
            </legend>
            <div className="mt-2 grid grid-cols-8 gap-1">
              {EMOJI_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={emoji === choice}
                  aria-label={`Use ${choice}`}
                  onClick={() => setEmoji(emoji === choice ? '' : choice)}
                  className={`grid h-9 place-items-center rounded-md text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                    emoji === choice ? 'bg-accent/20 ring-1 ring-accent' : 'hover:bg-surface'
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block text-xs text-faint">
            What’s happening
            <input
              name="status-text"
              autoComplete="off"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={STATUS_TEXT_MAX}
              placeholder="In a meeting, back at 3…"
              className={`${FIELD} mt-1`}
            />
          </label>

          <label className="block text-xs text-faint">
            Clear after
            <select
              value={keepTime ? 'keep' : clear}
              onChange={(event) => {
                const value = event.target.value;
                setKeepTime(value === 'keep');
                if (value !== 'keep') setClear(value as ClearAfter);
              }}
              className={`${FIELD} mt-1`}
            >
              {current?.until ? (
                <option value="keep">As set ({untilLine(current.until, new Date())})</option>
              ) : null}
              {CLEAR_AFTER.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>

          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-faint">Ready-made</p>
            <ul className="mt-1.5 space-y-0.5">
              {STATUS_PRESETS.map((preset) => (
                <li key={preset.text}>
                  <button
                    type="button"
                    onClick={() => {
                      setEmoji(preset.emoji);
                      setText(preset.text);
                      setClear(preset.clear);
                      setKeepTime(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                  >
                    <span aria-hidden="true">{preset.emoji}</span>
                    <span className="text-content">{preset.text}</span>
                    <span className="ml-auto text-xs text-faint">
                      {CLEAR_AFTER.find((choice) => choice.value === preset.clear)?.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <p className="min-h-4 text-xs text-danger-soft" aria-live="polite">
            {failed ? `Not saved: ${(failed as Error).message}` : null}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          {current ? (
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="mr-auto rounded-md px-3 py-1.5 text-sm text-muted hover:text-content disabled:opacity-50"
            >
              Clear status
            </button>
          ) : null}
          <button
            type="submit"
            disabled={empty || save.isPending}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : 'Save status'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
