import type { CheckinAnswer, CheckinCounts, Locale } from '@robis/shared';

/**
 * Rater practice, with no React: three made-up teammates to rate on the
 * check in question before a first real round, each followed by an
 * example spread of answers and a line on what to look for. The people,
 * their stories and the spreads are written by Robis to show a typical
 * spread; they are not real people or real ratings, and the page says so.
 * Practice answers live only in the run on screen: never sent, never kept.
 */

const PRACTICE_IDS = ['carrying', 'quiet', 'missed'] as const;
export type PracticeId = (typeof PRACTICE_IDS)[number];

/** How many answers each example spread adds up to. */
export const PRACTICE_SAMPLE_SIZE = 20;

export type PracticeTeammate = {
  id: PracticeId;
  /** A made-up name, never a real one. */
  name: string;
  /** Two or three sentences on what they did this stretch. */
  about: string;
  /** One line on what to look for, shown after rating them. */
  lookFor: string;
  /** The example spread of answers, adding up to `PRACTICE_SAMPLE_SIZE`. */
  sample: CheckinCounts;
};

type Words = Pick<PracticeTeammate, 'name' | 'about' | 'lookFor'>;

/** The spreads are the same in every language. */
const SAMPLES: Record<PracticeId, CheckinCounts> = {
  carrying: { yes: 16, partly: 4, no: 0 },
  quiet: { yes: 14, partly: 5, no: 1 },
  missed: { yes: 1, partly: 12, no: 7 },
};

const WORDS: Record<Locale, Record<PracticeId, Words>> = {
  en: {
    carrying: {
      name: 'Teammate A',
      about:
        'Teammate A agreed to build the sign up form and also finished three other tasks, two of them left half done by others. They ran the planning meeting and answered most questions in the team chat. Two pieces of their work went in without anyone checking them.',
      lookFor:
        'How much they did is not the question: ask whether they did what they agreed, and use the note for the rest, such as work going in unchecked.',
    },
    quiet: {
      name: 'Teammate B',
      about:
        'Teammate B said very little in meetings and rarely wrote in the team chat. They agreed to write the data import and its tests, and both were ready two days before the deadline. When someone asked them something directly, they answered the same day.',
      lookFor:
        'Quiet is not the same as absent: rate the work they agreed to do, not how often you heard from them.',
    },
    missed: {
      name: 'Teammate C',
      about:
        'Teammate C missed two of the three meetings this stretch and told the team only after the second. They agreed to draft the report’s method section, and a first draft arrived on the last day at about half the length agreed. They apologised and said another deadline had taken their week.',
      lookFor:
        'Partly is for work started but not finished as agreed. A reason for missing something is worth a note, but it does not change what was done.',
    },
  },
  es: {
    carrying: {
      name: 'Integrante A',
      about:
        'Integrante A se comprometió a hacer el formulario de registro y terminó además otras tres tareas, dos de ellas que otras personas habían dejado a medias. Dirigió la reunión de planificación y respondió a la mayoría de las preguntas en el chat del equipo. Dos partes de su trabajo entraron sin que nadie las revisara.',
      lookFor:
        'La pregunta no es cuánto hizo, sino si hizo lo que acordó; usa la nota para lo demás, como el trabajo que entró sin revisar.',
    },
    quiet: {
      name: 'Integrante B',
      about:
        'Integrante B habló muy poco en las reuniones y casi nunca escribió en el chat del equipo. Se comprometió a hacer la importación de datos y sus pruebas, y ambas estaban listas dos días antes de la fecha límite. Cuando alguien le preguntaba algo directamente, respondía el mismo día.',
      lookFor:
        'Hablar poco no es lo mismo que no estar: valora el trabajo que acordó hacer, no cuánto supiste de esa persona.',
    },
    missed: {
      name: 'Integrante C',
      about:
        'Integrante C faltó a dos de las tres reuniones de este periodo y solo avisó al equipo después de la segunda. Se comprometió a redactar la sección de método del informe, y el primer borrador llegó el último día con la mitad de la extensión acordada. Pidió disculpas y dijo que otra entrega le había ocupado la semana.',
      lookFor:
        'En parte sirve para el trabajo empezado pero no terminado como se acordó. Un motivo para faltar merece una nota, pero no cambia lo que se hizo.',
    },
  },
};

/** The three made-up teammates, in the reader's language, in the order they are rated. */
export function practiceTeammates(locale: Locale): PracticeTeammate[] {
  return PRACTICE_IDS.map((id) => ({ id, ...WORDS[locale][id], sample: SAMPLES[id] }));
}

/** How many in the example spread chose the answer you chose. */
export function sameAsYou(sample: CheckinCounts, answer: CheckinAnswer): number {
  return sample[answer];
}

/** A practice run on screen: the answers given so far, and nothing else. */
export type PracticeState = { answers: Readonly<Partial<Record<PracticeId, CheckinAnswer>>> };

export const START_PRACTICE: PracticeState = { answers: {} };

/** The run with one made-up teammate rated, as a new state. */
export function practiceAnswer(
  state: PracticeState,
  id: PracticeId,
  answer: CheckinAnswer,
): PracticeState {
  return { answers: { ...state.answers, [id]: answer } };
}

/** Whether every made-up teammate has been rated. */
export function isPracticeDone(state: PracticeState): boolean {
  return PRACTICE_IDS.every((id) => state.answers[id] !== undefined);
}
