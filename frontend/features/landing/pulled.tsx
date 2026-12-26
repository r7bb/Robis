'use client';

import { type CSSProperties, type RefObject, useRef } from 'react';
import './pulled.css';
import { QUESTIONS } from './story-copy.ts';
import { useBubbles } from './use-bubbles.ts';
import { usePlayOnce } from './use-scroll.ts';

/**
 * The dark chapter: the page goes dark as it arrives, and then it plays like
 * a clip, by time rather than by scroll: the first half of the sentence, the
 * questions a team asks all day dropping in one after another, the end of
 * the sentence once they have landed, and a lime glow running across them
 * once. With room, a short scroll on opens a circle from the middle onto
 * the lime chapter, which shows through it. The cue is the marker that
 * starts the clip (`pulled.css` places it).
 *
 * The questions are toys too, for a mouse or a pen: one lights up and leans
 * toward the pointer, and any can be dragged somewhere else (`useBubbles`).
 *
 * The heading is one sentence for assistive technology; on screen its two
 * halves sit at opposite corners with the questions between them. Without
 * scroll-driven animation, with reduced motion, or on a small screen, it is
 * a plain dark section with everything showing (`pulled.css`).
 */
export function Pulled({ stageRef }: { stageRef?: RefObject<HTMLDivElement | null> }) {
  const cue = useRef<HTMLSpanElement>(null);
  const body = usePlayOnce<HTMLDivElement>(cue);
  const questions = useRef<HTMLUListElement>(null);
  useBubbles(questions);
  return (
    <section data-pulled="" aria-labelledby="pulled-title">
      <span ref={cue} data-pulled-cue="" aria-hidden="true" />
      <div ref={stageRef} data-pulled-stage="">
        <div data-pulled-dark="" aria-hidden="true">
          <span data-blob="" className="bg-tint-coral" />
          <span data-blob="" className="bg-tint-sky" />
          <span data-blob="" className="bg-tint-lime" />
          <span data-blob="" className="bg-tint-lilac" />
        </div>

        <h2 id="pulled-title" className="sr-only">
          So much of the day goes on finding things out, instead of on the work that matters.
        </h2>

        <div ref={body} data-pulled-body="">
          <p data-pulled-first="" aria-hidden="true">
            So much of the day goes on finding things out
          </p>

          <ul ref={questions} data-questions="" aria-label="Questions a team asks all day">
            {QUESTIONS.map((question, index) => (
              <li
                key={question}
                data-question=""
                style={
                  { '--q': index, '--tilt': `${index % 2 === 0 ? -2 : 2.5}deg` } as CSSProperties
                }
              >
                <span data-question-pill="">{question}</span>
              </li>
            ))}
          </ul>

          <p data-pulled-last="" aria-hidden="true">
            instead of on the work that matters.
          </p>
        </div>
      </div>
    </section>
  );
}
