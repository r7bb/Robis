/**
 * Ask why (Sapha, tier 0): "why did we choose Postgres?", "what did we
 * decide about pricing?", "¿por qué elegimos Postgres?" read into the topic
 * asked about, so Sapha answers from the workspace's decision records. Pure,
 * read on the request already tidied by `interpret` (lower case, no ending
 * question mark), and tested on its own.
 */

/** A question: what the decision records say about a topic, and why. */
export type WhyIntent = { kind: 'why'; topic: string };

/** How a team says it chose, picked or dropped something, longest first. */
const CHOSE = [
  'decided to go with',
  'decided to use',
  'decided on',
  'decided to',
  'decide to go with',
  'decide to use',
  'decide on',
  'decide to',
  'start using',
  'started using',
  'stop using',
  'stopped using',
  'switch to',
  'switched to',
  'move to',
  'moved to',
  'go with',
  'went with',
  'settle on',
  'settled on',
  'end up with',
  'ended up with',
  'opt for',
  'opted for',
  'choose',
  'chose',
  'pick',
  'picked',
  'select',
  'selected',
  'adopt',
  'adopted',
  'drop',
  'dropped',
  'use',
].join('|');

/** The same in Spanish, accents optional, longest first. */
const ES_CHOSE = [
  'decidimos usar',
  'elegimos usar',
  'dejamos de usar',
  'nos decidimos por',
  'nos quedamos con',
  'optamos por',
  'apostamos por',
  'fuimos con',
  'cambiamos a',
  'pasamos a',
  'decidimos',
  'elegimos',
  'escogimos',
  'usamos',
  'utilizamos',
  'adoptamos',
  'seleccionamos',
  'dejamos',
].join('|');

const WHO = '(?:we|you|they|the team|our team)';
const ABOUT = '(?: on| about| for| regarding| with)?';
const POR_QUE = 'por ?qu[eé]';
const SOBRE = '(?: sobre| acerca de| respecto a| con| para| de| en)?';

/** The question shapes, each with the topic as its one group. */
const WHY_QUESTIONS: readonly RegExp[] = [
  new RegExp(`^why (?:did|do|have|had) ${WHO} (?:${CHOSE}) (.+)$`),
  new RegExp(`^why (?:are|were) ${WHO} (?:using|on|going with|choosing|picking|dropping) (.+)$`),
  /^why (?:was|is|were|has) (.+?) (?:been )?(?:chosen|picked|selected|decided(?: on)?|adopted|dropped|used)$/,
  new RegExp(
    `^what (?:did|have) ${WHO} (?:decide|decided|agree|agreed|settle|settled)${ABOUT} (.+)$`,
  ),
  new RegExp(`^what (?:was|has been|is) (?:decided|agreed|settled)${ABOUT} (.+)$`),
  /^did we (?:decide|agree)(?: anything)? (?:on|about) (.+)$/,
  /^(?:what(?:'s|’s| is| was) )?(?:the |our )?decisions? (?:on|about|for|regarding|behind) (.+)$/,
  /^(?:what(?:'s|’s| is| was) )?(?:the )?reason(?:ing)? (?:we (?:chose|picked|went with|use)|for choosing|for picking|for using|for|behind) (.+)$/,
  new RegExp(`^${POR_QUE} (?:(?:nosotros|el equipo) )?(?:${ES_CHOSE}) (.+)$`),
  new RegExp(
    `^${POR_QUE} se (?:decidi[oó] usar|opt[oó] por|eligi[oó]|escogi[oó]|decidi[oó]|us[oó]|usa|adopt[oó]|seleccion[oó]) (.+)$`,
  ),
  new RegExp(
    `^qu[eé] (?:hemos decidido|decidimos|acordamos|se decidi[oó]|se acord[oó]|decidi[oó] el equipo)${SOBRE} (.+)$`,
  ),
  /^qu[eé] decisi[oó]n (?:tomamos|se tom[oó]) (?:sobre|acerca de|respecto a|con|para) (.+)$/,
  /^(?:cu[aá]l (?:es|fue) )?(?:la )?decisi[oó]n (?:sobre|acerca de|respecto a|de|con|para) (.+)$/,
];

/**
 * Words that say how a question is asked, not what it is about, folded
 * (lower case, no accents), English and Spanish. A topic of only these is
 * no topic.
 */
const STOP_WORDS = new Set([
  ...'a an the we our us you they it its this that these those to of for on in at by with about from as and or over instead than rather why what which did do does is was are were be been use using used choose chose chosen pick picked decide decided decision decisions'.split(
    ' ',
  ),
  ...'el la los las un una unos unas de del al en con para por sobre acerca y o que como se lo eso esto esa este ese ello nuestro nuestra nosotros usar uso elegir lugar vez mas'.split(
    ' ',
  ),
]);

/** Text folded for matching: lower case, accents and marks taken off. */
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** The words of a text that say what it is about: folded, each once, without stop words. */
export function topicWords(text: string): string[] {
  const words = fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
  return [...new Set(words)];
}

/** The topic as written: without quotes around it or punctuation after it. */
const tidyTopic = (topic: string) =>
  topic
    .trim()
    .replace(/[?¿!¡.,;:]+$/u, '')
    .replace(/^["“‘'](.+)["”’']$/u, '$1')
    .trim();

/**
 * The topic a why or what-did-we-decide question asks about, from the
 * tidied request, or null when it is not one or names nothing to look for.
 */
export function whyTopic(text: string): string | null {
  const question = text.replace(/^[¿¡]+/u, '').trim();
  for (const shape of WHY_QUESTIONS) {
    const asked = shape.exec(question)?.[1];
    if (!asked) continue;
    const topic = tidyTopic(asked);
    return topicWords(topic).length > 0 ? topic : null;
  }
  return null;
}
