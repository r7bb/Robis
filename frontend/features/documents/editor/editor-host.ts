import { Facet } from '@codemirror/state';

/**
 * What the editor needs from the page around it, handed in as facets so
 * the drawing code stays free of React: how to look an issue key up and
 * open it, the words it shows in the reader's language, the title (so a
 * first line that repeats it reads quietly), and the workspace's board
 * keys (so only real keys become chips).
 */

export type IssueFound = { id: string; title: string } | null;

type EditorWords = {
  /** A checklist box's name, from the item's words. */
  tick: (item: string) => string;
  /** An issue chip's name, from its key and title. */
  openIssue: (key: string, title: string) => string;
  /** Said on a chip whose issue is gone. */
  missingIssue: (key: string) => string;
  /** Said on a link: how to open it from the editor. */
  openLink: string;
};

export type EditorHost = {
  lookupIssue: (key: string) => Promise<IssueFound>;
  /** The issue's own page, once it is known; null until then. */
  issueHref: (id: string) => string;
  openIssue: (key: string, newTab: boolean) => void;
  words: EditorWords;
  title: string | null;
};

export const editorHost = Facet.define<EditorHost, EditorHost | null>({
  combine: (values) => values.at(-1) ?? null,
});

const NO_PREFIXES: ReadonlySet<string> = new Set();

export const issuePrefixes = Facet.define<ReadonlySet<string>, ReadonlySet<string>>({
  combine: (values) => values.at(-1) ?? NO_PREFIXES,
});
