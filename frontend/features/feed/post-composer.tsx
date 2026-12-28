'use client';

import {
  contracts,
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POST_MAX_LENGTH,
} from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { combineSuggest } from '../../lib/emoji/combine-suggest.tsx';
import { useEmojiSuggest } from '../../lib/emoji/use-emoji-suggest.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isSubmitKey } from '../../lib/submit-key.ts';
import { sendImage } from '../../lib/upload.ts';
import { useKeptDraft } from '../../lib/use-kept-draft.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { uploadable } from '../issues/attachments.tsx';
import { type EditorState, PhotoEditor } from '../photo-editor/photo-editor.tsx';
import { ReplyPicker } from '../replies/reply-picker.tsx';
import { usePutReply } from '../replies/use-put-reply.ts';
import { feedKey, type Post } from './feed-model.ts';
import { useMentionSuggest } from './mention-suggest.tsx';

/** Photo, Poll and Story, framed and sized as Replies beside them (and as chat's Photo and Camera). */
const FRAMED =
  'rounded-md border border-line/80 px-2 py-0.5 text-[0.6875rem] text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * Post to the feed (Phase 2c): a few words, a photo, or both. A photo goes
 * up first and its words are added to it; pasting a screenshot into the box
 * makes it the photo.
 */
export function PostComposer({
  workspaceId,
  draft = null,
  onStory,
}: {
  workspaceId: string;
  /** Words to start from, such as a well done; a new `at` starts again. */
  draft?: { words: string; at: number } | null;
  /** Opens the story composer, offered here while nobody has a story up. */
  onStory?: () => void;
}) {
  const queryClient = useQueryClient();
  const fieldId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const { t } = useT();
  const field = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState('');
  useKeptDraft(`post:${workspaceId}`, body, setBody);
  const { list: members } = usePeople(workspaceId);
  const me = useMyId();
  const mentions = useMentionSuggest({ field, value: body, onChange: setBody, members, me });
  const emoji = useEmojiSuggest({ field, value: body, onChange: setBody });
  // People by @name and emoji by :name, on the one box.
  const mention = combineSuggest(mentions, emoji);
  /** A saved reply, put in where the caret is. */
  const putReply = usePutReply(field, body, setBody);

  useEffect(() => {
    if (!draft) return;
    // Added to what is already there, never in place of it.
    setBody((current) => (current.trim() ? `${current.trimEnd()}\n${draft.words}` : draft.words));
    const box = field.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    requestAnimationFrame(() => box.setSelectionRange(box.value.length, box.value.length));
  }, [draft]);
  const [photo, setPhoto] = useState<Blob | null>(null);
  // A poll's answers while one is being written, or null for none.
  const [answers, setAnswers] = useState<string[] | null>(null);
  // The photo as chosen, kept so editing again starts from it; set while editing.
  const [original, setOriginal] = useState<Blob | null>(null);
  const [editing, setEditing] = useState(false);
  // Where the last edit of this photo left off, so Edit carries on from it.
  const [editState, setEditState] = useState<EditorState | null>(null);
  /** A photo chosen or pasted goes into the editor before it is attached. */
  const choose = (image: Blob) => {
    setOriginal(image);
    setEditState(null);
    setEditing(true);
  };
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function post() {
    const words = body.trim();
    if (photo) {
      const { post: made } = await sendImage<{ post: Post }>(
        'POST',
        `/workspaces/${workspaceId}/posts/photo`,
        await uploadable(photo),
        crypto.randomUUID(),
      );
      if (words) {
        await call(contracts['posts.update'], {
          params: { workspaceId, postId: made.id },
          body: { body: words },
        });
      }
      return;
    }
    const options = (answers ?? []).map((answer) => answer.trim()).filter(Boolean);
    await call(contracts['posts.create'], {
      params: { workspaceId },
      body: answers ? { body: words, poll: { options } } : { body: words },
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || (!photo && !body.trim())) return;
    setBusy(true);
    setError(null);
    try {
      await post();
      setBody('');
      setPhoto(null);
      setOriginal(null);
      setAnswers(null);
      await queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('composer.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <label htmlFor={fieldId} className="sr-only">
        {t('composer.label')}
      </label>
      <textarea
        ref={field}
        id={fieldId}
        name="post"
        autoComplete="off"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          mention.track();
        }}
        onKeyDown={(event) => {
          if (mention.onKeyDown(event)) return;
          if (isSubmitKey(event.nativeEvent)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        onKeyUp={(event) => {
          if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
            mention.track();
          }
        }}
        onClick={mention.track}
        onBlur={() => requestAnimationFrame(mention.track)}
        aria-autocomplete="list"
        {...mention.field}
        onPaste={(event) => {
          const image = [...event.clipboardData.items]
            .find((item) => item.type.startsWith('image/'))
            ?.getAsFile();
          if (!image || editing) return;
          event.preventDefault();
          choose(image);
        }}
        maxLength={POST_MAX_LENGTH}
        rows={2}
        placeholder={t('composer.placeholder')}
        className="w-full resize-none bg-transparent text-sm text-content placeholder:text-faint focus:outline-none"
      />
      {mention.menu}
      {editing && original ? (
        <div className="mt-3">
          <PhotoEditor
            source={original}
            initial={editState ?? undefined}
            aspect={4 / 5}
            output={{ width: 1080, height: 1350 }}
            doneLabel={t('composer.useThis')}
            onDone={(edited, state) => {
              setPhoto(edited);
              setEditing(false);
              setEditState(state);
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : preview ? (
        <div className="relative mt-2 inline-block">
          {/* biome-ignore lint/performance/noImgElement: a local object URL, never fetched */}
          <img
            src={preview}
            alt={t('composer.photoAlt')}
            width={320}
            height={240}
            className="max-h-60 w-auto rounded-lg border border-line object-contain"
          />
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="absolute left-2 top-2 rounded-full border border-line bg-raised/90 px-2 py-0.5 text-xs text-content transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('composer.edit')}
          </button>
          <button
            type="button"
            onClick={() => {
              setPhoto(null);
              setOriginal(null);
            }}
            className="absolute right-2 top-2 rounded-full border border-line bg-raised/90 px-2 py-0.5 text-xs text-content transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('composer.remove')}
          </button>
        </div>
      ) : null}
      <input
        ref={fileInput}
        type="file"
        aria-label={t('composer.choosePictures')}
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) choose(file);
          e.target.value = '';
        }}
      />
      {answers ? <PollAnswers answers={answers} onChange={setAnswers} /> : null}
      {/* `[&>div]:flex`: Replies comes in its own box, which as a block would
          sit its button on a text line, lower than Photo and Poll. */}
      <div className="mt-3 flex items-center gap-1.5 border-t border-line/60 pt-3 [&>div]:flex">
        <button type="button" onClick={() => fileInput.current?.click()} className={FRAMED}>
          {t('composer.photo')}
        </button>
        <button
          type="button"
          aria-pressed={answers !== null}
          disabled={photo !== null || editing}
          onClick={() => setAnswers((now) => (now ? null : ['', '']))}
          className={`${FRAMED} aria-pressed:border-accent-soft/60 aria-pressed:text-content`}
        >
          {t('composer.poll')}
        </button>
        {onStory ? (
          <button
            type="button"
            onClick={onStory}
            aria-label={t('composer.storyLabel')}
            className={FRAMED}
          >
            {t('composer.story')}
          </button>
        ) : null}
        <ReplyPicker look="framed" onPick={putReply} />
        <div aria-live="polite" className="min-w-0 flex-1">
          {error ? <p className="text-xs text-danger-soft">{error}</p> : null}
        </div>
        <button
          type="submit"
          disabled={
            busy ||
            (!photo && !body.trim()) ||
            (answers !== null &&
              answers.filter((answer) => answer.trim()).length < POLL_OPTIONS_MIN)
          }
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {busy ? t('composer.posting') : t('composer.post')}
        </button>
      </div>
    </form>
  );
}

/** A poll's answers being written: two to start, up to four, each removable past two. */
function PollAnswers({
  answers,
  onChange,
}: {
  answers: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="mt-3 space-y-1.5">
      <legend className="mb-1.5 text-xs text-faint">{t('composer.pollHint')}</legend>
      {answers.map((answer, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: answers are positional while written
        <div key={index} className="flex gap-1.5">
          <input
            value={answer}
            maxLength={POLL_OPTION_MAX_LENGTH}
            onChange={(event) =>
              onChange(answers.map((old, at) => (at === index ? event.target.value : old)))
            }
            placeholder={t('composer.answer', { number: index + 1 })}
            aria-label={t('composer.answer', { number: index + 1 })}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content placeholder:text-faint focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          />
          {answers.length > POLL_OPTIONS_MIN ? (
            <button
              type="button"
              aria-label={t('composer.removeAnswer', { number: index + 1 })}
              onClick={() => onChange(answers.filter((_, at) => at !== index))}
              className="rounded-md px-2 text-xs text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('composer.remove')}
            </button>
          ) : null}
        </div>
      ))}
      {answers.length < POLL_OPTIONS_MAX ? (
        <button
          type="button"
          onClick={() => onChange([...answers, ''])}
          className="text-xs text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('composer.addAnswer')}
        </button>
      ) : null}
    </fieldset>
  );
}
