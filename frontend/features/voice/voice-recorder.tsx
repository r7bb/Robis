'use client';

import { MicrophoneIcon, StopIcon } from '@phosphor-icons/react';
import { VOICE_NOTE_MAX_SECONDS } from '@robis/shared';
import { useId } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { VoiceProblem, VoiceRecorder } from './use-voice-recorder.ts';
import { formatDuration } from './voice-note.ts';
import { VoicePlayer } from './voice-player.tsx';

const PROBLEMS: Record<VoiceProblem, MessageKey> = {
  denied: 'voice.denied',
  noMicrophone: 'voice.noMicrophone',
  failed: 'voice.failed',
  tooLarge: 'voice.tooLarge',
  empty: 'voice.empty',
};

/** Within this much of the limit, a recording is taken to have been stopped by it. */
const LIMIT_SLACK_SECONDS = 0.5;

/**
 * The microphone button beside the comment box: shown only where the
 * browser can record, and only asks for the microphone once pressed.
 */
export function VoiceButton({ voice }: { voice: VoiceRecorder }) {
  const { t } = useT();
  if (!voice.supported || (voice.phase !== 'idle' && voice.phase !== 'asking')) return null;
  const asking = voice.phase === 'asking';
  return (
    <button
      type="button"
      onClick={() => void voice.start()}
      disabled={asking}
      aria-label={asking ? t('voice.asking') : t('voice.record')}
      title={asking ? t('voice.asking') : t('voice.record')}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
    >
      <MicrophoneIcon size={18} aria-hidden />
    </button>
  );
}

/** The level of the voice, as a bar: still when there is no sound. */
function LevelMeter({ level }: { level: number }) {
  return (
    <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-line sm:w-28">
      <span
        className="block h-full rounded-full bg-accent transition-[width] duration-100 ease-out motion-reduce:transition-none"
        style={{ width: `${Math.round(level * 100)}%` }}
      />
    </span>
  );
}

function Recording({ voice }: { voice: VoiceRecorder }) {
  const { t } = useT();
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-2 text-sm text-content">
          <span aria-hidden className="h-2 w-2 rounded-full bg-danger" />
          {t('voice.recording')}
        </span>
        <span className="text-xs tabular-nums text-muted">
          {t('voice.elapsed', {
            at: formatDuration(voice.elapsed),
            max: formatDuration(VOICE_NOTE_MAX_SECONDS),
          })}
        </span>
        <LevelMeter level={voice.level} />
        <span className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={voice.discard}>
            {t('voice.discard')}
          </Button>
          <Button size="sm" variant="primary" onClick={voice.stop}>
            <StopIcon size={12} weight="fill" aria-hidden />
            {t('voice.stop')}
          </Button>
        </span>
      </div>
      {voice.speech === 'listening' ? (
        <p className="mt-2 line-clamp-3 text-sm text-muted">
          {voice.words || t('voice.listening')}
        </p>
      ) : null}
    </>
  );
}

function Recorded({ voice }: { voice: VoiceRecorder }) {
  const { t } = useT();
  const wordsId = useId();
  const draft = voice.draft;
  if (!draft) return null;
  const typedOut = voice.speech !== 'unsupported';
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <VoicePlayer
          source={{ blob: draft.blob }}
          seconds={draft.seconds}
          label={t('voice.yourRecording')}
        />
        <span className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={voice.discard}>
            {t('voice.discard')}
          </Button>
          <Button size="sm" onClick={() => void voice.start()}>
            {t('voice.again')}
          </Button>
        </span>
      </div>
      {draft.seconds >= VOICE_NOTE_MAX_SECONDS - LIMIT_SLACK_SECONDS ? (
        <p className="mt-2 text-xs text-faint">{t('voice.limit')}</p>
      ) : null}
      {voice.speech === 'unsupported' ? (
        <p className="mt-2 text-xs text-muted">{t('voice.noSpeech')}</p>
      ) : null}
      {voice.speech === 'failed' ? (
        <p className="mt-2 text-xs text-muted">{t('voice.speechFailed')}</p>
      ) : null}
      <label htmlFor={wordsId} className="mt-3 block text-xs font-medium text-muted">
        {typedOut ? t('voice.words') : t('voice.noteLabel')}
      </label>
      <textarea
        id={wordsId}
        value={voice.words}
        onChange={(event) => voice.setWords(event.target.value)}
        rows={3}
        className="mt-1 w-full resize-y rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      {typedOut ? <p className="mt-1 text-xs text-faint">{t('voice.wordsHint')}</p> : null}
    </>
  );
}

/**
 * The voice note under the comment box, while one is recorded and before
 * it is sent: the clock and level while recording, then the recording to
 * listen back to, record again or throw away, and its words to check.
 */
export function VoicePanel({ voice }: { voice: VoiceRecorder }) {
  const { t } = useT();
  const shown = voice.phase === 'recording' || voice.phase === 'recorded';
  if (!shown && !voice.problem) return null;
  return (
    <div className="mt-2 rounded-xl border border-line bg-raised p-3 shadow-card">
      {voice.problem ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t(PROBLEMS[voice.problem])}
        </p>
      ) : null}
      {voice.phase === 'recording' ? <Recording voice={voice} /> : null}
      {voice.phase === 'recorded' ? <Recorded voice={voice} /> : null}
      {shown && voice.speech !== 'unsupported' ? (
        <p className="mt-2 text-xs text-faint">{t('voice.online')}</p>
      ) : null}
    </div>
  );
}
