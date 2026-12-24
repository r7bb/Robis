import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEMO_DESCRIPTION_MAX,
  DEMO_TITLE_MAX,
  PUBLIC_SAMPLE_ISSUES,
  type PublicPlan,
} from '@robis/shared';
import {
  boardOf,
  EXAMPLE_TITLES,
  HOW_OFTEN_RIGHT,
  percentOf,
  sampleByBoard,
  scoreText,
  similarAnnouncement,
  titleProblem,
} from '@robis/web/features/landing/catch-the-duplicate-model.ts';
import { demoFailure, ML_README, RESTING } from '@robis/web/features/landing/demo-request.ts';
import {
  barPlace,
  criticalTitles,
  descriptionProblem,
  EXAMPLE_DESCRIPTIONS,
  featureLine,
  finishLine,
  planAnnouncement,
  planLanes,
  waitTitles,
} from '@robis/web/features/landing/plan-a-project-model.ts';
import { ApiError } from '@robis/web/lib/api.ts';

/**
 * The landing page's two model demos: the words and sums they show. How
 * they look is checked in a browser; what is checked here is that every
 * figure comes from the ML README, that the states read right, and that
 * nothing on them claims more than the models do.
 */

const LANDING = join(import.meta.dir, '../frontend/features/landing');
const README = readFileSync(join(import.meta.dir, '../robis-ml/README.md'), 'utf8');

const PLAN: PublicPlan = {
  app: 'recipe sharing',
  platform: 'web',
  platformLabel: 'Web app',
  features: [
    { id: 'accounts', label: 'Accounts and sign-in', score: 0.99, included: true, source: 'model' },
    { id: 'search', label: 'Search', score: 0.98, included: true, source: 'model' },
    { id: 'payments', label: 'Payments', score: 0.08, included: false, source: 'model' },
  ],
  questions: [{ id: 'payments', text: 'Will people pay in the app?', score: 0.4 }],
  tasks: [
    {
      key: 'design-screens',
      title: 'Design the screens',
      role: 'design',
      days: 1.5,
      waitsFor: [],
      start: 0,
      end: 1.5,
      critical: true,
    },
    {
      key: 'core-ui',
      title: 'Build the main screen',
      role: 'frontend',
      days: 3,
      waitsFor: [
        { key: 'design-screens', reason: 'needs-design', because: 'builds the designs' },
        { key: 'gone', reason: 'x', because: 'not in the plan' },
      ],
      start: 1.5,
      end: 4.5,
      critical: true,
    },
    {
      key: 'setup-backend',
      title: 'Set up the backend',
      role: 'backend',
      days: 0.5,
      waitsFor: [],
      start: 0,
      end: 0.5,
      critical: false,
    },
  ],
  criticalPath: ['design-screens', 'core-ui'],
  finishDay: 4.5,
};

describe('catch the duplicate', () => {
  test('quotes only figures the ML README gives, for both models', () => {
    expect(HOW_OFTEN_RIGHT.embeddings).toContain('23 of the 26');
    expect(HOW_OFTEN_RIGHT.embeddings).toContain('23 of 35');
    expect(README).toContain('23/26');
    expect(README).toContain('23/35');
    expect(HOW_OFTEN_RIGHT.words).toContain('12 of the 18');
    expect(HOW_OFTEN_RIGHT.words).toContain('12 of 35');
    expect(README).toContain('12/18');
    expect(README).toContain('12/35');
    expect(ML_README).toBe('https://github.com/r7bb/Robis/blob/main/robis-ml/README.md');
  });

  test('every example fits the box', () => {
    for (const title of EXAMPLE_TITLES) {
      expect(title.length).toBeLessThanOrEqual(DEMO_TITLE_MAX);
      expect(titleProblem(title)).toBeNull();
    }
    expect(titleProblem('   ')).toContain('Type an issue title');
    expect(titleProblem('x'.repeat(DEMO_TITLE_MAX + 1))).toContain(`${DEMO_TITLE_MAX}`);
  });

  test('the announcement names each match and the bar, or says there is none', () => {
    const found = similarAnnouncement({
      similar: [{ id: 'sample-16', title: 'Rate limit the auth endpoints', score: 0.692 }],
      threshold: 0.55,
      model: 'embeddings',
      sampleSize: 19,
    });
    expect(found).toBe(
      '1 possible duplicate: Rate limit the auth endpoints, score 0.69. Only scores of 0.55 or more are shown.',
    );
    const none = similarAnnouncement({
      similar: [],
      threshold: 0.4,
      model: 'words',
      sampleSize: 19,
    });
    expect(none).toBe(
      'No possible duplicate among the 19 sample issues. Only scores of 0.40 or more are shown.',
    );
    expect(scoreText(0.5)).toBe('0.50');
  });

  test('the sample reads board by board, every issue once', () => {
    const boards = sampleByBoard();
    expect(boards.map((b) => b.board)).toEqual(['Website relaunch', 'Engineering']);
    expect(boards.flatMap((b) => b.issues)).toEqual([...PUBLIC_SAMPLE_ISSUES]);
    expect(boardOf('sample-01')).toBe('Website relaunch');
    expect(boardOf('nope')).toBeNull();
    expect(percentOf(0.555)).toBe('55.5%');
    expect(percentOf(1.4)).toBe('100%');
  });
});

describe('plan a project', () => {
  test('lanes keep the planner’s order and drop an empty kind of work', () => {
    const lanes = planLanes(PLAN);
    expect(lanes.map((lane) => lane.label)).toEqual(['Design', 'Front end', 'Back end']);
    expect(lanes[1]?.tasks.map((t) => t.key)).toEqual(['core-ui']);
  });

  test('waits and the critical path read as titles, skipping unknown keys', () => {
    expect(waitTitles(PLAN, PLAN.tasks[1]!)).toEqual(['Design the screens']);
    expect(criticalTitles(PLAN).map((step) => step.title)).toEqual([
      'Design the screens',
      'Build the main screen',
    ]);
  });

  test('says what it settled on and how long, without promising a date', () => {
    expect(featureLine(PLAN)).toBe(
      'Web app for recipe sharing, with accounts and sign-in and search.',
    );
    expect(finishLine(PLAN)).toContain('About 4.5 days of work end to end, if every task');
    expect(planAnnouncement(PLAN)).toBe(
      'A draft of 3 tasks, about 4.5 days end to end. The longest chain has 2 tasks. It would ask 1 question first.',
    );
  });

  test('bars sit inside the span, and a short task stays visible', () => {
    expect(barPlace(PLAN, PLAN.tasks[1]!)).toEqual({ left: '33.3%', width: '66.7%' });
    expect(barPlace(PLAN, { ...PLAN.tasks[2]!, end: 0 }).width).toBe('1.5%');
    expect(barPlace({ ...PLAN, finishDay: 0 }, PLAN.tasks[0]!).left).toBe('0%');
  });

  test('every example fits the box', () => {
    for (const description of EXAMPLE_DESCRIPTIONS) {
      expect(descriptionProblem(description)).toBeNull();
    }
    expect(descriptionProblem('')).toContain('Describe the project');
    expect(descriptionProblem('a'.repeat(DEMO_DESCRIPTION_MAX + 1))).toContain(
      `${DEMO_DESCRIPTION_MAX}`,
    );
  });
});

describe('when a try fails', () => {
  test('a resting model, a busy minute, a refusal and no network each say what to do', () => {
    expect(demoFailure(new ApiError(503, 'model_resting', 'x'), 'r')).toEqual({
      kind: 'resting',
      message: RESTING,
    });
    expect(demoFailure(new ApiError(429, 'rate_limited', 'x'), 'r').kind).toBe('busy');
    expect(demoFailure(new ApiError(400, 'validation_failed', 'x'), 'Shorter')).toEqual({
      kind: 'refused',
      message: 'Shorter',
    });
    expect(demoFailure(new TypeError('fetch failed'), 'r').kind).toBe('offline');
  });
});

describe('the demos’ own pages', () => {
  const files = ['catch-the-duplicate.tsx', 'plan-a-project.tsx'].map((name) =>
    readFileSync(join(LANDING, name), 'utf8'),
  );

  const style = readFileSync(join(LANDING, 'model-demos.css'), 'utf8');
  const parts = readFileSync(join(LANDING, 'model-demo-parts.tsx'), 'utf8');

  test('are honest, announce results, take Phosphor icons only and honour reduced motion', () => {
    expect(parts).toContain('ML_README');
    expect(parts).toContain('motion-reduce:animate-none');
    expect(style).toMatch(/@media \(prefers-reduced-motion: no-preference\)/);
    for (const source of [...files, parts]) {
      expect(source).not.toMatch(/from 'lucide|<svg/);
      expect(source).not.toMatch(/[\u2013\u2014]/);
      expect(source).not.toMatch(/\b(blue|indigo)-\d/);
    }
    for (const source of files) {
      // Each says, in plain words, that it only suggests and a person decides.
      expect(source).toMatch(/only suggests, and you decide|a first draft for you to change/i);
      expect(source).toContain('ModelNote');
      expect(source).toContain("import './model-demos.css'");
      expect(source).toContain('aria-live="polite"');
    }
  });
});
