import { describe, expect, test } from 'bun:test';
import {
  boardOf,
  contracts,
  type ServerEvent,
  SKILL_NAME_MAX,
  type SkillLevel,
  sameSkillName,
  skillCover,
  thinCover,
} from '@robis/shared';
import {
  coverAmong,
  coverWords,
  levelWords,
  peopleShown,
  ratingOf,
  templateSkills,
  withMyRating,
} from '@robis/web/features/skills/skills-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The skills matrix without a database: cover counted from ratings, whom
 * it is judged against, the filter, the reader's own rating set at once,
 * the board template in both languages, the checks the contract makes,
 * the trail's phrases, realtime, the tab and the copy.
 */

const ana = { votingSeat: true, ratings: [{ skillId: 'risk', level: 2 as const }] };
const ben = { votingSeat: false, ratings: [{ skillId: 'risk', level: 1 as const }] };
const cy = {
  votingSeat: true,
  ratings: [
    { skillId: 'risk', level: 0 as const },
    { skillId: 'law', level: 1 as const },
  ],
};
const dee = { votingSeat: false, ratings: [] };

describe('cover', () => {
  test('counts strong, some, none and not rated on one skill', () => {
    expect(skillCover('risk', [ana, ben, cy, dee])).toEqual({
      strong: 1,
      some: 1,
      none: 1,
      unrated: 1,
    });
    expect(skillCover('law', [ana, ben, cy, dee])).toEqual({
      strong: 0,
      some: 1,
      none: 0,
      unrated: 3,
    });
    expect(skillCover('risk', [])).toEqual({ strong: 0, some: 0, none: 0, unrated: 0 });
  });

  test('is thin when nobody counted is Strong', () => {
    expect(thinCover({ strong: 0, some: 3, none: 0, unrated: 0 })).toBe(true);
    expect(thinCover({ strong: 1, some: 0, none: 0, unrated: 0 })).toBe(false);
  });

  test('is judged against voting seat holders, or everyone when nobody holds one', () => {
    expect(boardOf([ana, ben, cy, dee])).toEqual({ board: 'voting_seats', people: [ana, cy] });
    expect(boardOf([ben, dee])).toEqual({ board: 'everyone', people: [ben, dee] });
  });

  test('the filter keeps voting seat holders, or everyone', () => {
    expect(peopleShown([ana, ben, cy], 'voting_seats')).toEqual([ana, cy]);
    expect(peopleShown([ana, ben, cy], 'everyone')).toEqual([ana, ben, cy]);
    expect(peopleShown([ben, dee], 'voting_seats')).toEqual([ben, dee]);
  });

  test('reads per skill in words, in each language', () => {
    const covers = coverAmong([{ id: 'risk' }, { id: 'law' }], [ana, ben, cy]);
    expect(coverWords(covers.get('risk')!)).toBe('1 strong, 1 some');
    expect(coverWords(covers.get('law')!, 'es')).toBe('Sólida: 0 · Algo: 1');
  });
});

describe('ratings', () => {
  test('a level in words, and a rating that is not there reads as null', () => {
    expect([0, 1, 2].map((level) => levelWords(level as 0 | 1 | 2))).toEqual([
      'None',
      'Some',
      'Strong',
    ]);
    expect(levelWords(2, 'es')).toBe('Sólida');
    expect(ratingOf(cy, 'law')).toBe(1);
    expect(ratingOf(dee, 'law')).toBeNull();
  });

  test('your own rating is set at once and others are left as they were', () => {
    const matrix: {
      mine: string;
      people: { userId: string; ratings: { skillId: string; level: SkillLevel }[] }[];
    } = {
      mine: 'me',
      people: [
        { userId: 'me', ratings: [{ skillId: 'risk', level: 0 }] },
        { userId: 'you', ratings: [{ skillId: 'risk', level: 1 }] },
      ],
    };
    const set = withMyRating(matrix, 'risk', 2);
    expect(set.people[0]?.ratings).toEqual([{ skillId: 'risk', level: 2 }]);
    expect(set.people[1]).toBe(matrix.people[1]);
    expect(matrix.people[0]?.ratings).toEqual([{ skillId: 'risk', level: 0 }]);
    expect(withMyRating(matrix, 'risk', null).people[0]?.ratings).toEqual([]);
  });
});

describe('the board template', () => {
  test('offers eight skills in English and in Spanish, each with a description', () => {
    const english = templateSkills('en');
    const spanish = templateSkills('es');
    expect(english.map((skill) => skill.name)).toEqual([
      'Finance and audit',
      'Legal and governance',
      'Risk',
      'Strategy',
      'Technology and data',
      'People and culture',
      'Fundraising or commercial',
      'Sector knowledge',
    ]);
    expect(spanish[0]?.name).toBe('Finanzas y auditoría');
    for (const skill of [...english, ...spanish]) {
      expect(contracts['skills.create'].body.safeParse(skill).success).toBe(true);
    }
    const batch = contracts['skills.addMany'].body.safeParse({ skills: spanish });
    expect(batch.success).toBe(true);
  });
});

describe('the contract', () => {
  test('trims a name to one line, reads a blank description as none, and refuses what is too long', () => {
    const body = contracts['skills.create'].body;
    expect(body.parse({ name: '  Risk\n and  audit ', description: '  ' })).toEqual({
      name: 'Risk and audit',
      description: null,
    });
    expect(body.safeParse({ name: '\u200b' }).success).toBe(false);
    expect(body.safeParse({ name: 'x'.repeat(SKILL_NAME_MAX + 1) }).success).toBe(false);
    const rate = contracts['skills.rate'].body;
    expect(rate.safeParse({ level: 2 }).success).toBe(true);
    expect(rate.safeParse({ level: null }).success).toBe(true);
    expect(rate.safeParse({ level: 3 }).success).toBe(false);
    expect(rate.parse({ level: 1, userId: 'someone else' })).toEqual({ level: 1 });
  });

  test('one name once, whatever its case and spacing', () => {
    expect(sameSkillName('Risk', ' risk ')).toBe(true);
    expect(sameSkillName('Risk  and audit', 'risk and AUDIT')).toBe(true);
    expect(sameSkillName('Risk', 'Risks')).toBe(false);
  });
});

describe('around the page', () => {
  test('the trail names the skill, and open pages read the matrix again', () => {
    expect(describeEvent('skill.added', { name: 'Risk' })).toBe('added the skill Risk');
    expect(describeEvent('skill.rated', { name: 'Risk' }, 'es')).toBe(
      'se valoró en la competencia Risk',
    );
    expect(describeEvent('skill.batch_added', {})).toBe('added skills to the skills matrix');
    const changed: ServerEvent = { type: 'skills.changed', workspaceId: 'w1', actorId: null };
    expect(staleKeys(changed)).toEqual([['skills', 'w1']]);
  });

  test('Skills is a tab after Written resolutions', () => {
    const at = SEATS_TABS.findIndex((tab) => tab.path === 'seats/resolutions');
    expect(SEATS_TABS[at + 1]).toEqual({ path: 'seats/skills', label: 'nav.skills' });
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      for (const [named, visible] of [
        ['skills.clearNamed', 'skills.clear'],
        ['skills.manage.editNamed', 'skills.manage.edit'],
        ['skills.manage.removeNamed', 'skills.manage.remove'],
        ['skills.manage.removeYesNamed', 'skills.manage.removeYes'],
      ] as const) {
        expect(words[named].startsWith(words[visible])).toBe(true);
      }
    }
  });

  test('the copy uses no dashes or straight apostrophes and claims nothing it cannot', () => {
    const copy = [en, es].flatMap((words) =>
      Object.entries(words)
        .filter(([key]) => key.startsWith('skills.') || key.startsWith('audit.skill.'))
        .map(([, text]) => text),
    );
    expect(copy.length).toBeGreaterThan(140);
    for (const text of copy) {
      expect(text).not.toMatch(/[\u2013\u2014']/);
      expect(text).not.toMatch(/complian|guarantee|secure|anonym|cumple|garantiz|anónim/i);
    }
  });
});
