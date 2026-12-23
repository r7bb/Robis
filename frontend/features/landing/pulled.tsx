'use client';

import type { CSSProperties, RefObject } from 'react';
import './pulled.css';
import { QUESTIONS } from './story-copy.ts';
import { usePlayOnce } from './use-scroll.ts';

/**
 * The dark chapter: the page goes dark as it arrives and the questions a
 * team asks all day play in by themselves, one after another, like a clip.
 * Scrolling on then carries a lime glow from question to question, each
 * lifting as it is lit, and at the end a lime circle opens from the middle
 * into the next chapter, which starts lime.
 *
 * The heading is one sentence for assistive technology; on screen its two
 * halves sit at opposite corners with the questions between them. Without
 * scroll-driven animation, with reduced motion, or on a small screen, it is
 * a plain dark section with everything showing (`pulled.css`).
 */
export function Pulled({ stageRef }: { stageRef?: RefObject<HTMLDivElement | null> }) {
  const questions = usePlayOnce<HTMLUListElement>();
  return (
    <section data-pulled="" aria-labelledby="pulled-title">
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

        <div data-pulled-body="">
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

        <div data-pulled-wipe="" aria-hidden="true" data-tints="bright" className="bg-tint-lime" />
      </div>
    </section>
  );
}
