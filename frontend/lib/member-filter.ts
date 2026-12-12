/** What a member can be found by on the People page. */
type Findable = {
  name: string;
  username: string;
  title?: string | null;
  bio?: string | null;
};

/** Lowercase without accents, so "zoe" finds "Zoë". */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * The members whose name, username, title or bio holds every word typed,
 * in the order given; everyone for nothing typed. "@ada" is read as "ada".
 */
export function filterMembers<T extends Findable>(members: readonly T[], query: string): T[] {
  const words = fold(query.replace(/@/g, ' ')).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...members];
  return members.filter((member) => {
    const haystack = fold(
      [member.name, member.username, member.title ?? '', member.bio ?? ''].join(' '),
    );
    return words.every((word) => haystack.includes(word));
  });
}
