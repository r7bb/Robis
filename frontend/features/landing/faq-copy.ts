/**
 * The questions and their answers (`faq.tsx` draws them). Plain data, so
 * the public palette (`site-search.ts`) can search them and the tests can
 * read them without React.
 *
 * Two sets. The landing's are asked by someone who has never used a tool
 * like this, and answered without a technical word. The engineering ones,
 * about how it is built, are on How it works.
 */

export type Question = { readonly q: string; readonly a: string };

export const FAQ: readonly Question[] = [
  {
    q: 'What is Robis?',
    a: 'A place for a team’s work. The tasks on a board, the chat about them, documents, meetings and each person’s day are kept together, so nobody has to ask where something is or who has it.',
  },
  {
    q: 'Can I try it before signing up?',
    a: 'Yes. Try it opens a workspace already in use, with its own board, chat and documents. It is yours for a day without an account, and then it is removed.',
  },
  {
    q: 'Does it cost anything?',
    a: 'No. Robis is free, and its code is open for anyone to read.',
  },
  {
    q: 'Does it work without the internet?',
    a: 'Yes. You can keep working on a board with no connection. Your changes are kept on your device and sent when you are back online.',
  },
  {
    q: 'Can I use it for real work?',
    a: 'You can, but keep a copy of anything you cannot afford to lose. Robis runs on one computer and is backed up every day, but it has no spare server and nobody on call. It is a portfolio project, and signing up needs an invite code for now.',
  },
  {
    q: 'Is my data safe?',
    a: 'Here is what is done. Changes are kept in a signed record, made so that tampering with it shows; everything is backed up every day; and only the members of a workspace can see what is in it. Passwords are never stored as you typed them. Even so, Robis makes no promise about it: nobody outside the project has checked this, and How it works says plainly what is missing.',
  },
];

export const ENGINEERING_FAQ: readonly Question[] = [
  {
    q: 'Can I use this for real work?',
    a: 'You can try it: Robis is live at robis.me, with sign-up by invite code, and anyone can try it for a day without an account. It runs on a single computer behind Cloudflare, backed up daily, and over 2,500 tests run on every push, but there is no second server, no on-call and no legal review yet, so it is not ready to hold work you cannot afford to lose. It is a portfolio project built to be read as much as used.',
  },
  {
    q: 'Does it work offline, or is that a cache?',
    a: 'It works offline. The board reads from IndexedDB rather than the network, so it renders and accepts edits with no connection. Writes go into a durable queue and drain in order on reconnect, and a server-side ledger keyed by a client-generated id means a retry after an ambiguous failure cannot create the same issue twice.',
  },
  {
    q: 'What happens if two people edit the same paragraph?',
    a: 'Both edits survive. Documents are Yjs CRDTs, so the data structure merges both edits, whichever reaches the server first.',
  },
  {
    q: 'Why no Redis, and no queue broker?',
    a: 'Because Postgres already does both jobs transactionally. LISTEN/NOTIFY publishes an event in the same transaction as the write, so an event cannot describe a change that rolled back. A SKIP LOCKED table enqueues a job in the same transaction as the work that causes it. Adding Redis would mean two systems that can disagree.',
  },
  {
    q: 'Is my data secure?',
    a: 'Robis makes no security claim. This is what the code does: passwords are hashed with Argon2id, sessions are opaque and server-side so changing a password kills them immediately, every endpoint checks membership against one permission matrix, and a non-member gets 404 rather than 403 so the API never confirms what it is hiding. None of that has been independently audited.',
  },
  {
    q: 'What is the machine learning for?',
    a: 'Suggesting possible duplicates as you type an issue title, and proposing a priority. Both are advisory and nothing acts on them. Below forty triaged issues the model refuses to predict rather than returning a confident-looking guess, and the duplicate detector is measured against small labelled sets of duplicate pairs: on the latest it finds about two thirds of them, and almost none of those worded entirely differently. The same person wrote those sets and the model, so the numbers are not independent; they are all in the ML README.',
  },
  {
    q: 'Can I run it myself?',
    a: 'Yes. Clone it, then bun install and bun run db:start. Postgres comes from npm rather than Docker, so it works on a machine with no container runtime. The README has the four commands.',
  },
];
