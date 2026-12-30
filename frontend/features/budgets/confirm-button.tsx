'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';

/** A button's words: what it shows, and its fuller name for a screen reader, which begins with them. */
type Words = { text: string; label: string };

/**
 * A button that asks first, in place, as Withdraw does on service hours:
 * the question, then a yes and a keep, focus moving to keep and back to
 * the button when kept, so nothing is lost by a slip of the finger.
 */
export function ConfirmButton({
  ask,
  question,
  yes,
  keep,
  busy,
  onConfirm,
}: {
  ask: Words;
  question: string;
  yes: Words;
  keep: Words;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (asking) keepRef.current?.focus();
    else if (answered.current) askRef.current?.focus();
  }, [asking]);
  if (asking) {
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-sm text-content">
        <span>{question}</span>
        <Button
          size="sm"
          className="min-h-6"
          disabled={busy}
          aria-label={yes.label}
          onClick={onConfirm}
        >
          {yes.text}
        </Button>
        <Button
          ref={keepRef}
          size="sm"
          variant="ghost"
          className="min-h-6"
          aria-label={keep.label}
          onClick={() => {
            answered.current = true;
            setAsking(false);
          }}
        >
          {keep.text}
        </Button>
      </span>
    );
  }
  return (
    <Button
      ref={askRef}
      size="sm"
      variant="ghost"
      className="min-h-6"
      disabled={busy}
      aria-label={ask.label}
      onClick={() => setAsking(true)}
    >
      {ask.text}
    </Button>
  );
}
