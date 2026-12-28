'use client';

import { ChartBarHorizontalIcon } from '@phosphor-icons/react';
import type { AnswerReminderChoice } from '@robis/shared';
import { MESSAGE_MAX_LENGTH } from '@robis/shared/limits';
import {
  type FormEvent,
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { combineSuggest } from '../../lib/emoji/combine-suggest.tsx';
import { useEmojiSuggest } from '../../lib/emoji/use-emoji-suggest.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { MARK_SHORTCUTS, wrapOnMarkKey } from '../../lib/text-box-marks.ts';
import { useKeptDraft } from '../../lib/use-kept-draft.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useMentionSuggest } from '../feed/mention-suggest.tsx';
import { NoAnswerChoice } from '../reminders/no-answer.tsx';
import { ReplyPicker } from '../replies/reply-picker.tsx';
import { usePutReply } from '../replies/use-put-reply.ts';
import type { ChatDraft } from '../workspace/chat-controls.tsx';
import { EDIT_LAST_MESSAGE, isEditLastKey } from './chat-place.ts';
import { PictureButtons } from './picture-buttons.tsx';
import { ScheduleMenu } from './scheduled.tsx';

/** Show the remaining-characters hint only when it is nearly relevant. */
const COUNTER_VISIBLE_FROM = MESSAGE_MAX_LENGTH - 200;

/**
 * The message box.
 *
 * Enter sends and Shift+Enter inserts a newline, which is the convention
 * every chat client has settled on. The textarea grows with its content up to
 * a ceiling, past which it scrolls -- an unbounded box pushes the transcript
 * off the screen.
 */
const MAX_ROWS_PX = 160;

const KEY_CAP = 'rounded border border-line px-1';

/**
 * Words with keys in them, "{enter} to send", drawn with each `{name}` as
 * its key cap, so a language can put the keys where its sentence needs them.
 */
function withKeyCaps(text: string, caps: Readonly<Record<string, string>>): ReactNode[] {
  return text.split(/(\{\w+\})/).map((part, index) => {
    const cap = caps[part.slice(1, -1)];
    return cap && part.startsWith('{') ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed sentence, never reordered
      <kbd key={index} className={KEY_CAP}>
        {cap}
      </kbd>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: as above
      <Fragment key={index}>{part}</Fragment>
    );
  });
}

export function Composer({
  workspaceId,
  channelName,
  label,
  disabled,
  sending,
  error,
  onSend,
  draft = null,
  onDraftUsed,
  onPicture,
  sendingPicture = false,
  offline = false,
  onTyping,
  draftBox = null,
  onSchedule,
  above = null,
  onEscape,
  offerNoAnswer = false,
  poll = null,
  tools = null,
}: {
  /** Whose members an @name suggests. */
  workspaceId: string;
  channelName: string;
  /** Who the box writes to, when it is not a room: a direct conversation's people. */
  label?: string;
  /** Shown over the box inside its frame: "Replying to …" while a reply is written. */
  above?: ReactNode;
  /** Escape in the box (after the emoji list has had it): leaves a reply. */
  onEscape?: () => void;
  /** Names this channel's box, so its unsent words are kept for it alone. */
  draftBox?: string | null;
  /** Send later: keeps the words to send at `at`; settles once they are kept. */
  onSchedule?: (body: string, at: Date) => Promise<unknown>;
  disabled: boolean;
  /** No network: chat is online only, and says so rather than losing words (C8). */
  offline?: boolean;
  sending: boolean;
  error: string | null;
  /** Sends the words; with a choice when the next message is to remind its author if no one answers. */
  onSend: (body: string, noAnswer: AnswerReminderChoice | null) => void;
  /** Offers "Remind me if no one answers" beside the box, for the next message sent. */
  offerNoAnswer?: boolean;
  /** Offers a poll beside the box (a room's): whether its panel is open, and opening or closing it. */
  poll?: PollToggle | null;
  /** More under the box, after the rest: a room's Also send to. */
  tools?: ReactNode;
  /** Text to put in the box, from a Discuss button; a new `at` puts it again. */
  draft?: ChatDraft | null;
  /** Called once the draft is in the box, so it is not put in again. */
  onDraftUsed?: () => void;
  /** A picture to post (B2): chosen, taken, or pasted into the box. */
  onPicture?: (image: Blob) => void;
  sendingPicture?: boolean;
  /** Each keystroke of words (not a clear), so others see "typing…". */
  onTyping?: () => void;
}) {
  const [body, setBody] = useState('');
  const { t, plural } = useT();
  useKeptDraft(draftBox, body, setBody);
  // Chosen for the next message sent, then let go.
  const [noAnswer, setNoAnswer] = useState<AnswerReminderChoice | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  // People by @name and emoji by :name, the lists opening upwards from the foot of the chat.
  const { list: members } = usePeople(workspaceId);
  const me = useMyId();
  const field = { field: textarea, value: body, onChange: setBody, above: true };
  const mentions = useMentionSuggest({ ...field, members, me });
  const emoji = useEmojiSuggest(field);
  const suggest = combineSuggest(mentions, emoji);

  // Asked to start a message: the text goes in, ahead of anything typed,
  // and the cursor at its end, ready to finish. Each ask is used once: the
  // ref covers an effect run twice, and handing it back covers a remount.
  const used = useRef<number | null>(null);
  useEffect(() => {
    if (!draft || used.current === draft.at) return;
    used.current = draft.at;
    onDraftUsed?.();
    setBody((typed) => {
      if (typed.startsWith(draft.text)) return typed;
      return typed.trim() ? `${draft.text}${typed}` : draft.text;
    });
    requestAnimationFrame(() => {
      const element = textarea.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    });
  }, [draft, onDraftUsed]);

  function resize() {
    const element = textarea.current;
    if (!element) return;

    // Reset first: without it the height only ever grows, because
    // `scrollHeight` of an already-tall box includes the space it is taking.
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, MAX_ROWS_PX)}px`;
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();

    const trimmed = body.trim();
    if (!trimmed || disabled || sending) return;

    onSend(trimmed, noAnswer);
    setBody('');
    setNoAnswer(null);

    // The box has to shrink back by hand; clearing the value does not fire
    // the input event that would normally drive `resize`.
    requestAnimationFrame(resize);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggest.onKeyDown(event)) return;
    // Mod+B and Mod+I mark the selected words bold or italic.
    if (wrapOnMarkKey(event, setBody, resize)) return;
    if (event.key === 'Escape' && !event.shiftKey && onEscape) {
      event.preventDefault();
      onEscape();
      return;
    }
    // Up in an empty box edits the last message you sent, as Slack has it.
    if (isEditLastKey(event, body)) {
      event.preventDefault();
      window.dispatchEvent(new Event(EDIT_LAST_MESSAGE));
      return;
    }
    // `isComposing` guards an IME: pressing Enter to choose a candidate in
    // Japanese or Korean input must commit the word, not send a half-typed
    // message.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;

    event.preventDefault();
    submit();
  }

  /** A saved reply, put in where the caret is; the box measures itself again. */
  const putReply = usePutReply(textarea, body, setBody, resize);

  const remaining = MESSAGE_MAX_LENGTH - body.length;
  // Who the box writes to: a direct conversation's people, or the room.
  const writesTo = label ?? `#${channelName}`;

  return (
    <form onSubmit={submit} className="chat-composer border-t border-line bg-raised px-4 py-3">
      {offline ? (
        <p role="status" className="mb-2 text-xs text-faint">
          {t('chat.box.offline')}
        </p>
      ) : null}
      {above}
      <div className="flex items-end gap-2">
        <div className="relative flex min-w-0 flex-1">
          <textarea
            ref={textarea}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              if (event.target.value.trim()) onTyping?.();
              resize();
              suggest.track();
            }}
            onKeyDown={onKeyDown}
            aria-keyshortcuts={MARK_SHORTCUTS}
            onKeyUp={(event) => {
              if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
                suggest.track();
              }
            }}
            onClick={suggest.track}
            onBlur={() => requestAnimationFrame(suggest.track)}
            aria-autocomplete="list"
            {...suggest.field}
            onPaste={(event) => {
              // A screenshot pasted into the box goes up as a picture; text
              // pastes as text, as ever.
              const images = [...event.clipboardData.items]
                .filter((item) => item.type.startsWith('image/'))
                .flatMap((item) => item.getAsFile() ?? []);
              if (images.length === 0 || !onPicture) return;
              event.preventDefault();
              for (const image of images) onPicture(image);
            }}
            disabled={disabled}
            rows={1}
            maxLength={MESSAGE_MAX_LENGTH}
            placeholder={
              offline
                ? t('chat.box.needsConnection')
                : disabled
                  ? t('chat.box.pickRoom')
                  : t('chat.box.placeholder', { to: writesTo })
            }
            aria-label={t('chat.box.label', { to: writesTo })}
            // Found by who it writes to, whatever the language its name is in.
            data-message-box={writesTo}
            name="message"
            autoComplete="off"
            className="max-h-40 min-h-9 flex-1 resize-none rounded-md border border-line bg-surface px-3 py-1.5 text-sm placeholder-shown:overflow-hidden placeholder-shown:text-ellipsis placeholder-shown:whitespace-nowrap text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50"
          />
          {suggest.menu}
        </div>

        {onSchedule ? (
          <ScheduleMenu
            disabled={disabled || body.trim().length === 0}
            onPick={(at) => {
              const words = body.trim();
              if (!words) return;
              // Emptied only once it is kept: a refusal leaves the words to try again.
              void onSchedule(words, at)
                .then(() => {
                  setBody('');
                  requestAnimationFrame(resize);
                })
                .catch(() => undefined);
            }}
          />
        ) : null}
        <Button
          type="submit"
          variant="primary"
          className="h-9 shrink-0"
          disabled={disabled || sending || body.trim().length === 0}
        >
          {sending ? t('chat.box.sending') : t('chat.box.send')}
        </Button>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-3">
        <BoxTools
          disabled={disabled}
          onPicture={onPicture}
          sendingPicture={sendingPicture}
          onPutReply={putReply}
          noAnswer={offerNoAnswer ? { value: noAnswer, onChange: setNoAnswer } : null}
          poll={poll}
          tools={tools}
        />
        <p className="composer-keys min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-right text-[0.625rem] text-faint">
          {withKeyCaps(t('chat.box.keys'), {
            enter: t('chat.key.enter'),
            shift: t('chat.key.shift'),
            up: '↑',
          })}
        </p>

        {body.length > COUNTER_VISIBLE_FROM ? (
          <span className={`text-[0.625rem] ${remaining < 0 ? 'text-danger-soft' : 'text-faint'}`}>
            {plural('chat.box.left', remaining)}
          </span>
        ) : null}
      </div>

      {error ? (
        <div className="mt-2">
          <InlineError>{error}</InlineError>
        </div>
      ) : null}
    </form>
  );
}

type PollToggle = { open: boolean; onToggle: () => void };

/** Start a poll: opens its panel above the box, or puts it away again. */
function PollButton({ open, onToggle, disabled }: PollToggle & { disabled: boolean }) {
  const { t } = useT();
  return (
    <button
      type="button"
      data-poll-button
      disabled={disabled}
      aria-expanded={open}
      title={t('chat.box.poll')}
      onClick={onToggle}
      className={`inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${
        open ? 'text-accent-soft' : 'text-faint'
      }`}
    >
      <ChartBarHorizontalIcon size={16} aria-hidden="true" />
      <span className="sr-only">{t('chat.box.poll')}</span>
    </button>
  );
}

/**
 * Under the box, left: Photo and Camera, saved replies, a poll, "remind me
 * if no one answers" and Also send to, where the box offers them.
 */
function BoxTools({
  disabled,
  onPicture,
  sendingPicture,
  onPutReply,
  noAnswer,
  poll,
  tools,
}: {
  disabled: boolean;
  onPicture?: (image: Blob) => void;
  sendingPicture: boolean;
  onPutReply: (words: string) => void;
  noAnswer: {
    value: AnswerReminderChoice | null;
    onChange: (choice: AnswerReminderChoice | null) => void;
  } | null;
  poll: PollToggle | null;
  tools: ReactNode;
}) {
  return (
    // `[&>div]:flex`: Replies comes in its own box, which as a block would
    // sit its button on a text line, lower than Photo and Camera.
    // `relative`: a list that opens from the last of the tools (Also send to)
    // starts at the row's left edge, so it stays on a phone's screen.
    <div className="relative flex shrink-0 items-center gap-0.5 [&>div]:flex">
      {onPicture ? (
        <PictureButtons disabled={disabled} sending={sendingPicture} onPicture={onPicture} />
      ) : null}
      <ReplyPicker above look="icon" disabled={disabled} onPick={onPutReply} />
      {poll ? <PollButton {...poll} disabled={disabled} /> : null}
      {noAnswer ? <NoAnswerChoice {...noAnswer} disabled={disabled} /> : null}
      {tools}
    </div>
  );
}
