import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  AGENT_WITHHELD,
  agentCan,
  can,
  checkSurveyAnswers,
  mayReadResults,
  ratingTotals,
  type ServerEvent,
  SURVEY_MIN_ANSWERS_SHOWN,
  shuffled,
  surveyClosedAt,
  surveyMayRemind,
  surveyPastClosing,
  surveyProgress,
  surveyResults,
  surveyResultsShown,
} from '@robis/shared';
import { surveyCsv, surveyCsvName } from '@robis/web/features/surveys/survey-csv.ts';
import {
  answersOf,
  BOARD_SELF_EVALUATION,
  barShare,
  blankValues,
  bodyOf,
  firstUnanswered,
  formProblem,
  moved,
  surveyHref,
  templateValues,
} from '@robis/web/features/surveys/survey-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Surveys without a database: totals, the average and the three-answer
 * rule, the shuffle (checked by what it holds, never its order), checking
 * a person's answers, who reads results, the closing day, the CSV, the
 * ready-made board self-evaluation, the new survey form, and how a notice
 * and the trail read.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

describe('totals', () => {
  test('count each rating from 1 to 5 and give the average to one decimal', () => {
    expect(ratingTotals([5, 4, 2])).toEqual({ counts: [0, 1, 0, 1, 1], answers: 3, average: 3.7 });
    expect(ratingTotals([1, 1, 2])).toEqual({ counts: [2, 1, 0, 0, 0], answers: 3, average: 1.3 });
    expect(ratingTotals([3, 3, 4, 4])).toEqual({
      counts: [0, 0, 2, 2, 0],
      answers: 4,
      average: 3.5,
    });
  });

  test('have no average without answers, and leave out anything outside 1 to 5', () => {
    expect(ratingTotals([])).toEqual({ counts: [0, 0, 0, 0, 0], answers: 0, average: null });
    expect(ratingTotals([0, 6, 2.5, 5])).toEqual({
      counts: [0, 0, 0, 0, 1],
      answers: 1,
      average: 5,
    });
  });
});

const QUESTIONS = [
  { id: 'q1', kind: 'rating' as const },
  { id: 'q2', kind: 'text' as const },
];

describe('the three-answer rule', () => {
  test('is three', () => {
    expect(SURVEY_MIN_ANSWERS_SHOWN).toBe(3);
    expect(surveyResultsShown(2)).toBe(false);
    expect(surveyResultsShown(3)).toBe(true);
  });

  test('says only how many answered while fewer than three have', () => {
    const answers = [
      { questionId: 'q1', rating: 5, text: null },
      { questionId: 'q1', rating: 1, text: null },
      { questionId: 'q2', rating: null, text: 'Ana here' },
    ];
    expect(surveyResults(QUESTIONS, answers, 2)).toEqual({ answered: 2, questions: null });
  });

  test('then shows each rating question’s totals and written answers from three', () => {
    const answers = [
      { questionId: 'q1', rating: 5, text: null },
      { questionId: 'q1', rating: 4, text: null },
      { questionId: 'q1', rating: 4, text: null },
      { questionId: 'q2', rating: null, text: 'More strategy' },
      { questionId: 'q2', rating: null, text: 'Fewer reports' },
      { questionId: 'q2', rating: null, text: 'Shorter papers' },
    ];
    const results = surveyResults(QUESTIONS, answers, 3);
    expect(results.questions?.[0]).toEqual({
      questionId: 'q1',
      kind: 'rating',
      answers: 3,
      shown: true,
      totals: { counts: [0, 0, 0, 2, 1], answers: 3, average: 4.3 },
    });
    const texts = results.questions?.[1];
    expect(texts?.shown && texts.kind === 'text' ? new Set(texts.texts) : null).toEqual(
      new Set(['More strategy', 'Fewer reports', 'Shorter papers']),
    );
  });

  test('keeps a question fewer than three answered to its count', () => {
    const answers = [
      { questionId: 'q1', rating: 3, text: null },
      { questionId: 'q1', rating: 3, text: null },
      { questionId: 'q1', rating: 3, text: null },
      { questionId: 'q2', rating: null, text: 'Only me' },
      { questionId: 'q2', rating: null, text: 'And me' },
    ];
    expect(surveyResults(QUESTIONS, answers, 3).questions?.[1]).toEqual({
      questionId: 'q2',
      kind: 'text',
      answers: 2,
      shown: false,
    });
  });
});

describe('shuffling', () => {
  test('keeps every item once and leaves the list it was given alone', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let round = 0; round < 50; round += 1) {
      const out = shuffled(list);
      expect(out).toHaveLength(list.length);
      expect(new Set(out)).toEqual(new Set(list));
    }
    expect(list).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  test('handles none, one, and repeated items', () => {
    expect(shuffled([])).toEqual([]);
    expect(shuffled(['x'])).toEqual(['x']);
    expect(shuffled([2, 2, 3]).sort()).toEqual([2, 2, 3]);
  });
});

const RULES = [
  { id: 'q1', kind: 'rating' as const, prompt: 'Papers on time', required: true },
  { id: 'q2', kind: 'text' as const, prompt: 'More of?', required: false },
];

describe('checking answers', () => {
  test('makes rows with the question’s kind, and nothing of who sent them', () => {
    const checked = checkSurveyAnswers(RULES, [
      { questionId: 'q1', rating: 4 },
      { questionId: 'q2', text: 'Strategy' },
    ]);
    expect(checked).toEqual({
      ok: true,
      rows: [
        { questionId: 'q1', kind: 'rating', rating: 4, text: null },
        { questionId: 'q2', kind: 'text', rating: null, text: 'Strategy' },
      ],
    });
  });

  test('lets an optional question go unanswered', () => {
    expect(checkSurveyAnswers(RULES, [{ questionId: 'q1', rating: 2 }]).ok).toBe(true);
  });

  test.each([
    [
      'a required question left out',
      [{ questionId: 'q2', text: 'x' }],
      'Question 1 needs an answer',
    ],
    [
      'words for a rating',
      [{ questionId: 'q1', text: 'x' }],
      'Question 1 takes a rating from 1 to 5',
    ],
    [
      'a rating for words',
      [
        { questionId: 'q1', rating: 3 },
        { questionId: 'q2', rating: 3 },
      ],
      'Question 2 takes a written answer',
    ],
    [
      'a question not on the survey',
      [{ questionId: 'q9', rating: 3 }],
      'Answer only this survey’s questions',
    ],
    [
      'a question twice',
      [
        { questionId: 'q1', rating: 3 },
        { questionId: 'q1', rating: 4 },
      ],
      'Answer each question once',
    ],
  ])('refuses %s', (_name, sent, message) => {
    expect(checkSurveyAnswers(RULES, sent)).toEqual({ ok: false, message });
  });
});

describe('who reads results', () => {
  test.each([
    [true, false, 'open', false],
    [true, true, 'open', false],
    [true, false, 'closed', true],
    [false, true, 'open', false],
    [false, true, 'closed', true],
    [false, false, 'closed', false],
  ] as const)('manages %p, asked %p, %s: %p', (manages, asked, state, reads) => {
    expect(mayReadResults({ manages, asked, state })).toBe(reads);
  });

  test('owners and admins manage surveys; members answer; guests and agents take no part', () => {
    expect(can('OWNER', 'survey:manage')).toBe(true);
    expect(can('ADMIN', 'survey:manage')).toBe(true);
    expect(can('MEMBER', 'survey:manage')).toBe(false);
    expect(can('MEMBER', 'survey:answer')).toBe(true);
    expect(can('GUEST', 'survey:answer')).toBe(false);
    expect(AGENT_WITHHELD).toContain('survey:answer');
    expect(AGENT_WITHHELD).toContain('survey:manage');
    expect(agentCan('MEMBER', 'survey:answer')).toBe(false);
  });
});

describe('the closing day', () => {
  test('is open through the day itself and closes from the next', () => {
    expect(surveyPastClosing('2027-01-31', '2027-01-31')).toBe(false);
    expect(surveyPastClosing('2027-01-31', '2027-02-01')).toBe(true);
    expect(surveyClosedAt('2027-01-31').toISOString()).toBe('2027-02-01T00:00:00.000Z');
    expect(surveyClosedAt('2028-02-28').toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });

  test('a reminder may go once a day', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    expect(surveyMayRemind(null, now)).toBe(true);
    expect(surveyMayRemind(new Date(now.getTime() - DAY_MS + 1), now)).toBe(false);
    expect(surveyMayRemind(new Date(now.getTime() - DAY_MS).toISOString(), now)).toBe(true);
  });

  test('progress counts who answered of those counted', () => {
    expect(
      surveyProgress([{ answeredOn: '2027-01-02' }, { answeredOn: null }, { answeredOn: null }]),
    ).toEqual({ answered: 1, total: 3 });
  });
});

describe('the CSV', () => {
  const questions = [
    { id: 'q1', kind: 'rating' as const, prompt: '=HYPERLINK("x")' },
    { id: 'q2', kind: 'text' as const, prompt: 'More of, please?' },
    { id: 'q3', kind: 'rating' as const, prompt: 'Few answered' },
  ];
  const results = [
    {
      questionId: 'q1',
      answers: 3,
      shown: true,
      totals: { counts: [0, 1, 0, 1, 1], average: 3.7 },
    },
    { questionId: 'q2', answers: 3, shown: true, texts: ['Kept off the file'] },
    { questionId: 'q3', answers: 2, shown: false },
  ];

  test('holds the totals a row a question, with formulas kept as text and no written words', () => {
    const csv = surveyCsv(questions, results, 'en');
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Question,Kind,Answers,1,2,3,4,5,Average');
    expect(lines[1]).toBe('"\'=HYPERLINK(""x"")",Rating from 1 to 5,3,0,1,0,1,1,3.7');
    expect(lines[2]).toBe('"More of, please?",Written answer,3,,,,,,');
    expect(lines[3]).toBe('Few answered,Rating from 1 to 5,2,,,,,,');
    expect(lines[4]).toBe('');
    expect(csv).not.toContain('Kept off the file');
    expect(surveyCsvName('2026-12-31')).toBe('survey-2026-12-31.csv');
  });

  test('speaks the reader’s language', () => {
    const [header] = surveyCsv([], [], 'es').split('\r\n');
    expect(header).toBe('Pregunta,Tipo,Respuestas,1,2,3,4,5,Media');
  });
});

const DASHES = new RegExp(`[${String.fromCodePoint(0x2013, 0x2014)}]`);

describe('the board self-evaluation', () => {
  test('has eight statements to rate, all required, then two optional written questions', () => {
    const kinds = BOARD_SELF_EVALUATION.questions.map((q) => `${q.kind}:${q.required}`);
    expect(kinds).toEqual([...Array(8).fill('rating:true'), 'text:false', 'text:false']);
    expect(translate('en', BOARD_SELF_EVALUATION.questions[8]!.prompt)).toBe(
      'What should the board do more of?',
    );
    expect(translate('en', BOARD_SELF_EVALUATION.questions[9]!.prompt)).toBe(
      'What should the board do less of?',
    );
  });

  test.each(['en', 'es'] as const)(
    'reads in %s, briefly, with no dashes or straight apostrophes',
    (locale) => {
      const keys = [
        BOARD_SELF_EVALUATION.title,
        BOARD_SELF_EVALUATION.intro,
        ...BOARD_SELF_EVALUATION.questions.map((q) => q.prompt),
      ];
      const words = keys.map((key) => translate(locale, key));
      expect(new Set(words).size).toBe(keys.length);
      for (const [i, text] of words.entries()) {
        expect(text).not.toBe(keys[i]);
        expect(text.length).toBeLessThanOrEqual(i === 1 ? 2000 : 300);
        expect(text).not.toMatch(DASHES);
        expect(text).not.toContain("'");
      }
      expect(translate('es', BOARD_SELF_EVALUATION.title)).not.toBe(
        translate('en', BOARD_SELF_EVALUATION.title),
      );
    },
  );
});

describe('the new survey form', () => {
  const say = (key: Parameters<typeof translate>[1]) => translate('en', key);

  test('the template keeps who is asked and the closing day', () => {
    const start = { ...blankValues('2027-01-31'), audience: 'voting_seats' as const };
    const filled = templateValues(start, say);
    expect(filled.title).toBe('Board self-evaluation');
    expect(filled.audience).toBe('voting_seats');
    expect(filled.closesOn).toBe('2027-01-31');
    expect(filled.questions).toHaveLength(10);
    expect(new Set(filled.questions.map((q) => q.key)).size).toBe(10);
  });

  test('moves a question up or down, and nowhere past either end', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moved(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  test('says what is missing first, and sends chosen people only when chosen', () => {
    const blank = blankValues('2027-01-31');
    expect(formProblem(blank)).toBe('title');
    const titled = { ...blank, title: 'Pulse' };
    expect(formProblem(titled)).toBe('prompt');
    const asked = {
      ...titled,
      questions: [{ ...titled.questions[0]!, prompt: 'Happy?' }],
      audience: 'chosen' as const,
    };
    expect(formProblem(asked)).toBe('people');
    const ready = { ...asked, chosen: new Set(['u1']) };
    expect(formProblem(ready)).toBeNull();
    expect(formProblem({ ...ready, questions: [] })).toBe('questions');
    expect(formProblem({ ...ready, closesOn: '' })).toBe('day');
    expect(bodyOf(ready)).toEqual({
      title: 'Pulse',
      intro: null,
      audience: 'chosen',
      userIds: ['u1'],
      closesOn: '2027-01-31',
      questions: [{ kind: 'rating', prompt: 'Happy?', required: true }],
    });
    expect(bodyOf({ ...ready, audience: 'everyone' }).userIds).toEqual([]);
  });
});

describe('the answer form', () => {
  const asked = [
    { id: 'q1', kind: 'rating' as const, required: true },
    { id: 'q2', kind: 'text' as const, required: true },
    { id: 'q3', kind: 'text' as const, required: false },
  ];

  test('names the first required question unanswered, blank words counting as none', () => {
    expect(firstUnanswered(asked, {})).toBe(1);
    expect(firstUnanswered(asked, { q1: 4, q2: '  ' })).toBe(2);
    expect(firstUnanswered(asked, { q1: 4, q2: 'Yes' })).toBeNull();
  });

  test('sends only what was answered', () => {
    expect(answersOf(asked, { q1: 4, q2: 'Yes', q3: ' ' })).toEqual([
      { questionId: 'q1', rating: 4 },
      { questionId: 'q2', text: 'Yes' },
    ]);
  });

  test('a bar is a share of the most given, never longer than the row', () => {
    expect(barShare(2, [0, 2, 1, 0, 0])).toBe(100);
    expect(barShare(1, [0, 2, 1, 0, 0])).toBe(50);
    expect(barShare(0, [0, 0, 0, 0, 0])).toBe(0);
  });
});

describe('how it reads', () => {
  const notice = (change: string) => ({
    kind: 'survey',
    workspaceId: 'w1',
    actorName: 'Olive',
    payload: { surveyId: 's1', title: 'Board self-evaluation', change },
  });

  test.each([
    [
      'survey_open',
      'asked you to answer the survey',
      'Olive asked you to answer the survey Board self-evaluation',
    ],
    [
      'survey_reminder',
      'reminded you to answer the survey',
      'Olive reminded you to answer the survey Board self-evaluation',
    ],
  ])('%s: the inbox and the email say so, and lead to the survey', (change, did, line) => {
    expect(describeNotification(notice(change))).toMatchObject({
      actor: 'Olive',
      did,
      subject: 'Board self-evaluation',
    });
    expect(notificationHref(notice(change))).toBe(surveyHref('w1', 's1'));
    const mail = {
      kind: 'survey',
      actor: 'Olive',
      title: 'Board self-evaluation',
      change,
      link: 'x',
    };
    expect(notificationLine(mail)).toBe(line);
    expect(notificationLine(mail, 'es')).toContain('encuesta');
  });

  test('the trail names the survey, and open pages read surveys and Your day again', () => {
    expect(describeEvent('survey.created', { title: 'Pulse' })).toBe('opened the survey Pulse');
    expect(describeEvent('survey.closed', {})).toBe('closed the survey');
    const changed: ServerEvent = { type: 'surveys.changed', workspaceId: 'w1', actorId: null };
    expect(staleKeys(changed)).toEqual([['surveys', 'w1'], ['my-surveys']]);
  });
});
