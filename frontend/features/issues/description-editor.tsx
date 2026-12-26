'use client';

import { useRef } from 'react';
import { useEmojiSuggest } from '../../lib/emoji/use-emoji-suggest.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useLeaveWarning } from '../../lib/use-leave-warning.ts';
import { ReplyPicker } from '../replies/reply-picker.tsx';
import { usePutReply } from '../replies/use-put-reply.ts';

/**
 * The description being written: its box, with emoji by name and saved
 * replies as in a comment, and Save and Cancel. Ctrl/Cmd+Enter saves and Escape cancels
 * (when no emoji list is open, which Escape closes first).
 */
export function DescriptionEditor({
  draft,
  changed,
  onChange,
  onCommit,
  onCancel,
}: {
  draft: string;
  changed: boolean;
  onChange: (next: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const field = useRef<HTMLTextAreaElement>(null);
  const emoji = useEmojiSuggest({ field, value: draft, onChange });
  const putReply = usePutReply(field, draft, onChange);
  // An edit not yet saved is asked about before a reload, a closed tab or a link takes it away.
  useLeaveWarning(changed, t('issue.leaveDescription'));
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-xs font-semibold text-faint">{t('issue.description')}</h2>

      <div className="relative">
        <textarea
          ref={field}
          // biome-ignore lint/a11y/noAutofocus: the textarea exists only because the reader just clicked the description to edit it.
          autoFocus
          value={draft}
          data-unsaved={changed ? 'true' : undefined}
          rows={6}
          onChange={(event) => {
            onChange(event.target.value);
            emoji.track();
          }}
          onKeyDown={(event) => {
            if (emoji.onKeyDown(event)) return;
            if (event.key === 'Escape') onCancel();
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onCommit();
          }}
          onKeyUp={(event) => {
            if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
              emoji.track();
            }
          }}
          onClick={emoji.track}
          onBlur={() => requestAnimationFrame(emoji.track)}
          aria-autocomplete="list"
          {...emoji.field}
          aria-label={t('issue.descriptionLabel')}
          placeholder={t('issue.descriptionPlaceholder')}
          className="w-full resize-y rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        />
        {emoji.menu}
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onCommit}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover"
        >
          {t('issue.save')}
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-content"
        >
          {t('issue.cancel')}
        </button>

        <ReplyPicker onPick={putReply} />
        <span className="text-xs text-faint">{t('issue.saveHint')}</span>
      </div>
    </section>
  );
}
