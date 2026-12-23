import type { CSSProperties } from 'react';
import { tintAt } from '../../lib/tints.ts';
import { CHAPTER_BG, CHAPTER_FRAME } from './chapter-frame.ts';
import './pulled-away.css';

/**
 * The small questions that pull a team off its work, and where Robis keeps
 * each answer.
 *
 * One pinned chapter told in three beats as the reader scrolls: the
 * questions arrive scattered and out of focus, gather into one tidy cluster,
 * then turn over one by one into the answer Robis keeps on the work itself,
 * each taking its own colour from the colour family as it is answered.
 * The motion carries the argument (scattered, then gathered, then answered),
 * so it is the content, not decoration.
 *
 * All of it is CSS scroll-driven animation (see `pulled-away.css`): no
 * script runs while the page scrolls. Without `animation-timeline`, or with
 * reduced motion, the chapter is an ordinary section showing every question
 * with its answer under it, which is the same content with nothing hidden.
 *
 * Every answer names something the app really does, so the list doubles as
 * a short, honest tour.
 */

type Question = {
  ask: string;
  answer: string;
  /** Where the question starts before it gathers, as viewport units. */
  from: readonly [x: number, y: number, turn: number];
};

const QUESTIONS: readonly Question[] = [
  { ask: 'Who moved my card?', answer: 'Every issue keeps its history', from: [-30, -26, -9] },
  { ask: 'Did that save?', answer: 'Offline changes wait, then send', from: [18, -32, 7] },
  { ask: 'Is anyone on this?', answer: 'The assignee is on the card', from: [34, -12, -5] },
  { ask: 'What is it waiting on?', answer: 'Blocked by, linked on the issue', from: [-40, 4, 6] },
  { ask: 'When is this due?', answer: 'Due dates send a reminder', from: [26, 14, -8] },
  { ask: 'Where did we decide that?', answer: 'Threads in Spaces, searchable', from: [-22, 30, 4] },
  { ask: 'Who is away this week?', answer: 'Time off shows on People', from: [40, 30, 9] },
  { ask: 'Which version is current?', answer: 'One live document, no copies', from: [-8, -40, -4] },
  { ask: 'Which call was that in?', answer: 'The calendar keeps the link', from: [8, 38, -6] },
];

export function PulledAway() {
  return (
    <section data-pulled="" aria-labelledby="pulled-title" className={CHAPTER_BG}>
      <div data-pulled-stage="">
        <div className={`${CHAPTER_FRAME} w-full`}>
          <div className="grid items-center gap-[clamp(2rem,5vw,5rem)] border-t border-white/10 py-[clamp(4.5rem,12vh,9rem)] lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2
                id="pulled-title"
                data-pulled-title=""
                className="text-balance text-[clamp(2.25rem,4.6vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.04em] text-content"
              >
                Small questions pull you off the work
              </h2>
              <p
                data-pulled-note=""
                className="mt-5 max-w-[40ch] text-pretty text-[clamp(1.02rem,1.3vw,1.2rem)] leading-relaxed text-muted"
              >
                Robis keeps each answer on the work it belongs to, so none of them needs another
                tab.
              </p>
            </div>

            <ul data-pulled-chips="" data-tints="bright" className="lg:col-span-7">
              {QUESTIONS.map(({ ask, answer, from: [x, y, turn] }, index) => (
                <li
                  key={ask}
                  data-chip=""
                  style={
                    {
                      '--x': `${x}vw`,
                      '--y': `${y}vh`,
                      '--turn': `${turn}deg`,
                      '--i': index,
                      '--tint': `var(--tint-${tintAt(index)})`,
                      '--ink': `var(--tint-${tintAt(index)}-ink)`,
                    } as CSSProperties
                  }
                >
                  <span data-ask="">{ask}</span>
                  <span data-answer="">{answer}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
