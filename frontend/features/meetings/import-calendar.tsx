'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { BASE_URL } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { importSummary, type ImportResult as Result } from './import-summary.ts';

/**
 * Import meetings from an .ics file (B8): each event becomes a meeting you
 * organise, invitees matched to this workspace's people by address. Floating
 * times in the file are read in this browser's zone. What cannot be taken
 * (all-day events, repeats other than weekly) is listed with why.
 */

/** A refusal in the reader's words, unless the server said why itself. */
class ImportRefused extends Error {
  constructor(
    readonly words: MessageKey | null,
    message: string,
  ) {
    super(message);
  }
}

/** The file is read as text and sent as it is, not as JSON. */
async function upload(workspaceId: string, file: File): Promise<Result> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await fetch(
    `${BASE_URL}/workspaces/${workspaceId}/meetings/import?timeZone=${encodeURIComponent(zone)}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'text/calendar' },
      body: await file.text(),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 413) throw new ImportRefused('meeting.importTooLarge', '');
    const said: unknown = payload?.message;
    throw typeof said === 'string'
      ? new ImportRefused(null, said)
      : new ImportRefused('meeting.importFailed', '');
  }
  return payload as Result;
}

export function ImportCalendar({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  async function choose(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await upload(workspaceId, file);
      setMessage({ text: importSummary(result, locale), failed: false });
      await queryClient.invalidateQueries({ queryKey: ['meetings', workspaceId] });
    } catch (error) {
      const text =
        error instanceof ImportRefused && error.words
          ? t(error.words)
          : error instanceof Error
            ? error.message
            : String(error);
      setMessage({ text, failed: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="w-full rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-muted shadow-card sm:w-auto transition-colors hover:border-muted/50 hover:text-content disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {busy ? t('meeting.importing') : t('meeting.import')}
      </button>
      {message ? (
        <p
          role={message.failed ? 'alert' : 'status'}
          className={`text-xs ${message.failed ? 'text-danger-soft' : 'text-muted'}`}
        >
          {message.text}
        </p>
      ) : null}
      {/* Last, so the spacing above starts at the button and it lines up
          with the button beside it. */}
      <input
        ref={input}
        type="file"
        accept=".ics,text/calendar"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void choose(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}
