/**
 * What has shipped, newest first.
 *
 * The one source for the landing page's "What's new" and the README's list
 * of the same name. `tests/changelog.test.ts` fails if an entry here is
 * missing from the README, so the two cannot drift apart. Every entry says
 * how it was checked, because a changelog that only announces is the part
 * of a project page nobody believes.
 */

export type Area = 'Product' | 'ML' | 'Security' | 'Site';

/**
 * A feature someone can use today, from the screen down to the database.
 *
 * Shown on the What's new page as where to find it and what each layer does.
 * Measurements, refusals and hardening have none: they are real work, but
 * there is nothing to click.
 */
type Feature = {
  /** What a person would call it. */
  name: string;
  /** Where to find it in the app. */
  where: string;
  /** What each layer does, screen first. */
  layers: readonly string[];
};

export type Entry = {
  date: string;
  area: Area;
  title: string;
  /**
   * One or two sentences for the lists: the README's Latest and
   * docs/WHATS_NEW.md, both written from here by `bun run docs:whats-new`.
   */
  brief: string;
  summary: string;
  /** How it is known to work: tests, measurements, or what was verified. */
  checked: string;
  /** Present only when the entry ships something usable end to end. */
  feature?: Feature;
};

export const CHANGELOG: readonly Entry[] = [
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Try a rule from the landing on a real board',
    brief:
      "After Make a rule acts on the sample issues, Use this rule starts a sandbox for a day whose rules page opens with the same rule filled in, to see what it would have done on the demo board's last two weeks.",
    summary:
      "Make a rule on the landing runs in the browser on five sample issues, and ended there. Now its result ends with a way on, like a drafted plan: Use this rule goes to the try page, which says your rule comes with you, and the new sandbox opens on its rules page with the condition and action already chosen. There it can be tried on the demo board's last two weeks, which says how many times it would have acted and on which issues; a sandbox can try a rule but not save one, since a rule acts on its own, so adding it needs an account. The rule travels after the # of the address, and only what the landing can make is read back: a priority or label condition, and setting the status or priority, assigning or commenting. An assign rule arrives with nobody chosen, since the landing's sample people are not in a sandbox.",
    checked:
      "Written test first: a carried rule round-trips through the try page and the rules page, keeps a label and a cleaned comment, loses the sample person, and anything the landing could not have made carries nothing. It was walked through on the live site in a fresh visitor's sandbox, where the form arrived filled in and trying it named the issue it would have moved. Lint, typecheck and knip pass.",
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Build a drafted plan on a board',
    brief:
      'Under a plan drafted on the landing, Build it on a board starts a sandbox for a day whose planner opens with the same description, ready to assign the tasks and put them on a board.',
    summary:
      "Plan a project on the landing shows what the planner would draft and stops there: nobody is assigned and nothing is filed. Now the draft ends with a way on. Build it on a board goes to the try page with the description, which says your plan comes with you; start the sandbox and its planner opens with that description filled in, where it asks what it was unsure of and the tasks can be assigned, given a start day and filed as issues on the demo board. The description travels after the # of the address, the part a browser does not send, and is cleaned and capped at the landing's 600 characters when it is read back.",
    checked:
      'Written test first: the carried description round-trips, is trimmed, capped and cleaned of control characters, reads as nothing from a broken address, and opens the planner only when there is one. The privacy page says where the description goes. Lint, typecheck and knip pass, a security review was run, and it was tried on the live site after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'A mistyped address is offered the page it meant',
    brief:
      'When an address is a near miss for a public page, such as /whatsnew or /dowload, the not-found page now asks whether you meant that page and links to it.',
    summary:
      "The not-found page compares the first part of the address with the public pages, ignoring case and dashes and allowing about one slip in every four letters: a letter added, dropped, changed or two swapped. A close match is offered as a link under the address; an address close to nothing gets no guess, so /pricing is not offered Privacy. An old link into a page that still exists, such as an entry that moved on What's new, is offered that page.",
    checked:
      'Written test first: near misses, case, a wrong part after a real page, and addresses too far from any page each have a test, and every page it can offer is checked to exist. Lint, typecheck and knip pass, and it was tried on the live site after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'The site search finds the things to try',
    brief:
      'Make a rule, Catch the duplicate and Plan a project are now in the site search, and a link to any of them lands on it before its code has loaded.',
    summary:
      'The three sections on the landing where you work Robis yourself load only as you scroll near them, so until now there was nothing for a link to land on. Each now has its own anchor on the page from the start: the search, or a link like robis.me/#plan-a-project, scrolls to the spot and the section loads as it arrives. Typing rule, duplicate or planner in the search finds them.',
    checked:
      'A test checks the search finds each one and that the page draws each anchor before the section loads. The landing tests, lint, typecheck and knip pass, and it was tried on the live site after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'ML',
    title: 'Try the duplicate finder and the planner on the landing',
    brief:
      'Two new spots on the landing run the real models: type an issue title to see which sample issues the duplicate finder flags, or describe a small project to see the plan the planner drafts.',
    summary:
      "Both models were only reachable from inside a workspace. Now the landing has a box for each. Catch the duplicate sends your title to the same duplicate finder the issue composer uses, run over a fixed set of nineteen public sample issues, never anyone's workspace, and shows each match with its score against the threshold, with the held-out numbers for how often it is right. Plan a project sends your description to the self-trained planner and shows the tasks it settled on by kind of work, what waits on what, the longest chain, and the questions it would ask. Both are advisory, say so, and link to the ML README. They run through two new public routes that need no account: inputs are capped and strictly checked, each network and everyone together are held to a pace, nothing you type is stored or written to the logs, and when the model is away the page says so and points to the sandbox.",
    checked:
      "Route tests cover the caps, the strict bodies, the pace limits, the fixed sample, matches outside it being dropped, and the resting answer when the model is off, slow or answers nonsense; one builds the app with the real clients and a captured log and checks the text never appears in it, another records SQL and shows none runs. The new ML endpoint has its own tests, and the whole ML suite, lint, typecheck, knip and the full suite pass. A separate security review read the routes before they shipped; after it, bodies over 4 KB are refused unread, invisible and direction-changing characters are refused, at most two calls of each run at once so the signed-in features keep the model, the sample stays out of the model's shared cache, and the privacy page and threat model say what is counted. One gap is left open and written down: someone holding many addresses can use up the demos' shared minute. Both were tried on the live landing after the deploy.",
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Make a rule, on the landing',
    brief:
      'The landing now lets you build an automation rule and watch it act: pick a condition and an action, file five sample issues, and see which cards the rule changes and why it left the others alone.',
    summary:
      'Automations were only visible to administrators inside a workspace. Now the landing has a small rule builder after the parts of Robis: when an issue is filed, and, optionally, its priority or label is something, then set its status or priority, assign it, or comment on it. File the sample issues and they drop onto a small board one by one; the ones the rule matches are outlined and changed, and a line per card says what the rule did or why it did not apply. Whether a card matches is decided by the same code the server runs for real rules, moved into the shared package so both use it. The rule is written out as the same sentence the rules page shows. Nothing is saved, and the toy offers only what real rules can do.',
    checked:
      'The matching code moved without a change in behaviour: its old tests were carried over word for word, more were added, and the automation, preview and runs tests against the database pass. A test builds every rule the toy can make and checks each passes the real rule schema. The landing tests, lint, typecheck, knip and the full suite pass, and it was tried on the live landing after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Product',
    title: 'Two windows, one board, in the sandbox',
    brief:
      'The one-day sandbox now invites you to open its board in a second window, move a card in one, and watch it arrive in the other, with a note when it does.',
    summary:
      "Robis is live between tabs and devices, but a visitor trying it alone had no way to see that. Now the sandbox board, and only a demo board, carries a small note with one button: open this board in a second window, sized beside the first (a second tab on a phone). The second window knows itself and walks you through it: move a card or change a title there, then look back. When the change reaches the other window, it says so. It tells your own changes from the other window's by when this window last sent one, keeping only that time, in memory. Put it away once and it stays away in every window.",
    checked:
      'Tests cover when the note shows (demo boards only, until put away), each step, the copy for a window and for a tab, the window size, and telling an arrival from your own change. The existing sandbox and API tests pass, as do lint, typecheck, knip and the full suite, and it was tried on the live sandbox after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'A page for addresses with nothing at them',
    brief:
      'A mistyped or old link now lands on a page of its own instead of the bare default: it shows the address you asked for and the likeliest ways back.',
    summary:
      "Until now an address with nothing at it showed the framework's plain default page, with no header, no way back and nothing of Robis about it. Now it gets the public header and footer, says which address it could not find (a long one is cut in the middle so both ends stay readable), and offers the landing, How it works, What's new and the one-day sandbox. The mark beside it has its leg slipped off the grid; press it to put the tile back. The slip plays only when motion is allowed.",
    checked:
      'Tests check how the address is shown, short and long, and that every way back leads to a page that exists. Lint, typecheck, knip and the landing tests pass, and the page was looked at on the live site after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Search the public pages from the keyboard',
    brief:
      'Cmd K, Ctrl K or a slash now opens a search over the public pages: the pages themselves, every part of Robis, the common questions and what shipped lately, each one a press of Enter away.',
    summary:
      "The app has had a palette for a long time; the public site had only its links. Now Cmd K or Ctrl K, a slash when you are not typing in a field, or the keycap in the header on a large screen opens one field over the page. It finds the pages, the twenty parts of Robis, the landing's questions and the newest changelog entries, matching every word you type against the title and the text under it, with accents and case ignored. Choosing a part features it in the Everything section and puts focus on it; choosing a question opens it and brings it into view; a shipped entry opens on What's new. Everything it searches is already on the site, so nothing is fetched and no account is needed. The arrows move, Enter goes and Escape puts focus back where it was, and a screen reader hears each result as the arrows reach it.",
    checked:
      'The search was written test first: matching, ranking, the anchors and the keys that open it have their own tests. The landing tests, lint, typecheck, knip and the full suite pass, and it was used on the live site after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Cut the wire on the landing itself',
    brief:
      'The hands-on offline demo from How it works is now on the landing too: edit a card, cut the network, keep typing while Mia does, and watch both edits merge when you join it again.',
    summary:
      "The landing said Robis works offline, and the proof was a page away. Now the same demo sits on the landing after the features: two copies of one card, yours and Mia's, each a real Yjs document, with a switch between them. Cut it and both of you keep typing; join it again and the missing changes cross and merge, with a note of what arrived. Mia is simulated and nothing you type leaves the tab. It loads only when you scroll near it, so the first screen is no heavier.",
    checked:
      'The demo is the one How it works already runs, with its own tests; on the landing it is fetched as a separate chunk once its spot nears the screen. The landing tests, lint, typecheck, knip and the full suite pass, and it was looked at on the live landing after the deploy.',
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'Shipped lately, on the landing',
    brief:
      "The landing now ends with the three newest things that shipped, in the changelog's own words and dates, each opening its entry and how it was checked.",
    summary:
      "Near the end of the landing, before the closing band, a short row shows the three newest entries of the changelog: what area they touch, the day they shipped, the title and the one-line brief. Each one opens its entry on What's new, with what was built and how it was checked. The row is written from the changelog by the same command that writes the README and What's new, into a small file of its own, so the landing does not carry the whole changelog to every visitor and cannot drift from it. The Questions also no longer say the duplicate finder has no measured numbers: it does, from small labelled sets written by the same person as the model, and the answer now says so.",
    checked:
      "A test checks that the landing's file holds exactly the changelog's three newest entries, each with the anchor of its own entry on What's new, and the existing changelog test fails when the file is out of date. Another checks the dates read the same in any time zone. The landing tests, lint, typecheck, knip and the full suite pass.",
  },
  {
    date: '2026-12-24',
    area: 'Site',
    title: 'No line between the dark opening and the page below',
    brief:
      'The tile columns that rise out of the dark opening now fade into the page below, with no hard line at their feet, on large screens and phones.',
    summary:
      'As you scroll from the dark Robis opening, a row of paper columns capped with the tiles of the mark rises into the night. Behind them the night stopped at a sharp line, which showed between every column as a hard edge across the screen. Now the night fades into the paper across the lower part of the columns, so they stand in the page below and the two screens read as one. The dots of the background were already blending across the same band, and still do.',
    checked:
      'Tried on the live landing first at desktop and phone size, at the middle and near the end of the change, before writing it. Unit tests check that the ground is paper at the foot of the band and night only part way up it, that no rule stops the night at the foot any more, and that the phone layout fades across the band of its own columns. The 846 landing and What is new tests pass, with lint, typecheck, knip and the docs link check.',
  },
  {
    date: '2026-12-23',
    area: 'Security',
    title: 'A new profile picture shows in your account history',
    brief:
      'Changing your profile picture is now listed in your account history, so a picture you did not change yourself is easy to spot.',
    summary:
      'Your account history in settings lists what has happened to your account: sign-ins, password changes, passkeys, tokens and more. Changing your profile picture was missing from it. Now each change after the first is listed, saying whether it became a photo or a generated picture. The picture itself and where it is kept are not written down, and the first picture you choose when you sign up is not listed, since it is part of signing up. It is not emailed, because it does not change how anyone gets into the account. Like every other entry, it is signed and chained, so the check on that page finds it if it is altered later.',
    checked:
      'An integration test changes the picture of a new account and finds exactly one new entry, saying which kind it became and nothing else, with none for the first picture; it failed before the change. The account trail and profile picture tests pass, with lint, typecheck, knip, the docs link check and the full suite.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Phones get the row of tile columns too',
    brief:
      'On phones and small windows, the dark Robis opening now ends on the same row of tile columns, which sway as you scroll past, in place of a grey blur.',
    summary:
      'Large screens raise day over the landing as a row of columns capped with the tiles of the mark. Phones, small windows and browsers that cannot tie motion to the scroll had none of it: their dark opening faded into the paper below through a soft grey band. They now end on a hard line with the same sixteen columns standing on it, paper running straight down into the page, four caps in the colours of the mark. As that line scrolls past, each column rises and falls at its own pace. When the system asks for reduced motion they stand still. The row grows with the width of the screen, so each tile still fits on its column.',
    checked:
      'Unit tests check that the columns are drawn outside the large-screen choreography, that the night stops at a line instead of a gradient, that the sway follows the scroll only when motion is allowed, and that large screens keep taking their day from the stage; they failed before the change. The rules were tried on the live landing at phone size, at the top of the page and halfway through the sway. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Day rises over the landing as a row of tile columns',
    brief:
      'Scrolling from the dark Robis opening to the page below now raises day as a row of paper columns, each capped with a tile of the mark, rising and falling at its own pace.',
    summary:
      'On a large screen the first scroll used to turn night to day as a soft band of light. Now sixteen paper columns climb from the bottom of the screen, each topped with one of the four tiles that make up the Robis mark, four of them in its colours. Each column rises and falls at its own pace as you scroll, like the bars of a sound meter, and they carry the paper ground up behind them until the page below is in daylight. The dots of the background turn with the same edge. The headline now waits until the columns have climbed past it, so no words show through them. It plays backwards when you scroll up, and it is not shown when the system asks for reduced motion or on small screens.',
    checked:
      'Unit tests check the sixteen columns, that one column wears each colour of the mark and no two coloured columns stand together, that every height stays inside the column, and that the style sheet and the dot field share the same edge. The look was checked on the live landing at several scroll points before the change was made. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The waiting steps on How it works read clearly',
    brief:
      'On How it works, the steps beside the one being read are now quieter in colour instead of faded, so their words stay readable.',
    summary:
      'Where How it works follows a key press from your keyboard to the server, the step being read is at full strength and the others wait quieter. They were faded to 38 percent, which on the light page left their words at about 1.8 to 1, far under what reading needs. A waiting step now moves its title and its words one shade down the page text colours instead, each of which reads at 4.5 to 1 or better on its own, and the step being read still stands out.',
    checked:
      'Lighthouse on the live page found these steps as its one remaining accessibility failure, with the same readings on two runs. A unit test checks that a waiting step is not faded with opacity, that it uses the muted and faint text colours, and that both clear 4.5 to 1 on the light page; it failed before the change. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'The Direct page says when direct messages are off',
    brief:
      'An old link to direct messages in a workspace that has them off now says they are off, and shows whoever may turn them on the way to the switch.',
    summary:
      'Direct messages stay off in a workspace until an owner turns them on, and the sidebar and the command palette then leave them out. An old link or bookmark still led to the Direct page, which showed an empty list, asked the server for conversations it would not give and logged the refusals. It now says direct messages are off. Someone who may turn them on gets a link to the switch under the workspace settings on the People page; anyone else is told an owner can. Nothing is asked of the server. If the workspace itself cannot be read, the page shows the list as before, which says what went wrong.',
    checked:
      'On the live demo, whose workspace has direct messages off, the Direct page asked the server twice and got two refusals in the console. A unit test checks the page waits for the workspace, says off when the switch is off, shows the list when it is on or when the workspace could not be read, and that the link leads to the switch; it failed before the change. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Going back from a workspace no longer repaints the public pages',
    brief:
      'Going back from your workspace to the landing page or the sign in page now shows them in their own colours, not in your workspace theme.',
    summary:
      'A workspace theme is laid over the whole page, and nothing took it off again when you left. Going back from a workspace to the landing page, the sign in page or another public page kept the workspace theme, so with a light theme their dark parts turned light and faint shapes on them could vanish. The theme now comes off as soon as the workspace page goes, back to what a fresh visit shows; a page that keeps the theme, such as your account page, puts it back on at once.',
    checked:
      'On the live demo, moving from a workspace to the landing page inside the app kept the workspace theme name and its colours on the page; a fresh load had neither. A unit test checks that taking a theme off removes its colours and colour scheme, leaves other page settings alone, sets the scheme back to dark with no theme name, and paints the browser bar in the default colour; it failed before the change. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Chat leaves the page room on a smaller window',
    brief:
      'On a laptop sized window, the chat beside the page now narrows so the page keeps room for itself, instead of hiding its right side.',
    summary:
      'The chat beside the page could take half the window, which did not count the sidebar. On a window 1024 wide that left the page 320, and the end of the board toolbar, the People settings, the Spaces side list and more sat under the chat. The chat now also leaves the page at least 480 beside the sidebar, so at 1024 it opens 320 wide; drag its edge and it stops there. On windows 1440 and wider nothing changes, and at 1280 it still opens at its usual 480.',
    checked:
      'On the live demo at 1024 wide with chat open, a script that lists anything running past the page edge, outside a part that scrolls, found it on the board, calendar, People, Direct and Spaces; at 1280 it found nothing on all 18 pages. A unit test checks that the page keeps 480 beside the sidebar from 1024 to 1920, that 1024 opens the chat at 320 and that 1280 still opens it at 480; it failed before the change. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Still pages report their first paint again',
    brief:
      'Quiet pages such as Privacy and the guides now tell the browser they have drawn their words as soon as they have, so speed checks and search engines see a fast page.',
    summary:
      'Every page arrives with a short fade. It started from fully see-through, and Chrome does not count anything drawn that way as content; the fade itself then runs off to the side of the page. On a page with nothing else moving, such as Privacy, Terms or a guide, the browser so never recorded a first contentful paint: in the browser it never came at all, and Lighthouse gave up after 30 seconds. The fade now starts from 1 percent instead of 0, which looks the same, and the first paint counts at once.',
    checked:
      'On the live Privacy page Chrome recorded a first paint but no first contentful paint after 4 seconds; the same load with the fade starting at 1 percent recorded both at 173 milliseconds. A unit test reads the fade from the style sheet and checks it starts above 0 and no higher than 2 percent; it failed before the change. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The How it works heading reads clearly on the light page',
    brief:
      'The quieter lines of the big heading on How it works were a shade too faint on the light page. They are a little darker now.',
    summary:
      'The heading on How it works prints its first line in full ink and the lines after it quieter. On the light page those quieter lines came to about 3.0 to 1, just under what large text needs. They are now 55 percent of the page ink instead of 45, about 4.0 to 1 on the light page and 5.2 to 1 on the dark one. The two tones still read as two.',
    checked:
      'A unit test reads the quieter ink from the heading and checks it clears 3 to 1 on the dark, light and on-dark pages; it failed on the light page before the change. Lighthouse on the live page found this heading as its one steady accessibility failure. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The example card on the landing reads clearly when a part is lit',
    brief:
      'The small labels on the landing page example issue card were a shade too faint on the lime of a lit part. They are darker now and read clearly on lime and on white.',
    summary:
      'On the landing page, each question lights one part of an example issue card in lime. The small label on that part, such as Owner or Due, was near-black at 60 percent, which on lime came to 4.4 to 1, just under the 4.5 to 1 that small text needs. It is 72 percent now, about 6.5 to 1 on lime and more on white. Nothing else on the card changes.',
    checked:
      'A unit test reads the label colour from the card and checks it clears 4.5 to 1 on the lime of a lit part and on the white of the card; it failed at 4.43 before the change. Lighthouse on the live landing page found this label as its one accessibility failure. The landing tests still pass. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A board with more columns than fit fades at the edge',
    brief:
      'When a board has more columns than the room beside it, its edge now fades where more columns wait, as the chat room tabs already did, so it is plain that the board scrolls sideways.',
    summary:
      'A board with many columns, or one beside the open chat panel on a smaller screen, scrolls sideways within itself. Nothing said so: the last column simply stopped at the edge. Now the edge with more beyond it fades out over a short stretch, the right edge at the start, both while in the middle and the left at the end, and the fade goes as soon as everything fits. It is measured again when the window or the panel changes size and when a column is folded or unfolded. Phones keep their own way, a column at a time with the column names above. The chat room tabs use the same rule, now shared.',
    checked:
      'Unit tests check which edges have more beyond them for a strip that fits, one at its start, in the middle and at its end, a pixel or two of rounding aside, and the fade drawn for none, one or both edges. The existing board, folded column and room tab tests still pass. Lint, typecheck and knip pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'The chat panel no longer hides the end of a board',
    brief:
      'With the chat panel open beside a board, the last column was cut off under it. Now the columns narrow a little to fit, and a board too wide for the room scrolls sideways within itself.',
    summary:
      'Opening chat beside a board takes a third of a laptop screen. The columns kept their full width and spilled past the edge of the board, where the page cut them off, so the last column (often Done) sat half hidden under the panel with no way to scroll to it. Now a column may be as narrow as 10rem, so a board of four columns sits whole beside the open chat on a 1440 pixel wide screen with every card readable. A board with more columns than fit scrolls sideways within itself and stops at the edge of the panel, and a little room above and below the cards keeps a lifted card and its shadow whole. A folded column stays a slim strip, and phones are unchanged.',
    checked:
      'Unit tests check that on a wider screen the row of columns scrolls sideways within itself and is never left to spill, that it leaves room above and below the cards, that four columns at their least width fit beside the open chat panel on a 1440 pixel wide screen, and that the row and a board with folded columns use the same least width. The change was tried on the live demo board in a headless browser at 1440 by 900 with chat open: all four columns showed in full. The existing folded column tests still pass. Lint, typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Each reading page now has a look of its own',
    brief:
      "What's new, How it works, Status, Download, the guides, and the privacy and terms pages no longer share one template. Each has its own layout and one faint background of its own, with the same header, footer, type and lime marks.",
    summary:
      "The pages people read around the landing page all wore the same dotted paper and plain column, so one looked much like the next. Now each is set for what it is for. What's new is a ledger: ruled paper with a double margin line, the latest entry with its day set large, and the list as a timeline whose month stays at the top as it scrolls past, with a lime mark where each day begins. How it works opens as a long read: contour lines behind the three big lines, a contents column beside them saying what each part holds, and a thin line along the top of the window that fills as the page is read. Status is an instrument panel over a faint graticule: one readout line, then a channel for each part with its lamp, its 90 days on a scale, and its uptime figure in large type. Download leads with this device in a dark card beside a phone drawn with Robis on its Home Screen, inside soft rings, and each other device has a card with its own icon. A guide is a page from a handbook, on ruled paper with a lime margin line, its steps numbered on keys, the button to press set as a key and what to type in the mono face. The privacy and terms pages are a quiet document: the site's header and footer, a ruled masthead, a contents list taken from their own headings, and a sheet set at a size and measure for reading every word. Their words are unchanged. The landing page is unchanged. Every background is decoration, hidden from screen readers and out of the pointer's way, and nothing on these pages loops: the status board no longer pulses while it loads, and the reading line is only drawn when the reader has not asked for less motion.",
    checked:
      "Unit tests check that a legal page's headings become unique, stable anchors for its contents list, including every heading on the privacy and terms pages, that a guide's steps split into words, keys and typed text without a word changed, for every guide, and that the contour lines are closed paths, drawn the same each time, each outside the last. The existing What's new, How it works, download and theme tests still pass. Each page was looked at in a browser on a wide screen and a phone; the status page was shown with the live status figures, and a guide in the Midnight and Paper themes. Typecheck, knip and the docs link check pass.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Signing in and signing up have a look of their own',
    brief:
      'The pages for signing in, signing up, a forgotten password and confirming an address now share one look: the form on white paper, and beside it a dark panel of lime rings with one line about the step.',
    summary:
      'Until now the account pages were one narrow dark column, the same as every other signed-out step. They now have a look of their own, apart from the landing and the reading pages. On a wide screen the form sits on the left, on the same white paper as the public pages, under the Robis name. The right half is a dark sheet with thin lime rings spreading from one point, and one plain line about the step, such as One account for every workspace you are invited to on the sign-up page. Each page has its own line and its own rings. On a phone the form comes first and the panel follows as a short band. If the device is set to dark, the pages are dark too. The rings ease in once and then hold still, and with reduced motion they are simply there. The edges of the boxes to type in are darker than before, so they are easier to see. Every field, label, button and link is where it was and says what it said, and the sign-up page still asks for the age and agreement to the terms and the privacy notice. Trying Robis without an account keeps its own page.',
    checked:
      'Unit tests check that the dark version of these pages uses the same colours as the default dark theme, that the edge of a box to type in stands out at least 3:1 from the page in light and in dark, that each page has a line of its own with no dashes and no promise software cannot keep, and that the rings fade outwards and reach every corner. Sign in, sign up, a new password and the first picture were looked at in Chrome at 1440 and 390 wide, light and dark. A check of the changed pages found no field, label, id, autocomplete, button text or field order changed. Typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Everything around the work has a quiet field of marks behind it',
    brief:
      "The landing's Everything around the work section now has a faint field of the app's own small marks behind it: a room's #, a day, a message and a done box, a few of them in lime.",
    summary:
      "Behind the four tiles of Everything around the work there is now a field of the small signs the app is made of: a room's #, a day on the calendar, a message and a box ticked done. They sit in the middle of the squares of the dot grid that was already there, so the marks and the dots read as one grid, and about one in six is lime. The field keeps clear of the heading, so it reads on plain paper, and the tiles cover the rest, so the marks show in the margins around them. The same marks fall in the same places on every visit. Where motion is wanted the field fades in once, drifts a few pixels in three layers on their own slow beat and the lime marks breathe; it rests while scrolled out of sight, and stands still under reduced motion or Pause motion in the header. It is a picture only: screen readers skip it and it never takes a click.",
    checked:
      'Unit tests check that every mark sits between four dots, never on one, inside the field, clear of the heading and the tiles, never beside another mark, the same each time for the same size, with every kind used, lime on fewer than three in ten and at most 240 marks on any screen. They also read the style to check the drift is gated on reduced motion, rests off screen and stops under Pause motion, and moves only by translate and opacity. Seen in a browser on a wide screen and a phone. Typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'A tab left open across an update loads the next page cleanly',
    brief:
      'A Robis tab opened before an update no longer half-loads the next page after it. The first click after an update loads that page in full, with the new version.',
    summary:
      'Robis is updated several times on a busy day. A tab already open keeps the code it opened with, and the server drops the old files when the new version goes live. Until now, the first click in such a tab could ask for a file that was gone, so the page could half-load, look broken or reload with no warning. Now each update is named, and the open tab says which one it is when it asks for a page. When the names differ, that click loads the whole page afresh with the new version, so nothing half-loads. A fresh tab and localhost are unchanged. The note that a new version is ready still shows, as before.',
    checked:
      'Unit tests check that a named build gives its name to the page fetches, and that an unnamed or development build, or a name with anything but letters, digits, dots, dashes and underscores, gives none, so CI and localhost run as before. The existing build and hardening tests still pass. Typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A mention sent to several rooms is one notice, not one a room',
    brief:
      'Someone named in a message sent to several rooms at once now gets one notice, not one for each room. It opens the message in the first room and says how many more rooms the words went to.',
    summary:
      "Also send to puts the same words in up to ten rooms. Until now, anyone the words named with an @ was told once for every room, so a message sent to ten rooms meant ten inbox entries, and maybe ten emails or pushes, for the same words. Now each person named is told once. The notice leads to the message in the first room, the one it was sent from, and reads as Ana mentioned you on #general and 2 more rooms. The email says the same. It goes through the same path as any other mention, so each person's settings for mentions, email and push, paused pushes and quiet hours apply as before. Each room still hears of its own copy at once, as before. A message sent to one room tells whoever it names exactly as it did.",
    checked:
      'Integration tests run against Postgres. They check that a person named in a message sent to three rooms gets exactly one mention notice, leading to the message in the first room named and worded as that room and 2 more rooms, that one sent to two rooms says 1 more room, that a message to a single room still tells the person once with only its room named, and that someone outside the workspace is never told. Unit tests check the wording for one room, one more and several more, that the inbox and the email read it that way, and that a failure to tell anyone, or to tell a room of its copy, is logged and never fails the send. The existing chat, message and notification tests still pass. Typecheck, knip and the docs link check pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Send one message to several rooms at once',
    brief:
      "Also send to, under a room's message box, picks up to nine other rooms for the next message. The same words land in each of them as a message of their own, all together or not at all.",
    summary:
      "An announcement, or the same heads-up to a few teams, used to mean pasting the words into one room after another. Now a megaphone button under a room's message box, named Also send to, opens a list of the workspace's other rooms to tick, with a box to find one by name once there are seven or more. Up to ten rooms in all, this one included; once nine are ticked the rest wait until one is taken off. The rooms picked show above the box as Also to #design, #ops, each with a button to take it off. Enter then sends the words to this room and every picked room. Each is a message of its own, read, quoted, pinned and searched there like any other. Anyone it names with an @ is told in each room, as they would be. Once sent, the picks are let go and a short line says Sent to #general, #design and #ops. It is words only: while rooms are picked Send later is put away, and a reply or a poll goes to this room alone, so while one is being written the button is hidden and a line says which rooms the words will not reach. Pictures go to this room only, as the list says. The server takes the lot in one go: every room must be in the workspace, or none of the messages is stored. A refused send says why and puts the words back in the box. Picks belong to the room they were made in, and a room deleted meanwhile drops out.",
    checked:
      'Integration tests run against Postgres. They check that the same words land in each room named, in the order named. A room in another workspace, or one that does not exist, refuses the whole message with nothing stored. They also check that more than ten rooms, a room named twice (case aside) or none at all is refused, that the words are held to the rules of one message (not blank, at most 4,000 characters), that a guest may send one as a guest may post a message while someone outside the workspace is refused as for a single message and a signed-out request is 401, that an @mention tells the person once in each room with that room named, that each copy goes out on the same live event a single message has, and that the seventh in a minute waits. Unit tests check the rooms on offer and the find box, the most that can be picked, that picks stay with their room and drop a deleted room, where the next message goes, the notes while a reply or poll is written, and the room lists in words. The existing chat and message tests still pass. In the chat journey in CI, with two people in their own browsers, a teammate opened a second room, Ada ticked it under Also send to and sent from #general, and the words reached both rooms. Lint, typecheck, knip and the docs link check pass.',
    feature: {
      name: 'Also send to',
      where: "Chat: the megaphone button under a room's message box",
      layers: [
        'Screen: a list of the other rooms to tick, with a find box from seven rooms, the picks as removable chips above the box, a Sent to line once sent, and plain notes where a reply or a poll keeps the words in this room',
        'API: POST /workspaces/:workspaceId/messages/broadcast with the words and up to ten room ids; message posting rights checked once, every room checked to be in the workspace, six a minute, and the same live event and @mention notices as one message per room',
        'Data: one message per room, stored in a single transaction so all of them land or none does; nothing new is kept',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Reply to a mention straight from the inbox',
    brief:
      'A mention, a comment on your issue, a reply in a space, an ask in chat or a direct message now has Reply in the inbox, or R from the keyboard: the answer goes where it was said, the entry is marked read and See it there opens the answer.',
    summary:
      "Answering someone used to mean opening the issue, the room or the thread first, then finding the box. Now an inbox entry where someone said something to you has a Reply button beside Snooze, and R does the same for the entry in hand. A box opens under the entry, named for where the answer goes: Reply on WEB-4, Reply in #design, Reply to Ana. A mention or a comment on an issue is answered with a comment on that issue; a mention or an ask in a chat room, with a reply to that message in the room, quoted above it as the room's own replies are; a reply or a mention in a space, with a reply under it in the thread; a mention on the feed, with a comment on the post; and a direct message, with a message in that conversation. Command or Control and Enter sends, Escape closes the box and puts focus back on the entry. Once sent, the box closes, the entry is marked read, and a short Sent line links to the answer where it now is. What you type is kept on this device for each entry, so closing the box or the panel loses nothing. Each answer goes through the same route as the place's own box, so the server checks it in the same way; Reply shows only where your role in that workspace lets you write, and not at all in a workspace you have left. A failed send says why in plain words and keeps your words. Offline the box keeps your words but does not send, and says so. Entries with nothing to answer, such as a due date, a meeting or a story reply, have no Reply. The ? list on the Inbox page now names the inbox's keys, R among them.",
    checked:
      'Unit tests check which entries can be answered and where each answer goes (issue comments, chat mentions and asks, space replies and thread mentions, feed mentions, direct messages), that kinds with nothing said or no place named have no Reply, that an entry with a missing or empty id gets no Reply, who may answer by role (nobody with no role there, guests where the server lets a guest write), the name of each box, the length each place allows, where Sent leads, the words for each kind of failed send, the R key, the kept draft for each entry, and that the ? list on the Inbox page names R. No server change: the five routes are the ones each place already uses. In the chat journey in CI, with two people in their own browsers, Ben pressed R on the mention from Ada in his inbox, typed an answer and sent it with Control and Enter; Sent showed, and the answer reached the room Ada had open. Lint on the changed files, typecheck, knip and the docs link check pass.',
    feature: {
      name: 'Reply from the inbox',
      where:
        'Inbox: Reply beside Snooze on a mention, comment, space reply, ask or direct message, or R',
      layers: [
        'Screen: a box under the entry with the place it answers, Command or Control and Enter to send, Escape to close, a kept draft per entry, plain-worded errors, and Sent with a link',
        'API: nothing new; the answer goes through the comment, chat message, thread reply, post comment or direct message route already used there, with the same permission checks',
        'Data: nothing new is stored on the server; the unsent words are kept on the device',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Pause everything on the landing page that moves by itself',
    brief:
      "The landing page's header now has a Pause motion button. One press holds everything that moves on its own, from the opening's drifting tiles to the progress lines that move the panels on, and the page remembers it on the next visit.",
    summary:
      'Much of the landing page moves without being asked: the opening\'s small tiles drift and change shape, the dots under them carry falling light, the words after "Where your team" roll over, the tile board moves cards along, the four feature tiles play their scenes and the questions and the rest-of-Robis panel step on by themselves. Until now the only way to stop all of it was the system\'s reduced motion setting. The header now has a small round button with a pause sign, at every width and from the first screen down. Pressing it holds everything that moves by itself: the drifting tiles stay where they are, the light stops falling, the words and the board stay put, the feature scenes rest in their finished state and the progress lines go away, so a panel changes only when it is picked. The button then shows a play sign, and pressing it again lets everything go on. What follows the pointer still does: the light under the mouse on the tiles, a tile leaning away, the dots stirring under the hand and a card dragged on the board, and the scroll still turns the opening from night to day. The choice is kept in this browser, so the page stays still on the next visit. For a screen reader it is one toggle named Pause motion, heard as pressed while paused. With reduced motion turned on nothing moves by itself, so the button is not shown.',
    checked:
      "Tests check what counts as paused, that motion runs only when neither reduced motion nor the visitor stopped it, that the choice is kept under a robis key, cleared when played again, announced to the page each time and still holds for the page where storage is refused, that the style holds the drifting tiles where they are and rests the feature scenes in their final state behind the page's paused mark, that the progress lines, the rolling words, the tile board and the dot field all ask the one hook, and that the control is a named toggle with a visible focus ring, a 36 by 36 pixel target and no place under reduced motion. In headless Chrome on the landing page from the development server, at phone and laptop widths: the button sat in the header at 36 by 36 pixels and was the second stop for Tab, with its focus ring; Enter marked it pressed and the page paused; the drifting tiles' animations then reported paused and their clocks stood still; the questions panel, which had stepped through four questions in eight seconds, stayed on one with no line; the rolling words and the tile board, which had changed several times in seven seconds, did not change; the dot field's frames stopped changing; the feature scenes had no animations left; a reload kept it paused; and pressing it again set everything going. Lint, typecheck and knip pass.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'A soft light follows the pointer across the landing tiles',
    brief:
      'On the landing page, a mouse moving over the feature tiles and the rest-of-Robis panel now carries a faint light with it, and the edge of a tile brightens a little where the pointer is near.',
    summary:
      'Moving a mouse over the four feature tiles now brings up a soft glow on the tile under it, in the off-white of the page, and a slightly brighter rim along the part of each tile edge nearest the pointer, so a tile beside the pointer catches the light as it comes close. The rest-of-Robis panel does the same in lime. The light sits under the words and never takes a click, so every link and button works as before, and it fades away when the pointer leaves. It is there only on a screen that hovers with a fine pointer: a phone, a tablet without a mouse and a finger on a touch laptop get nothing. With reduced motion turned on the light still follows the pointer but appears and goes without fading, and with reduced transparency or forced colours it is left out. Nothing runs while the pointer is still.',
    checked:
      'Tests check where the light sits on a tile (the pointer measured from its corner, in whole pixels, outside the tile for a tile beside it), that a mouse and a pen get it and a finger does not, that only a hovering fine pointer draws it, that the fade plays only where motion is wanted, that reduced transparency and forced colours leave it out, and that there is one pointer listener on the container, no scroll listener and no React state, with a frame asked for only after a move. Looked at in headless Chrome on the running landing page. Lint, typecheck and knip pass.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Drag the catch-up cards with a mouse',
    brief:
      'On a computer, the top card of "Catch up one at a time" can now be dragged with a mouse or a pen just as a finger swipes it: right for done, left to snooze, up to open, and a short drag springs back.',
    summary:
      'Until now the catch-up deck could only be swiped with a finger, so on a computer it took the buttons or the keys. Now the top card can be held with the main mouse button, or a pen, and dragged. It follows the pointer and tilts a little, says Done, Snooze or Open once letting go would do that, and acts when let go a third of the way across or up, or when flicked, exactly as it does under a finger, because both go by the same rule. Let go short of that and it springs back. A press that hardly moves is still a click and opens the card, while a drag never opens it as well. The other mouse buttons, a press on a control inside the card and a press on words already selected start no drag, and nothing on the page gets selected while a card is held. With a mouse or a pen the card shows a hand that grabs it while it is held. Touch works as it did, the keys and buttons are unchanged, and with reduced motion turned on nothing flies, as before.',
    checked:
      "Tests check which presses start a drag (the main button of a mouse or a pen, never a finger, another button, a second pointer, a control inside the card or words already selected) and that letting go is a click only when the pointer never went past the few pixels a direction takes, while the swipe's own tests cover the distances, the flick and the tilt that mouse and finger now share. In Chrome, on a stand-in page with the real swipe and drag code and no server behind it: slow mouse drags right, left and up marked the card done, snoozed it and opened it, with the card moved, tilted and marked on the way and the page unselectable only while it was held; a short slow drag sprang back; a quick short flick acted; a drag down did nothing and opened nothing; a press with no drag, and Enter on the card, still clicked it; the right button and a press on a button inside the card started no drag; a pen drag snoozed; and a finger swipe still acted once. The grab and grabbing cursor classes compile behind a fine pointer only. Lint, typecheck and knip pass.",
    feature: {
      name: 'Drag the catch-up cards with a mouse',
      where: 'Inbox: Catch up one at a time, on a computer',
      layers: [
        'Screen: the top card follows a mouse or pen drag, tilts, says what letting go will do, and shows a grab cursor where there is a mouse',
        'API: nothing new; done, snooze and open use the routes the buttons already use',
        'Data: nothing new is stored',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A heads-up before a meeting starts',
    brief:
      'About ten minutes before a meeting you are in starts, your inbox says so, such as "Design review starts in 10 minutes", with Join when the meeting has a link. Every week of a repeating meeting gets its own.',
    summary:
      "Everyone in a meeting who has not said no now hears about ten minutes before it starts, and before each week of a repeating one. The inbox entry names the meeting and says how long is left as you read it: starts in 9 minutes, then is on now, then has ended. When the meeting has a link to join, a Join button sits under the entry and opens the call in a new tab; otherwise the entry opens the meeting on the Meetings page. In Priority it comes first, marked Starting soon and then On now, and once the meeting is over it moves to Other. Each person hears once for each occurrence, however often the worker looks. The worker looks each minute and reads the meeting afresh every time, so a meeting called off is not announced, one moved is announced at its new time and not its old one, and nobody who has left the meeting or the workspace hears. After the worker has been stopped it says nothing of a meeting that began more than a minute ago, rather than sending a pile of late notices. Times are worked out as instants, with each week of a repeat kept at its time of day in the organiser's zone, so a clock change there moves the heads-up with the meeting. A day you marked as away gets no heads-up, paused pushes and quiet hours leave it waiting in the inbox without pinging a device, and it is never emailed, because a meeting starting in ten minutes is no news in the next day's summary. Meetings starting has its own row on the account page, where it can be turned off in the app or for pushes.",
    checked:
      "Tests check which occurrences are due at a moment (ten minutes before, both ends included, nothing for one begun more than a minute ago, each week of a repeat in turn and none past the last, 09:00 in London staying at 09:00 there as the clocks go back), one name for each person and occurrence, the day off read on the person's own clock, the wording as it is read, where the entry leads, its mail line, its catch-up card, and its place in Priority (first, then out once the meeting ends). Against a test database of its own, the worker's sweep tells the organiser and each invitee once however often it runs, with the start, end and join link; makes no email; carries no link for a meeting without one; says nothing late after a stop; tells each week of a repeat once; says nothing for a meeting called off or for the old time of one moved; leaves out someone removed from the workspace, someone taken out of the meeting and someone who said no while telling someone who said maybe; makes nothing for someone who turned it off; leaves out someone away that day; and queues a push for a subscriber but not for one who paused pushes. The notification settings, inbox, issue due, meetings, push and email tests pass with the new kind. Lint, typecheck and knip pass; in the running app, a meeting set to start six minutes later put 'Starting soon: Heads-up check starts in 4 minutes' first in the Priority tab within the minute, with a Join button opening the link in a new tab.",
    feature: {
      name: 'A heads-up before a meeting starts',
      where: 'Inbox: about ten minutes before each meeting you are in, under Priority',
      layers: [
        'Screen: the entry says how long is left as it is read, with a Join button that opens the call in a new tab, and Meetings starting on the account page',
        'Worker: a sweep each minute that reads each meeting afresh, works out the occurrences about to start and tells each person once',
        "API: the inbox's existing list; the entry carries the occurrence's start and end and the meeting's link",
        'Data: the new kind among the notification settings, and an index on meetings not called off by their last start, for the sweep',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Add an issue right where it goes on the board',
    brief:
      'On a board ordered by hand, point at the gap between two cards and a thin line with a + appears: press it, type a title and press Enter, and the issue lands in that column at exactly that place, for everyone, offline too.',
    summary:
      "A board ordered by hand now takes a new issue in any gap: above the first card, between two, or below the last. Point at the gap and a thin line with a small + shows there; from the keyboard, the gaps either side of the focused card show theirs, so Tab meets two more stops rather than one for every card. Each + is a button named for the cards around it, such as Add an issue between GTM-3 and GTM-7. Pressing it opens a title field in the gap itself, with a label that says where. Enter files the issue there, Escape or Shift-Enter put the field away and return to the +, and !urgent, !high, !medium or !low in the title set its priority, as quick capture reads them. The issue takes that column's status and the place a card dropped in that gap would take, worked out by the same rule a drag uses, so it lands exactly there, stays there after a reload and shows there for others as soon as it reaches the server. It goes through the same offline queue as the add at the top: with no network it shows at once in its place, marked Unsynced, and is sent later. Focus moves to the new card when it is filed. On a sorted board, where a place would mean nothing, on a touch screen with no hover, and while a card is being moved, there is no + between the cards; the add at the top is as it was. With reduced motion turned on, the line appears without growing.",
    checked:
      "Tests check when the gaps are offered (ordered by hand, may add issues, a pointer, nothing being moved), which gaps show a + (all while pointed at, only the two beside a focused card from the keyboard, and an open one always), how each + is named (between two keys, above the first, below the last, the column when empty, a title for a card not yet synced), the field's keys, which gap an open field stays in as cards come and go, and what is filed: the title, a !high priority taken out of it, the column's status and the very key a card dropped in that gap would get. The sync engine test files an issue into a gap with no network and checks it sits in its place at once and that the server is asked for that place; the API test on its own database files one between two cards and reads the board back in that order, and refuses a malformed place. In Chrome, on a stand-in page that draws the real column with made-up cards and no server behind it, the cards did not move when the gaps appeared, pointing at a gap showed the line and +, pressing it opened the labelled field in the gap, Fix the login !high filed a high priority issue between the two cards and focused it, Tab from that card reached the + below it, and Escape and Shift-Enter each put the field away with focus back on the +. In the running app, with a card focused the two gaps beside it offered their buttons, an issue typed with !high in the gap between two cards was filed there with high priority, and it was still in that place after a reload; the offline board journey passes. Lint, typecheck and knip pass.",
    feature: {
      name: 'Add an issue right where it goes',
      where:
        'A board ordered by hand: the gap between two cards, above the first or below the last',
      layers: [
        'Screen: a line and a + in each gap, shown on hover or beside the focused card, and a title field that opens in the gap',
        'Sync: a new issue can carry its place, kept on the device at once and sent with it through the offline queue',
        "API: filing an issue takes an optional place on the board, checked as a move's is; left out, it goes to the top as before",
        "Data: nothing new is stored; the place is the card's ordinary board position",
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Catch up one card at a time',
    brief:
      'The Inbox page offers Catch up one at a time: every unread entry as a card in a stack, what needs you first. Swipe right for done, left to snooze till tomorrow, up or tap to open it, with buttons and keys for the same.',
    summary:
      'With anything unread, the Inbox page (the Inbox tab on a phone) starts with Catch up one at a time. It opens a full screen stack of cards, one for each unread entry, Priority first in its order and then Other, with comments on one issue folded into one card as the list folds them. Each card says why it needs you when it is in Priority, who did what and to what, where it is (an issue and its title, a room, a thread, the feed), how long ago, and the words the entry already carries, such as a comment or a reply; a direct message still shows only who wrote. The next card peeks out behind the top one. Swipe the top card right to mark it done (read), left to snooze it till tomorrow morning, and up, or tap it, to open it where it happened, which marks it read and closes the deck. The card follows the finger and tilts a little, says what letting go will do, and springs back if the swipe was too short. Done, Snooze and Open are also buttons under the card, and the keys work at any width: Right or E for done, Left or H to snooze, Enter to open, Z to undo and Escape to close. Undo puts the last card back on top: that move is held rather than sent, so taking it back needs nothing undone on the server, and it is sent with the next move or when the deck closes. When the stack is empty the deck says All caught up, with a way back to the inbox. With reduced motion turned on, nothing flies: the next card is simply there. The deck is a dialog named Catch up, a screen reader hears the position ("3 of 12") and what was just done, the card behind is never focused or read out, and every action is a real button.',
    checked:
      "Tests check the cards a deck is dealt (unread only, nothing waiting under Later, Priority before Other, one card for comments on one issue carrying every id), where a card says it is from, the deck's moves (the top card and the one behind, the position, only the last move held for Undo and the one before it sent with the next, Undo once only, closing sending what is held, a card gone from the inbox meanwhile passed over, nothing changed in place), its keys, and the swipe: which way a finger is going, a third of the way or a flick acting and anything shorter springing back, what the card says it will do by distance alone, the tilt kept small, and where a card flies. In Chrome, on a stand-in page with made-up entries and no server behind it, at phone and laptop widths: the deck opened with focus on the top card and the next one showing behind it, touches dragged right and left followed the finger, tilted, showed Done or Snooze and acted, a short slow drag sprang back, a quick drag up opened the entry and closed the deck, E, H and Z did done, snooze and undo with the position read out each time, the last card led to All caught up with Undo still offered, and Escape closed it with focus back on the way in. With no server the sends failed, and the deck said so. In the running app on a phone screen the deck opened on the first unread entry with its reason, place and words, and the card sits in the middle at the size of what it holds. Lint, typecheck and knip pass.",
    feature: {
      name: 'Catch up one card at a time',
      where: 'Inbox: Catch up one at a time, above the list, whenever anything is unread',
      layers: [
        'Screen: a full screen stack of cards that follow the finger, Done, Snooze and Open buttons, keys, Undo, and an All caught up end',
        "API: the inbox's own routes to mark an entry read and to snooze it; nothing new",
        'Data: nothing new is stored; the last move waits in the page until the next one or until the deck closes',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Issues open out of their card',
    brief:
      'Opening an issue from a board card or a table row now grows the card into the issue, its title flying up to the heading, and closing it shrinks it back into the same card.',
    summary:
      'Click a card or press Enter on it and the card grows into the issue beside the board while its title moves up to become the heading. Escape or Close shrinks the issue back into its card. Open as page grows the issue on into its own page, and the board link at the top of that page shrinks it back into its card on the board. Table rows and the phone list open the same way. It takes about a third of a second on a gentle spring and never holds up the move: if the card is off screen, or the browser has no view transitions, the issue opens and closes as before. With reduced motion turned on nothing moves. A finger swiping the issue away, a new tab from a held key and the browser Back button work as they always did.',
    checked:
      "Tests check the names that pair a card with the issue (one per issue, always valid, never shared), that nothing moves without the browser's support, under reduced motion or in a hidden tab, that the screen is held no longer than 450 milliseconds for the issue to draw, which clicks it takes over, and that a box off screen is left alone. In Chrome, on a test page with thirty cards, the names moved from card to sheet and back and were all gone afterwards, the morph ran on the spring for 320 milliseconds, and with the API taken away the sheet opened at once with no names set. The keyboard journey now accepts the morph as the peek's way out. In the running app, opening a card on the board played the box and title morph into the issue beside it and left no names behind. Lint, typecheck and knip pass.",
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Polls in chat rooms',
    brief:
      'Start a poll from the message box in any room: a question, two to ten answers, one pick each or more if you allow it, and a closing time if you want one. Everyone in the room votes and sees the count change as votes come in.',
    summary:
      'Beside the message box there is now a poll button. Write a question and two to ten answers, tick "People can pick more than one" if you like, and choose when it closes: when you close it, in an hour, a day, three days, a week, or at a time you pick. The poll lands in the room as your message. Each answer is a button with a bar for its share of the people who voted, the count, and the faces of the first few who chose it; press one to vote, press it again to take your vote back, or press another to change it. Votes show up for everyone in the room as they happen. Whoever started the poll, or anyone who may take down messages, can close it early, and once it is closed, by hand or by its time, the answers stay as they are. The question cannot be edited after it is posted, so nobody finds their vote under a different question. The answers are real buttons with a pressed state, a screen reader hears the count and who chose each answer, and the bars keep still for anyone who asks for less motion. Your account copy lists the polls you started and voted in by workspace, room and time, never the question or which answer you chose, and deleting your account takes your votes with it.',
    checked:
      "Tests check the rules alone (two to ten answers, none blank, too long or given twice, a closing time ahead and within 30 days, picks that belong to the poll and only one where only one is allowed, what a press does, shares of the people who voted, and how the count reads), and against the test database: a poll lands as a message with its question, refusals post nothing, one vote each that moves or is taken back without counting twice, several picks only where allowed, an answer from another poll refused, 404 for a stranger and for another workspace, only the creator or a moderator closing it with another member refused, no votes once closed by hand or by its time, the close recorded once in the audit trail, the poll and its votes gone with its message, starting, voting and closing heard on the room's own events by ids only, the question refused an edit, votes gone with a deleted account, and the account copy holding no question or answer. Lint, typecheck and knip pass; in the running app, a poll started from the message box landed in the room as a bubble, and a vote filled its answer's bar with the voter's face and the count.",
    feature: {
      name: 'Polls in chat rooms',
      where: 'Chat: the poll button under the message box in any room',
      layers: [
        'Screen: a poll panel over the message box, and the poll in its bubble with a button, bar, count and faces for each answer',
        "API: start a poll, set or take back your picks, close your own, rate limited, on the room's existing realtime events",
        'Data: room_polls beside the message, room_poll_options and room_poll_votes, gone with the message',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Remind me if no one answers',
    brief:
      'On a chat message of your own, in a room or a direct conversation, you can ask to be reminded in an hour, in three hours or tomorrow at 9:00 if nobody answers. If someone does first, the reminder quietly goes.',
    summary:
      'Beside the message box there is now a bell: pick in 1 hour, in 3 hours or tomorrow at 9:00 (on your own clock), and the next message you send carries the reminder. On a message already sent, the same choice is in its menu, for your own messages only. The message then shows a small "Reminder set" mark with the time and a Cancel. Any later message by someone else in that room or conversation, or a reply quoting yours, counts as an answer, and the reminder goes without a word. Otherwise, at the time you chose, your inbox says "No one has answered your message in #design yet" (or "to Ana" for a direct message) and leads back to the message. Nobody else can see, change or cancel your reminder, and a direct message one works only while you are still in the conversation. Your account copy lists the reminders still waiting, by workspace and time, never which message.',
    checked:
      "Tests check when a reminder is due (tomorrow at 9:00 across time zones and a change of the clocks), what counts as an answer, the notice wording and its link, and against the test database: one notice and only one when nobody answers, none after an answer or a quoting reply or a cancel, a refusal for a message already answered, 403 for someone else's room message, 404 for a stranger, for anyone but the author of a direct message and with direct messages off, the worker running under its own limited database role, an answered reminder no longer counting toward the limit of 50, the account copy holding no message or its words, and an email line about a direct message naming nobody. Lint, typecheck and knip pass; in the running app, the bell beside the message box offers in 1 hour, in 3 hours and tomorrow at 9:00.",
    feature: {
      name: 'Remind me if no one answers',
      where:
        'Chat and direct messages: the bell under the message box, or Remind me if no one answers in your own message’s menu',
      layers: [
        'Screen: three choices, a "Reminder set" mark with Cancel on the message, and the inbox notice',
        'API: set on your own room or direct message, list and cancel your own, rate limited',
        'Worker: at the time chosen, a notice only if nobody else has written since',
        'Data: one answer_reminders row a message, gone with the message',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Direct messages in bubbles too',
    brief:
      'Direct messages now look and move like the team chat: your messages in lime bubbles on the right, theirs on the left, ticks and "Read by" on yours, and the Robis wallpaper behind them.',
    summary:
      'A direct conversation is now drawn with the same bubbles as a chat room. Yours sit on the right in the lime family; the other person\'s sit on the left on a raised card, with their face beside the last of a run. A run is one person\'s messages within five minutes on the same day, and only its first bubble has the small tail. Between two people no name is shown on the bubbles, since it is plain who wrote them; in a group each run starts with the person\'s name in their own colour, as in a room. The time, "edited" and "Pinned" sit in the bubble\'s corner, and your own messages carry ticks: one while a message is on its way, two once the server has it, and two in the accent once someone in the conversation has read past it. Under your newest message, "Read by" says who has read it. What you send shows at once as your bubble, new messages rise into place, new reactions pop in and each day gets a floating card, with no motion under reduced motion. Replies, reactions, edits, pins, marking unread, reporting, blocked messages folded away, the right-click and long-press menu and the keyboard all work as before. Read receipts come from the read places conversations already keep, and they only ever list the other people still in the conversation, never anyone who left or anyone blocked either way.',
    checked:
      "Tests check that a name heads a bubble only in a group and only on the first of someone else's run, that runs, ticks and \"Read by\" follow the same rules as a room's, and that the server's copy of a sent message goes in once. Against the test database, the new read receipts route lists the other person once they have read, leaves out whoever left a group and anyone blocked either way, and answers the same 404 to a member who is not in the conversation, to an outsider and through another workspace; it is in the table every direct route must pass. Lint, typecheck and knip pass; it has not yet been looked at in a browser.",
    feature: {
      name: 'Direct message bubbles and read receipts',
      where: 'Messages, in any conversation',
      layers: [
        'Screen: the chat bubbles, runs, ticks, Read by, the Robis wallpaper and the same short motion; names only in groups',
        "API: GET a conversation's readers, how far each other person still in it has read, behind the same checks as every direct route",
        'Data: the read places conversations already keep for unread counts; nothing new is stored',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The answers open in one move, on an issue card you can ask',
    brief:
      'On the landing page the dark chapter now ends with a lime circle that opens over the answers, the heading rising inside it, and the screenshots gave way to an issue card that lights up the part each question asks about.',
    summary:
      'The dark chapter used to wipe away and leave the answers a scroll further on. Now the two halves of its sentence step back, a lime circle opens from the middle of the dark and grows until the whole screen is lime, and the heading "So the answers live on the work" rises inside it, so the answers arrive on the same screen instead of after it. Below, six questions sit beside one example issue card. Each question, picked by pointer, keyboard or on its own every few seconds, opens its answer under it and lights the part of the card that holds it: who has it, what blocked it, the plan, the decision, the due day, the release. Hover or focus holds it. The three screenshots and their tabs are gone. Without scroll-driven animation, on small screens or under reduced motion it is a plain lime section. The header keeps its links clear of its rounded edge when the main button is hidden, and the landing board no longer freezes if a drag starts while a finished tile is leaving.',
    checked:
      "Tests check the six answers, that every question names a part drawn on the card, the buttons' pressed state and what they control, and that the circle, the heading rise and the shared timeline are wired. Looked at in Chrome at 1440 by 900 through the opening circle (86 and 100 per cent) and at 390 wide on a phone. Lint, typecheck and knip pass.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The rest of Robis plays one part at a time',
    brief:
      'The landing page\'s "And the rest of what a team needs" now shows one part at a time, large, and moves on by itself, with every part\'s name as a pill under it, instead of a grid of twenty cards.',
    summary:
      "The twenty cards and their group filters are gone. In their place one part is featured at a time: its icon in its group's colour, its name in large type and its one line under it. Every 2.4 seconds the next part rises in as the last one lifts away, and a thin line fills inside its pill to show when. Under the featured part, the twenty names sit in a cloud of pills, each lightly washed in its group's colour, with the featured one filled. Pointing at a pill, focusing it or clicking it features that part at once, and pointing anywhere in the section or moving keyboard focus inside it holds the line. The pills are a tab list with the featured part as its panel, so the arrow keys, Home and End move between them. The line runs only while the section is on screen in a tab that is showing; under reduced motion nothing moves on its own and the parts simply swap.",
    checked:
      'Tests check that every part has a group, an icon drawn for it and one short line with no dashes, that the pills are tabs with the featured part as their panel, that pointing, focusing and clicking each feature a part, that the cycle runs on the shared auto-advance line, that the motion sits only where motion is wanted, and where each key moves. Lint, typecheck and knip pass; it has not yet been looked at in a browser.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Quick look in the command palette',
    brief:
      'In the command palette, Right arrow on an issue, a document or a person opens a pane beside the list that shows it, and Left arrow or Escape closes it.',
    summary:
      'With an issue, a document or a person highlighted in the command palette, Right arrow opens a pane beside the list. An issue shows its key, title, status, who has it, when it is due and the first lines of its description; a document its title and first lines; a person their name, what they do here, their bio and their local time. Up and Down still move the list and the pane follows. Left arrow or Escape closes it and leaves you in the list, and Right arrow only opens it once the caret is at the end of what you typed, so it still moves the caret while you edit. Each row is read once the arrows rest, through the same reads as the issue and document pages. On screens narrower than 768 pixels there is no pane, and under reduced motion it does not slide in.',
    checked:
      'Tests check which rows have a quick look (issues and documents found by search, recent issues and people, but not boards, channels, pages or the search row), what each key does (Right only on a wide screen, at the end of the field and with no modifier held; Left and Escape close it first; Up and Down left to the list), and how the first lines, the person’s details and the caret are read. Lint, typecheck and knip pass; it has not yet been looked at in a browser.',
    feature: {
      name: 'Quick look',
      where: 'The command palette (Ctrl K or Cmd K), Right arrow on an issue, document or person',
      layers: [
        'Screen: a pane beside the list that follows the highlight, named for screen readers',
        'Data: the issue, document and member reads the rest of the app already makes',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Share free time from the calendar',
    brief:
      'Share free time on the calendar lets you drag over open time in the week and copy it as one line, such as "Tue 14:00 to 16:00, Wed 10:00 to 11:00 (Europe/London)".',
    summary:
      'Press Share free time beside New meeting and a drag on the week picks open time instead of drawing a meeting, for anyone in the workspace. Picks show outlined in lime, join up when they touch or overlap, and are kept clear of the meetings you are in and of time already gone: a pick across a meeting is trimmed to the free parts, and one wholly taken is refused with a short note. Copy times copies them in your own time zone, with the zone named at the end, and Clear lets them go. A day and two times can be added from the keyboard, or on a phone, where the week is a list. Escape or Done leaves the mode and keeps the picks for next time. Nothing is sent anywhere: the picks stay on the page until you copy them.',
    checked:
      'Tests check merging (overlapping, touching, nested and across midnight), trimming around one meeting or several back to back, refusing time taken or gone, which meetings count as busy, the copied line in London, New York and India, across midnight, ending at midnight and over more than a week, and picking by times, including a day the clocks go back. Lint, typecheck and knip pass; it has not yet been looked at in a browser.',
    feature: {
      name: 'Share free time',
      where: 'Calendar, Share free time beside New meeting',
      layers: [
        'Screen: drag over open time or add a day and times, picks outlined in lime, Copy times and Clear',
        'Data: picks kept in the page only, trimmed against the week already loaded; nothing new is stored',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Chat in bubbles, with a colour for each person, read receipts and a Robis wallpaper',
    brief:
      'Team chat now reads like a messaging app: your messages in lime bubbles on the right, everyone else on the left with their name in their own colour, ticks and "Read by" on yours, and the Robis mark as a faint wallpaper behind it all.',
    summary:
      'Each message is now a bubble. Yours sit on the right in the lime family; everyone else\'s sit on the left on a raised card, with their face beside the last of a run. Messages one person sends within five minutes of each other form a run: only the first bubble carries their name, in the colour their initials already wear, and a small tail. The time sits in the bubble\'s corner, with "edited" and "Pinned" beside it. Your own messages carry ticks: one while a message is on its way, two once the server has it, and two in the accent once someone has read past it. Under your newest message, "Read by" names who has read it, with their faces stacked. Behind the messages, the four tiles of the Robis mark are scattered and turned at low opacity, fainter on dark themes. New bubbles rise from your side or theirs, new reactions pop in, "Replying to" slides up, three dots bounce while someone types, and the way back to the latest rises into view; none of it moves under reduced motion. Replies, reactions, mentions, edits, pins, saving, marking unread, menus, swipe to reply and the keyboard all work as before. The scene on the landing page uses the same bubbles.',
    checked:
      "Tests check that a person keeps one colour, the one their initials wear, and that every name colour, and every theme's words, times, ticks and links on your own bubble, clear 4.5:1 in all nine themes; how runs form; who counts as having read a message; that the server's copy of a sent message replaces the one shown while sending without showing twice; that the wallpaper is built from every tile of the mark; and that the new read receipts route lists only other current members and refuses another workspace. Lint, typecheck and knip pass; it has not yet been looked at in a browser.",
    feature: {
      name: 'Chat bubbles and read receipts',
      where: 'Any chat room, in the chat panel',
      layers: [
        'Screen: bubbles in runs, a colour per person, ticks, Read by, the Robis wallpaper and short motion',
        "API: GET a room's readers, how far each other current member has read it",
        'Data: the read places the unread counts already keep; nothing new is stored',
      ],
    },
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A calm "You\'re clear" when the inbox\'s Priority tab is empty',
    brief:
      'When nothing is left in the inbox\'s Priority tab, it now shows a tick and "You\'re clear" with what lands there next, instead of one grey line.',
    summary:
      'An empty Priority tab, in the bell\'s panel and on the Inbox page, now shows a tick in the accent colour, the heading "You\'re clear" and the line on what lands there: mentions, work given to you, and anything due or waiting on you. It fades in once, and not at all under reduced motion. It shows only once the inbox has been read, so a slow first load never claims there is nothing waiting, and Other and Later keep their own lines. There is no count of what was dealt with today, because nothing records one yet.',
    checked:
      'Tests check when the inbox counts as clear: only on Priority, only once the list has been read, only with nothing in it, and never for an empty Other or Later. Lint, typecheck and knip pass; it has not yet been looked at in a browser.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A card for issue keys in chat',
    brief:
      'Resting the pointer on an issue key in a chat message, or reaching it with Tab, now shows a small card with the title, status, assignee, due day and a Blocked mark.',
    summary:
      'Issue keys in chat messages, such as REL-4, were plain buttons that opened the issue. Now, once the pointer rests on one for 300 milliseconds, or as soon as it is reached by keyboard, a card shows under it (or over it, near the bottom of the screen) with the key, the title, the status, who has it, when it is due and, if it waits on unfinished work, Blocked. It goes on leaving, on blur, on Escape and when the list scrolls. The card only describes the key, for screen readers as well, and the issue is asked for only while the card shows and kept for 30 seconds, so pressing a key already looked at opens it without asking again. A tap on a phone opens the issue as before.',
    checked:
      "Tests check the card's words (the status as its column names it, nobody or a former member as the assignee, due wording that never calls finished work overdue, Blocked only while a blocker is unfinished, the issue it was given left unchanged), its place (under the key, over it near the bottom of the screen, never past either side) and its timing. Lint, typecheck and knip pass; it has not yet been looked at in a browser.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title:
      'Questions that play like a clip, answers that slide open, and the rest of Robis at a glance',
    brief:
      'The questions a team asks all day now play in by themselves and a glow moves along them as you scroll, the answers slide open, and a new grid shows every other part of Robis, which you can narrow to one group.',
    summary:
      'The dark chapter no longer asks you to scroll each question in: once it is on screen the questions drop in by themselves, one after another, and scrolling on carries a lime glow from question to question, each lifting as it is lit, before the sentence finishes and the lime circle opens. The answers under Questions slide open and shut instead of appearing at once. After the four scenes, a new grid lists the rest of what Robis does, twenty parts in four groups (Plan, Talk, Know and Run), each with one plain line; pick a group to see only its parts, and the cards play in afresh. The night screen now fades to paper later and more briefly, so no pale band rises behind the small tiles.',
    checked:
      'Tests check that the questions play in by time rather than by scroll, that the scroll drives the glow, that the answers slide only where motion is wanted, that every part in the new grid has a group, an icon and one short line, and that its cards play in again for each group. Each line was checked against the app: the routes, the offline guide, the time export and the agent tools. Looked at in Chrome on a local build at 1440 by 900.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'The name leads the opening, and the board takes a hand',
    brief:
      'Robis now stands large at the left of the first screen and wakes under the pointer, with its R in loose pieces beside it, and the tiles on the board can be dragged from lane to lane.',
    summary:
      'The first screen was busy: the floating tiles drew the eye away from the name. Now the name stands at the left, larger, and each letter near the pointer lifts a little and grows heavier. The four pieces of its R float close by, about the size they are in the mark, so the name reads as the logo about to come together. The small tiles are fewer and fainter, keep to the open right, and drift aside as the pointer comes near. On the board under the promise, a mouse can pick up a tile and drop it on another lane; the lane under it lights up, the board waits while it is held, and dropping on a full Done ships the oldest tile as the board does by itself. A finger still scrolls the page, and under reduced motion nothing answers the pointer.',
    checked:
      'Tests check that the name stands in the gutter rather than the middle, that its letters wake only for a mouse or pen and settle before it travels to the header, that the pieces frame the mark above and below the name at about their own size, and that the small tiles are few, faint and off the name. A moved tile lands at the end of its lane, a full lane refuses it, a drop on a full Done ships the oldest, and five hundred mixed steps and drops keep every lane within its share. Looked at in Chrome on a local build at 1440 by 900 and at phone width.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Scenes instead of screenshots, a bigger board, and questions as coloured tabs',
    brief:
      'The landing page shows what Robis does in four small scenes that play on their own, the board under the promise fills the lower half of the screen, and the questions sit in a stack of coloured tabs.',
    summary:
      "Everything around the work is now four tiles in the colour family, each with a scene of the app playing out the thing it is about: a card gathering its owner, due date and blocked mark, a question asked and answered beside a card that then moves to review, the day with a line for now moving down it and a way into the meeting it passes, and teammates' pointers on one board, one carrying a card to Done. The cropped screenshots are gone. The board under the promise is bigger, takes the lower half of the screen, and keeps its lanes even, at most three to a lane with something always waiting in Todo. The small tiles in the opening now wander and turn through the mark's four shapes and colours. The screens under the lime wall move on every three seconds and hold while the pointer is over them; the pause buttons are gone, and under reduced motion nothing moves by itself. The questions are a stack of folder tabs, each in the next colour of the theme with a dark edge between them.",
    checked:
      'Tests check that each feature has its own scene and no screenshot is left in the section, that every turn a part takes in a scene has its keyframes, that the scenes move only where motion is wanted and only on screen, that each small tile turns through all four shapes starting from its own, and that over two thousand steps no lane holds more than three tiles and Todo never runs dry. Looked at each part in Chrome on a local build at 1440 by 900; the accessibility journey now scrolls to where the board is fully shown before timing it.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Your day waits for the morning',
    brief:
      'Opened in the small hours, Your day on the home now plans from nine instead of filling the night with focus blocks, and it shows the first five with the rest a click away.',
    summary:
      'Your day lays the rest of today out as meetings and focus blocks. Opened before nine, it used to start planning from the next quarter hour, so at two in the morning it had you working through the night. It now says when your day starts and plans from nine; a meeting earlier than that still keeps its time. The first block is marked Next (or Now, once it is under way), and a long day shows its first five blocks with Show more for the rest, like the other cards on the home.',
    checked:
      'Tests plan a day opened at 1:43 in the morning (focus from 9:00), a day that starts at another hour, and an early meeting before nine that stays in the plan. Opened the home in Chrome on a local build at 1:43 in the morning to check the card.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'A new mark, a night-to-day opening, and pages that move on by themselves',
    brief:
      'Robis has a new logo, an R built from four coloured tiles, and the landing page opens at night with the name alone, then docks it into the header as day rises over the page.',
    summary:
      "The logo is now an R made of four tiles from the colour family (lime, sky, coral and amber), with the name set in Unbounded beside it; the favicon and the installed app's icons use the same tiles. New workspaces start on Midnight again, and Paper, the light theme, is softer on the eyes. The landing page opens dark: the name alone in the middle, the four tiles of its mark loose about the screen among smaller ones, all over a field of dots with light falling down it. Scrolling gathers the four into the mark and sends the small ones out past the edges, then the name travels up and becomes the header's logo, so it is never on screen twice. Day then rises from the bottom, the ground and its dots together, and the promise comes up on paper with a small board under it where tiles step from Todo to Done. The screens under the lime wall and the four features now move on by themselves, with a line filling to show when; pointing at them or focusing inside holds them, a button stops them, and under reduced motion they wait to be chosen. The features are one stage now, where the window onto the app glides to the part each one is about, instead of four long cards. How it works lets you cut the network between two copies of a card and watch them merge, follow one key press from your keyboard to a teammate's screen, and try the board's keys; What's new opens on the newest entry, shows a grid of shipping days, and groups the list by month with filters beside it.",
    checked:
      "Tests hold the dot field on the same 22 pixel grid as the page's dots, the horizon drawn alike by the ground and the dots, the loose tiles and the small ones reading every value the stylesheet uses, the scroll motion behind reduced motion, screen size and browser support, the tile board (the same seed draws the same board, a step moves one tile one lane, Done never overflows and new work starts in Todo), the moving parts holding under the pointer and focus with a way to stop them, and the font's licence beside it. Scrolled the landing page in Chrome on a local build at 1440 by 900 and at 390 wide, and ran the accessibility journey, which checks the board stops moving under reduced motion.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Paper: a white Robis, and a landing page with some life in it',
    brief:
      'New workspaces start on Paper, off-white with black words and lime marks, and the landing page now runs from a moving tile mosaic through a dark chapter of questions into the real app.',
    summary:
      "Paper is the new default theme: an off-white page, black buttons and words, and a deep green for links and focus rings, with the colour family in bright blocks. The dark themes keep their deep tints and are a click away in the theme picker; workspaces that already exist keep the theme they had. The landing page starts on paper with a dot grid, a heading whose last words change every few seconds, and a strip of coloured tiles under the mark that keep changing shape. Scrolling on, the page goes dark and the questions a team asks all day drop in one by one, then a lime circle opens into the answer: the real app behind three folder tabs (your day, the board, the feed). Four cards follow, each with a piece of the real app, stacking as you scroll, then questions and a dark band with the way in. The public pages (How it works, What's new, Download, Status) moved onto the same paper, and the header is a floating pill that turns dark over the dark sections.",
    checked:
      "Tests hold the mosaic (the same seed draws the same tiles, a step changes three tiles and never the mark, the input is never changed), the copy (no dashes, short questions, four points per card), each card's window staying inside its screenshot, and the scroll motion staying behind reduced motion, screen size and browser support. Scrolled the whole page in Chrome on a local build at 1440 by 900 and at 390 wide, with reduced motion on and off.",
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Lime instead of blue, and a landing page that tells one story',
    brief:
      'The blue accent is gone: Robis is now black with a bright lime, and the landing page follows one issue from filed to done instead of ten separate sections.',
    summary:
      'The default accent is a bright lime with near-black words on it, on the logo, buttons, links and the hero field; Daylight uses a deep green from the same family so lines and focus rings still show on white. The landing page was ten chapters on one black, each with its own idea and a hairline between, so nothing carried you from one to the next. Its middle is now one card, ROB-42, pinned beside five short chapters: it is filed, gathers its answers (assignee, due date, blocked by, last moved), keeps its changes through a network drop, gets its fix written by two people in one document, and lands in Done, with the slab behind it changing colour at each step. The engineering chapters (the live paragraph, the stack and the decisions) moved to How it works. The header also takes its surface after a jump down the page; before, a jump past its marker left it see-through over the text.',
    checked:
      'Scrolled each of the five chapters in Chrome on a local build at 1280 by 800 and read the phone version at 390 wide, where the chapters are a list and the card shows how it ends. A test holds the chapters, their tints, the slab colours and the equal scroll shares together, and the theme tests check the new lime and green against their text in both schemes.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A colour family in the workspace: tinted home cards, boards, people and meetings',
    brief:
      'The signed-in app now speaks six tints: home cards carry a coloured title band, boards and people get a colour of their own, and meetings on the calendar are solid blocks.',
    summary:
      "Six tints (lime, coral, sky, sage, amber, lilac) now run through the workspace. In dark themes they are deep blocks with bright text; in light themes they are bright blocks with near-black text. Each home card has a tinted title band, every board has a small square in its colour in the sidebar and on the home page, initials on a picture-less avatar sit on that person's tint, and meetings on the calendar are solid blocks of colour. A board or a person always gets the same tint, worked out from their id. The activity river on the home page uses the same family, so its strands match the rest of the page. Buttons and links keep the cobalt accent, so what you can press still stands apart.",
    checked:
      'A test reads every tint from the stylesheet and checks each block and its text at over 7:1 contrast in both dark and light, and that the same id always gets the same tint. The river colours were run through a palette checker for colour-blind separation in dark and light. Home, sidebar, calendar and spaces were looked at in Chrome in Midnight and Daylight.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Small questions, answered, and a stack of bright cards on the landing page',
    brief:
      'A new chapter turns nine everyday questions into the answers Robis keeps on the work, as you scroll, and the list of other features is now a pile of bright cards.',
    summary:
      'After the first screen, nine questions a team asks every day ("Who moved my card?", "Did that save?", "Who is away this week?") drift in scattered and out of focus, gather into one cluster, then turn over one at a time into where Robis keeps the answer, each taking its own colour. Every answer names something the app really does. Further down, "And the rest of the work" became a stack of bright cards that pin one under the last, so the titles already read stay visible like the tabs of a folder. Both use the new colour family: six tints, bright with dark text on the landing page. The motion is CSS scroll-driven animation, so no script runs while the page scrolls; without support for it, or with reduced motion, the questions show with their answers and nothing moves.',
    checked:
      'Scrolled through every stage in Chrome on a local build: scattered, gathered, mid-flip and answered, and the card stack at a 720px-high window. A test checks every tint pairs with its text at over 7:1 in both dark and light.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title:
      'A calmer workspace: a shorter board header, the issue page in the frame, a plainer home',
    brief:
      'The board header is two rows, each column has one options button, the issue page keeps the sidebar with its details in a rail, and the home drops the moving backdrop.',
    summary:
      'Four parts of the app were redrawn together. The board header fits on two rows: tools that do not fit fold into More, and Templates, Repeats, Export time and Save as template open as dialogs. Each column shows its count as "3/5" next to one options button, and cards are denser. The issue page now opens inside the workspace frame, so the sidebar and search stay put, with status, people, dates and the rest in a side rail on wide screens and above the description on narrow ones. The home lost the coloured backdrop behind the greeting; its cards size to what they hold with a More toggle for the rest, and the activity river rises once a visit. Around the app, avatars are initials on a flat colour, priority reads as a word, the sidebar lists its pages first, and motion settles without overshoot.',
    checked:
      'Lint, typecheck and knip pass; the full suite passed (4,535 tests), with one import scan rerun on its own after timing out while a build ran. The board, issue page and home were checked on a local build with a seeded workday.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Move to when I am back says which issues cannot move',
    brief:
      'When some issues do not move, the home now says which are no longer yours to change and which may move on a second try, instead of asking you to try them all again.',
    summary:
      'Move to when I am back sets each issue’s due day in turn. When one failed it always said to try again in a moment, even when the issue had been reassigned or removed, where trying again can never work. It now counts those apart: "1 is no longer yours to change" for a refusal, and the try-again line only for a failure on the way. The same rule, that a 4xx answer stands while a failing server, a timeout or a rate limit may pass, now lives in one place and is shared with the offline cache. Behind the scenes the API and the live connection now decide who may enter a workspace (terms, a picture, two-factor where required) through one shared rule with one set of words, and the app reads whether an issue is finished from the same rule as the server.',
    checked:
      'New tests cover the shared entry rule and which errors count as refusals. The realtime, direct message, picture and two-factor tests pass, and a security review of the entry change found no change in who is let in.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'One header and a plainer first screen on every public page',
    brief:
      'The landing page shows what Robis is and how to start under the name straight away, and every public page shares one header, one set of links and one look.',
    summary:
      'A design audit of the public pages found each one drawn a little differently. The first screen of the landing page now says "Keep working offline." with Get started and Try it without an account under the name, instead of making you scroll before either appears, and the scrolled intro is shorter. The landing, How it works, What’s new, Download and Status pages share one header with the same four links, see-through over the opening and solid once you scroll. How it works now uses the landing page’s type, chapters and hairlines. Coloured service logos and gradient washes are gone, so the cobalt accent is the only colour that means something; figures line up in columns, the What’s new search has a visible label, footer links are easier to tap, and the sign-in page has the logo and underlined links.',
    checked:
      'The landing, start, What’s new search and theme tests pass. Lint, typecheck and knip are clean, and a React review of the diff found nothing above medium.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Keyboard hints read once, and quieter details in the app',
    brief:
      'Buttons with a key say it to screen readers once instead of reading the keycap aloud, loading boxes say they are loading, and the browser bar takes the colour of your theme.',
    summary:
      'An audit of the app against the Web Interface Guidelines found small things across the board, chat and issue pages. Keycaps drawn inside buttons were read aloud as part of the name, so "Search, slash" became just "Search", with the key given once through aria-keyshortcuts. Pulsing loading boxes now say "Loading" to a screen reader and stop pulsing when reduced motion is asked for. Dates in room Insights follow your own way of writing them instead of always British. The browser bar and a home-screen app follow your theme instead of staying dark,, amber text that measured about 2:1 on the light theme is darkened, and the issue peek is named by the issue’s own title.',
    checked:
      'A new test turns theme colours into the browser bar colour. Lint, typecheck and knip are clean, and a React review of the diff found nothing above medium.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'A blocker declined in triage frees what waited on it',
    brief:
      'Declining an issue in triage, or marking it a copy, now tells whoever has the work it was blocking that they can start, as cancelling any other issue does.',
    summary:
      'An issue still waiting in triage can already block other work. Declining it, or marking it a copy of another, closes it, but the No longer blocked notice only went out when an issue was moved to Done or Cancelled on the board, so the person waiting on it was never told. Both triage decisions now send it, under the same rules: once, only to whoever has the waiting issue, and only when nothing else still blocks it. A code review also found smaller things fixed alongside: a withdrawn invitation with a malformed id is a plain not found, the stories list now leaves other people’s replies in the database instead of reading and dropping them, failed passkey checks and uploads that could not be cleaned up are logged, and every route now refuses an unknown time zone with the same error.',
    checked:
      'A new test declines one blocker and marks another a copy, and expects both waiting issues to be freed; it fails without the change. The invitation, passkey, sign-up, stories, forecast, cycle, saved view, triage and summary tests pass. A security review of the diff found nothing above low, and both lows were applied.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Every public page reread for slogans',
    brief:
      'The landing page, the start slides, How it works, the download page, sign-in mail and error messages now say plainly what happens, without slogans or promises nobody can keep.',
    summary:
      'A second writing pass, this time over every page a visitor sees and the mail Robis sends. The tagline “Never lose a change” promised more than any software should, so the page now says what it does: keep working offline. Dares, fragments built for effect and the same line about locks five times over are gone; the start slides say what each one shows; the new sign-in mail says who signed in, without a double hyphen; and where something fails without a reason from the server, the message now says that Robis could not finish it and to try again, in place of “Something went wrong”. A typo on How it works is fixed.',
    checked:
      'The start slide tests (titles of eight words or fewer, no dashes), the mail tests and the landing tests pass. Lint, typecheck and the changelog test.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Plainer words on the landing page',
    brief:
      'Three lines on the landing page now say what they mean instead of reaching for a slogan: the speed figure, the sync paragraph and the decisions heading.',
    summary:
      'A writing pass over the landing page found lines built like slogans: “Measured, not estimated”, “The why is the interesting half”, and a “not this, but that” sentence about merging. The speed figure now names where it comes from, the benchmark in this repository; the sync paragraph says what the data structure does with two edits; and the decisions heading says what the section lists: what Robis uses, and what it turned down.',
    checked: 'Read on the page after deploy. Lint, typecheck and the changelog test.',
  },
  {
    date: '2026-12-23',
    area: 'Site',
    title: 'Cobalt in place of indigo',
    brief:
      'The default look trades its indigo for cobalt: the Midnight and Daylight themes, the logo, the app icons and the landing page’s field.',
    summary:
      'Indigo on near-black is the colour half the tools built this year share, so Robis now uses cobalt instead. The Midnight theme, which every workspace starts on, and the light Daylight theme take it for buttons, selection and focus rings; the favicon, the home-screen icons, the shared picture cards and the landing page’s moving field follow, as they read the same colour. The other six themes are unchanged, and status, priority and label colours keep their meaning.',
    checked:
      'The theme tests hold every text colour and button label, hovered or not, to 4.5:1 in every theme, and pass: white on the new button is 5.2:1. The icons come from the same script as before with the new colour. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-23',
    area: 'Product',
    title: 'Rename a saved view',
    brief:
      'A saved view can now be renamed in place: Rename beside the view in use, where before it had to be deleted and saved again.',
    summary:
      'Changing a saved view’s name meant deleting it and saving the board again under the new one. Now, with a view in use, members see Rename beside Delete. It opens the name in place, already chosen, so typing replaces it; Enter keeps it, and Escape or Cancel lets it go. The view keeps its filters and layout, a name another view of the board already has is refused, and each rename is written to the audit log with the old and new name. Guests can still open views but not rename them.',
    checked:
      'An API test that a view is renamed with its filters kept and its name trimmed, that an empty name or one in use is refused, that a guest is refused, that another workspace gets a 404, and that the rename is audited with both names. The saved view tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Rename a view',
      where: 'A board’s saved views, Rename beside Delete',
      layers: [
        'Screen: Rename on the view in use, the name changed in place',
        'API: PATCH on a saved view, checked for its workspace and a free name, and audited',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Open a saved view from the palette',
    brief:
      'On a board, the command palette now offers its saved views: Open a saved view lists them, and typing a view’s name finds it straight away.',
    summary:
      'A saved view could only be opened from the list beside Mine and Filter. Now, on a board with saved views, the palette (Cmd K or Ctrl K) has Open a saved view, which lists them, and typing part of a view’s name finds that view without opening the list first. A view opens as it was kept: its filters, in its layout. Anyone who can read the board can open one; making and deleting views is still for members.',
    checked:
      'Unit tests that a board with no views offers nothing, that the list holds each view by name, that a search finds one view on its own and opens it, and that a guest may open one. The palette tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Views in the palette',
      where: 'The command palette, on a board',
      layers: [
        'Screen: Open a saved view in the palette, each view found by name',
        'Data: one read of the board’s views shared by the list and the palette',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Saved views keep their layout',
    brief:
      'A saved view now keeps how the board was laid out as well as its filters: board, table or timeline, the order, and the table’s sort and grouping.',
    summary:
      'A saved view kept only its filters, so a view meant as a table grouped by person opened as the plain board, and had to be laid out again each time. Now saving a view keeps the layout it was saved in: board, table or timeline, the board’s order, the table’s sort and grouping, and the timeline’s rows. Picking it opens the board that way. Only what the view uses is kept, so a table view does not carry the timeline’s rows. Two views may share a filter if they lay it out differently, and a view may be a layout alone, such as the timeline by status. The list says Unsaved view when the board is narrowed or laid out but not saved.',
    checked:
      'An API test that a view keeps its layout with only what its view uses, that a layout alone can be a view, that the same filter and layout twice is refused, and that a view name that is not one is refused. Unit tests that a layout keeps one order and leaves out defaults, and that it is read from and written to the address. The saved view and board view tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'View layouts',
      where: 'A board’s saved views, beside Mine and Filter',
      layers: [
        'Screen: picking a saved view opens it in its layout, and Save view keeps the layout in use',
        'API: saved views carry a layout, checked and kept with only what its view uses',
        'Database: a layout column on saved views (migration 0170)',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Saved views keep every filter',
    brief:
      'A saved view now keeps every filter it was saved with, including cycle, release, stuck, blocked, due and estimate, where before only status, priority, person and label were kept.',
    summary:
      'Saving a board view kept only four of its filters: status, priority, person and label. A view saved as Stuck, Blocked, Overdue, a cycle, a release or an estimate filter was kept with nothing in it, so picking it showed the whole board. A second such view was also refused, as if it showed the same issues as the first. Now every filter is kept and compared, so each of those views opens as it was saved. A view naming a cycle from another board, or a release from another workspace, is refused, as a label or person from elsewhere already was. Views saved before this fix lost those filters when they were saved and cannot be restored; saving them again fixes them.',
    checked:
      'API tests that views of stuck, overdue and blocked, no cycle and over-estimate work are each kept whole and told apart, that the same filter twice is still refused, and that another workspace’s cycle or release is refused. The other saved view tests still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Choose the table view’s columns',
    brief:
      'Columns above a board’s table view now hides the columns a board does not use, such as Estimate or Cycle, kept per board on this device.',
    summary:
      'The table view always showed eight columns, so a board that keeps no estimates or runs no cycles carried empty ones, and the titles were squeezed. Now Columns above the table opens a row of ticks, one for each column but the key and title, which always show. A column unticked is hidden, the rest keep their order, and the button says how many are hidden. Hiding the column the table is sorted by puts it back in the board’s order, since no header would show that sort. The choice is kept for that board in this browser. The list a phone shows is not changed.',
    checked:
      'Unit tests that the key and title cannot be hidden, that the columns shown keep the table’s order, and that what is kept is read back safely. The table, grouping and fold tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Table columns',
      where: 'A board’s table view, Columns above the table',
      layers: [
        'Screen: Columns, a tick for each column but the key and title, and a count of those hidden',
        'Device: the hidden columns kept per board in this browser',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Fold a group in the table view',
    brief:
      'A group in the board’s table view now folds to its heading, kept per board on this device, and the heading shows the group’s estimate total.',
    summary:
      'A grouped table showed every group open, so a long Done pushed the rest of the work down the page. Now the heading of each group folds it to one line, and again opens it. What is folded is kept for that board and that grouping on this device, so it stays folded after a reload. J and K step past a folded group’s issues, but an issue open in the peek keeps its place, so J and K there go on to the next one shown. Each heading also shows the group’s estimates added up, such as Todo 3 · ~6h, when its issues carry any. On a phone the list folds the same way.',
    checked:
      'Unit tests that folding and unfolding leave the list given alone, that what is kept is read back safely (not a list, not JSON, too long), that J and K skip a folded group, and that the estimate total adds up and is left out when there is none. The table grouping and board view tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Folded table groups',
      where: 'A board’s table view, grouped, each group’s heading',
      layers: [
        'Screen: a group heading that folds and opens its group, with its count and estimate total',
        'Device: what is folded kept per board and grouping in this browser',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Group the table view',
    brief:
      'A board’s table view can now be split into groups by status, priority, assignee or cycle, each with a heading and how many issues it holds.',
    summary:
      'The table view showed one long list, sorted by a column. Now Group by above it splits the list by status, priority, assignee or cycle. Each group has a heading with its count, and keeps the table’s sort inside it. Statuses run as the board’s columns do, priorities from urgent down, people by name and cycles by when they run, with no one, no priority or no cycle last. J and K step through the issues group by group, the grouping is kept in the page’s address so a link shares it, and it is dropped on leaving the table. On a phone the list is split the same way, with the choice beside its sort.',
    checked:
      'Unit tests for each grouping’s order and labels, that each group keeps the table’s order, that no rows make no groups, that the address is read and that leaving the table drops the grouping. The board view tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Table groups',
      where: 'A board’s table view, Group by above the table',
      layers: [
        'Screen: Group by status, priority, assignee or cycle, with a heading and count for each group',
        'Address: the grouping kept in the page’s address, so a link opens the table grouped',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Change an automation rule',
    brief:
      'An automation rule can now be changed in place: Edit opens it in the same form it was written in, and Try it works there too before saving.',
    summary:
      'Changing a rule used to mean deleting it and writing it again, which lost its runs and, for a webhook, gave it a new signing secret. Now Edit on a rule opens the rule form filled in with its name, trigger, condition and action. Try it on the last two weeks works on the change before it is saved, and Save the rule keeps its runs and its webhook secret. A rule made through the API with more than the form can show (two conditions, say, or a condition that matches part of a title) has no Edit, so a change never drops part of a rule unseen.',
    checked:
      'Unit tests that a rule the form can show comes back from the form unchanged, and that one it cannot show is not offered; an API test that a changed webhook rule keeps its signing secret. The automation tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Edit a rule',
      where: 'Automations page, Edit on each rule',
      layers: [
        'Screen: Edit on a rule, opening the rule form filled in, with Try it and Save the rule',
        'API: changing a rule keeps its runs and its webhook signing secret',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'The sandbox says what it cannot do before you try',
    brief:
      'In a visitor sandbox the Automations page now says up front that rules cannot be added there, instead of after a filled-in form is sent, and a rule’s buttons say when they fail.',
    summary:
      'A sandbox cannot add an automation rule or turn one off, since a rule acts on its own. The page used to find that out only when the form was sent. Now, in a sandbox, the new rule form keeps Try it on the last two weeks, which changes nothing, and in place of Add the rule says why not, with a link to create an account; the demo rule has no Turn off button there. For everyone, a rule’s Turn off, Turn on and Delete now say why when they fail, where before they did nothing. And the note a sandbox gets for anything it cannot do reads “A sandbox cannot do this” in place of “Not in a sandbox”.',
    checked:
      'A sandbox test that a refusal carries the new note, beside the test that every refused action is refused. The sandbox and automation tests still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'The demo workspace comes with an automation',
    brief:
      'A new demo workspace, and the visitor sandbox, now has one automation rule that has already run, so its Automations page shows what a rule does.',
    summary:
      'The Automations page of a demo or a sandbox used to be empty, and a sandbox cannot add rules, so a visitor never saw one work. Now a new demo starts with a rule, Urgent work gets a daily word, made before its board is filled. The rule runner meets the demo’s issues as they are filed, as it would anyone’s: it comments on the urgent one and passes over the rest. What it did shows those runs, and the comment is on the issue, posted by the rule. Demos made before today are unchanged.',
    checked:
      'A test makes a demo, runs the rule runner, and finds the one rule, one run that acted on the urgent issue and the rest passed over, and the rule’s comment on that issue. The demo and sandbox tests still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'See what an automation did',
    brief:
      'Each rule on the Automations page now opens to its last runs: what it did, to which issue, when, and why when it failed.',
    summary:
      'The Automations page counted a rule’s runs but never showed them, so a rule that failed said only that it had. Now What it did opens a rule to its last fifty runs, newest first. Each names the issue the change was to, with a link, says when, and carries the note when there is one: the person it assigns to has left, say, or a chain of rules stopped. The changes it looked at and passed over are folded away until asked for, so what it did and what went wrong stand out. A run whose issue has since been removed says so.',
    checked:
      'Tests through the API: runs name their issues newest first, matched or not; a removed issue leaves its run unnamed; a member is refused and a stranger does not find the rule. A unit test for which runs show first. The automation tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Rule runs',
      where: 'Automations page, What it did on each rule',
      layers: [
        'Screen: What it did on each rule, with its last runs, their issues and notes',
        'API: a rule’s runs now name the issue each change was to',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Try an automation before adding it',
    brief:
      'A new automation rule can be tried on the last two weeks first: Robis says how often it would have acted, and on which issues, without changing anything.',
    summary:
      'Writing an automation used to mean adding it and waiting to see what it did. Now the new rule form has Try it on the last two weeks. Robis looks back over the changes of the kind the rule listens for (issues filed, statuses changed or labels added) and judges each one with the same conditions a saved rule uses. It says how many there were, how many the rule would have acted on, and names up to ten of those issues with links. A status change is judged at the status it moved to and a label at the labels added, as the rule would have seen them; everything else is judged as the issue is now. Nothing is changed, nothing is recorded, and changing the form clears the answer so it never describes another rule. At most 500 changes are looked at, and it says so when there were more.',
    checked:
      'Tests through the API: a new-issue rule names the matching issues newest first; a status rule counts the move to review though the issue is done now; a label rule sees only the labels added; trying changes no issue, posts no comment and records no run; another workspace’s changes are not counted; a member is refused, a stranger is not found and an unknown trigger is turned away. Unit tests for the sentence it shows. The automation tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Try a rule',
      where: 'Automations page, the new rule form',
      layers: [
        'Screen: Try it on the last two weeks, with how often the rule would have acted and on which issues',
        'API: try a rule that is not saved yet, for whoever manages rules, changing nothing',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Pin a comment to the top of an issue',
    brief:
      'A member can pin one comment to the top of an issue, so the answer a long thread came to is the first thing anyone reads.',
    summary:
      'A long thread on an issue often settles on one comment: the workaround, the decision, the date the engineer comes. Finding it meant reading from the top. Now a member or admin can choose Pin in a comment’s actions, and the issue shows it above the thread, with who wrote it, who pinned it, its first two lines and a link down to it; in the thread it is marked Pinned. An issue has one pinned comment at most: pinning another takes its place, and Unpin, at the top or on the comment, clears it. Guests see the pin but cannot change it, as they cannot change the issue. Each pin and unpin goes in the workspace’s audit log, and everyone looking at the issue sees the change at once.',
    checked:
      'Tests through the API: a member pins a comment and a guest sees it with who pinned it; pinning another takes its place; pinning it again keeps who pinned it first; unpinning clears it; two pins at once leave one (the database also allows only one); a guest cannot pin or unpin; and a comment in another workspace is not found. The comment editing, link and reaction tests still pass. Lint, typecheck and knip.',
    feature: {
      name: 'Pinned comments',
      where: 'An issue’s comments, in each comment’s actions',
      layers: [
        'Screen: Pin and Unpin in a comment’s actions, the pinned comment above the thread and a Pinned mark on it',
        'API: pin and unpin a comment, for whoever may change the issue',
        'Database: when a comment was pinned and by whom, one an issue at most',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Change your email address',
    brief:
      'Your account page can now move your account to a new email address: a link goes to the new one, and the old one is warned with a way to stop it.',
    summary:
      'The email on your account could not be changed: the page said so. Now, under Profile, Change email address takes the new address and your password. Robis tells your old address (if you confirmed it) that a change was asked for, showing the new one only in part, and sends a link to the new address; you keep signing in with the old one until that link is opened, and you can stop the change from the account page meanwhile. Opening the link makes the new address the one you sign in with and the one Robis mails. Each link answers only the latest change you asked for, works once and lasts a day. If the new address already has a Robis account, the answer you see is the same and that address gets a note instead of a link, so this cannot be used to find out who has an account. Reset and confirmation links still sitting in the old mailbox stop working when the address changes. One address can be asked for at most three times a day, from any accounts, so nobody can fill a stranger’s inbox this way. The warning carries a “not me” link: as well as signing out everywhere, revoking API tokens and removing passkeys, it stops a change still waiting and puts back the address the account had before, if it moved in the last week (unconfirmed, until you confirm it again). A second move inside that week does not change which address that is, and for that week no other account can take the address you left. The “not me” links in other warnings stop a waiting change but do not undo one. To do this the account keeps the address from before the move for that week only, and forgets a change nobody confirmed once its link has died; a copy of your account includes both while they are kept. Visitor sandboxes cannot change the address. This uses the email addresses you give it, and no other personal data.',
    checked:
      'Tests through the API and the worker: the password is needed and your current address is refused; the old address is warned with the new one masked and the new one gets a link that moves sign-in once (signing in with the new address works and with the old one does not); asking again leaves the first link with nothing to confirm; stopping a change voids its link; an address with an account gets a note and no link while the asker sees the same answer; an unconfirmed old address is not warned; the warning’s link stops a waiting change, and after a change puts the old address back unconfirmed, even after a second move that week; another mail’s link does not undo a move; a reset link for the old address stops working; an address just left is kept from other accounts, and from sign-up (no link is sent for it, and a sign-up link made earlier cannot finish with it); the clean-up, run as the worker’s own database role, forgets a change after a day and an old address after a week; and a fourth ask for one address in a day is refused. Unit tests for the masked address and the mail words. The sign-in, reset, verification, not-me, passkey, token, two-factor, sign-up, export, deletion, trail and role tests still pass. A security review found no critical issues; its two high findings (a second move could make the warning put back the intruder’s first address, and reset links outliving a move) and five of its medium ones are fixed here. A step-up for two-factor accounts is left to match password changes, which do not ask for one either. Lint, typecheck and knip.',
    feature: {
      name: 'Change your email address',
      where: 'Account page, Profile',
      layers: [
        'Screen: Change email address under Profile on the account page, and a page that confirms the link',
        'API: ask for, stop and confirm a change of email address',
        'Database: the waiting address and when it was asked for, the address before, and which request a link answers',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'An email when how you sign in changes',
    brief:
      'A new password, two-factor turned on or off, new recovery codes, a passkey added or an API token made: each is emailed to you, with a link to undo every way in if it was not you.',
    summary:
      'Robis emailed you about a sign-in from a new browser, but not when someone already signed in changed how the account is reached. Now each of those is emailed to your confirmed address as it happens: the password changed or reset, two-factor sign-in turned on or off, recovery codes replaced, a passkey added or an API token made, naming the passkey or token and the time in UTC. If it was not you, the link in the mail signs out everywhere, revokes every API token and removes every passkey, after asking first; then reset your password. Each mail’s link stays good when a later one arrives, so a second change cannot bury the first warning, and using any one of them spends the rest. Taking a way in away (removing a passkey, revoking a token) is not mailed. The mail goes out with the record in your sign-in history and, if that record could not be written, is sent anyway. An address never confirmed gets none, so an account made with someone else’s address cannot fill their inbox. This uses the email address you already gave.',
    checked:
      'Tests through the API that a new token is mailed once by name without its secret, that its link signs out here and stops the token, that a new password is mailed and a revoked token is not, that an earlier mail’s link still works after a later mail and spends the later one, that an unconfirmed address gets nothing, that at most 20 such links are kept per account, and that the mail names a passkey on one line, says the time in UTC and, for two-factor turned off, to turn it back on. The new-browser, reset, verification, two-factor, passkey, token, trail and sign-in tests still pass. A security review found no critical or high issues; its points on one mail voiding another’s link, a mail lost when the trail could not be written, and mail to unconfirmed addresses are fixed here. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'Rename a passkey',
    brief:
      'Each passkey on your account page has Rename, so “Phone” can become “Work phone” without removing it and adding it again.',
    summary:
      'A passkey kept the name it was given when it was added, so two called “Laptop” could not be told apart without removing one. Now each has Rename beside Remove: the name becomes a field in place, Enter saves it and Escape leaves it as it was. Only the name changes; the passkey signs in as before. Your sign-in history records it as “Passkey Laptop renamed to Work laptop”, old name and new, since two can share a name. Another account cannot rename yours, and an empty name or one over 60 characters is refused.',
    checked:
      'Tests through the API that renaming trims the name, changes it in the list, records the old and new names in the sign-in history, and leaves the passkey signing in; that another account and an id that is not one get 404; and that an empty or 61-character name, or a field it does not know, gets 400. A security review found no critical or high issues; its points on the wording and the old name in the history are taken here. The earlier passkey tests still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'Sign out one session',
    brief:
      'Each other browser in Active sessions has its own Sign out, so a lost phone can be signed out without signing out everywhere else.',
    summary:
      'Active sessions on your account page could only sign out every other browser at once, so ending a lost phone also signed you out of your work laptop. Now each browser that is not this one has its own Sign out, which ends that session at once. The one you are using is marked This device and is ended by signing out as usual; another account’s session cannot be ended from yours, and either answers as if there were no such session. Your sign-in history records which browser was signed out, such as Chrome on macOS. The button for all the others now says “1 other session” or “3 other sessions” rather than “session(s)”.',
    checked:
      'Tests through the API that ending one of two other sessions signs out exactly that browser and keeps this one and the other, that the trail names the browser, that this session cannot be ended this way, that another account’s session is refused the same way and stays signed in, and that it needs you signed in and a real session id. A security review found no critical, high or medium issues; a second click on Sign out no longer shows an error. The earlier session tests still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Find a setting on your account page',
    brief:
      'Your account page opens with Jump to a setting, its sections now sit in four groups, and the command palette finds every one of them by name.',
    summary:
      'The account page had grown to twenty sections in the order they were built, so Time off sat after Quiet hours and the calendar feed among the sign-in settings. Now they follow four groups: you (profile, picture, status, saved replies, local time, language, phone tabs, time off), signing in (password, two-factor, passkeys, sessions, API tokens, sign-in history), being told of things (notifications, quiet hours, weekly summary, calendar feed) and your data (a copy of your account, deleting it). Jump to a setting, folded under the page title, lists them by group and goes straight to one. The command palette, which found three of these, now finds all twenty by name or by words such as “2fa”, “export” or “holiday”, marked Account. In a visitor’s sandbox it offers only the four its account page has: picture, local time, language and time off.',
    checked:
      'Tests that every section the list names is on the page under the same id and in the same order, that every section of the page is in the list with an id to jump to, that none is listed twice, and that the palette still offers status, quiet hours and saved replies by their earlier names and words. Tests that the palette offers every section in an account and, in a sandbox, exactly the four its page has. Checked live on robis.me after the deploy that the account page and What’s new answer. The account journeys find sections by id, so the new order does not move them. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'Download a copy of your account',
    brief:
      'Your account page can hand you one JSON file with the details Robis keeps on your account, after your password.',
    summary:
      'There was no way to see in one place what Robis holds about you. Now A copy of your account, near the end of your account page, asks for your password and saves a JSON file with the details kept on the account itself: your name, address, username and settings (status, quiet hours, time off, weekly summary), the workspaces you are in with your role and your profile in each, where you are signed in now, your API tokens, passkeys and two-factor sign-in by name and date, your notification choices, saved replies, the boards you watch, whether you have a calendar feed, and your sign-in history, newest 10,000 entries, with a line saying whether any older ones were left out. It never holds a password, a hash, a token, a passkey key or the calendar link. Your pictures and notifications are not in it, nor the issues, comments and messages you wrote: those belong to their workspace, and its owner or admin can export them. Each copy goes into your sign-in history, a few may be made an hour, and a visitor’s sandbox cannot make one. This reads personal data and hands it only to the account holder; it is not a claim of compliance with any law.',
    checked:
      'Tests through the API that a wrong password is refused without a word of the account, that the copy holds the account, its workspace and role, a token by name and the workspace it is kept to, sessions, a saved reply, time off, a watched board and the trail, that it holds no token secret, password hash or any field named for a hash, key or credential, that it holds nothing of another member of the same workspace, and that the copy is recorded in the account’s own trail and ends with that entry; the sandbox test refuses it with the other refused routes. A security review found no critical or high issues; its points on wording that claimed everything, a trail cut without saying so, and reading while holding the trail’s lock are fixed here, and wrong passwords counting toward the hourly limit is kept on purpose. Lint, typecheck, knip and docs:links. Not yet seen in a browser: the visitor sandbox cannot make a copy.',
    feature: {
      name: 'A copy of your account',
      where: 'Account page, A copy of your account',
      layers: [
        'Screen: a password field and Download a copy, which saves robis-account-<date>.json',
        'API: POST /me/export checks the password, records the copy in your trail and answers no-store',
        'Database: each read names its columns, so no secret column can come along',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'The worker and the live gateway no longer read password hashes',
    brief:
      'The two background services that look people up may read every column of an account but the password hash, which only the API needs.',
    summary:
      'The worker, which sends mail and notifications, and the realtime gateway, which serves live documents, each connect to the database as a role of their own with only the grants their code uses. Both could still read whole rows of the people table, password hashes included, though neither ever needs one. Now each may read every other column and is refused the hash. The list is read from the schema, so a column added later is readable without a change to the grants, and the hash stays out. Nothing changes for anyone using Robis; it narrows what either service could give away if it were ever misused.',
    checked:
      'A test that, connected as each service, reading the hash is refused, a select of every column is refused, and reading names, addresses and deleted marks works. The suites that run as those services (mail, sign-in alerts, notifications, nudges, pushes, Sapha, weekly summaries, due reminders, token warnings and live documents) still pass. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'An email a week before a token stops',
    brief:
      'When one of your personal access tokens is a week from stopping, you get one email naming it, so a script that uses it can get a new one in time.',
    summary:
      'A token made for 30, 90 or 365 days stopped on its day without a word, and whatever used it simply began to fail. Now the worker looks each hour for tokens that stop within the next seven days and emails each owner once, to the address on their account: the token’s name, the day it stops, and a link to the account page to make a new one. The token itself is never in the mail. Nothing is sent for a token that never stops, one already revoked or stopped, or an account that was deleted; an address not yet confirmed hears once it is, if the token has not stopped by then; and the mail checks again when it is sent, so a token revoked in between says nothing. Each token is marked as it is told, so no one hears twice. On the account page, a token in its last week says “stops in 3 days” in amber instead of its date. This uses the email address you already gave and stores only the time the reminder went out.',
    checked:
      'Tests through the worker scan and the mail queue that a token eight days from stopping is not told, one three days away is told once with its name and the account link, and a later scan does not tell it again; that a token that never stops, one that stops later and a revoked one are not told; that a stopped one is not told; that an unconfirmed address hears nothing until it is confirmed and then hears once, and a token revoked after the mail was queued and a deleted account hear nothing; that the mail keeps the name to one line and gives the day in full in UTC; and that the token line gives the date until the last week and whole days left within it. A security review found no critical or high issues; its point that an unconfirmed owner would never be told after confirming is fixed here. The earlier token and account deletion tests still pass. Lint, typecheck, knip and docs:links. Not seen in an inbox: the visitor sandbox cannot make tokens.',
  },
  {
    date: '2026-12-22',
    area: 'Security',
    title: 'Keep a token to the workspaces it is for',
    brief:
      'A personal access token can be kept to some of your workspaces; anywhere else it is refused as if it were no token.',
    summary:
      'A personal access token acted as you in every workspace you are in, so a script written for one workspace could read the others. Now, when you make a token on your account page, Where it reaches lets you choose Only some and tick the workspaces it is for. Anywhere else it is refused with 401, as if it were no token at all, and that refusal does not count as a use. Each workspace you tick must be one you are in now; one you are not in, or one that does not exist, is refused in the same words, so the answer names no workspace. The token list says where each one reaches, and the account trail records how many workspaces a token was kept to, never which. Leaving a workspace, or being removed from it, takes it off your tokens, so coming back later does not wake them; a token kept to that workspace alone is revoked, and your account trail says why. Tokens made before this reach every workspace, as they did. This narrows what a token can do; it is not a claim that a token is safe to share.',
    checked:
      'Tests through the API that a token kept to one workspace reaches it and is refused in another without being marked used, that a repeated workspace is kept once, that one left out reaches every workspace, that a workspace its maker is not in and one that does not exist are refused in the same words and make no token, that an empty list is refused, that leaving a workspace takes it off a token and revokes one kept to it alone, so neither reaches it after rejoining, with the reason in the trail, and that the trail records the count and not the id; and that the token line names the workspaces, counts one not among yours and says nothing while your workspaces load. A security review found no critical or high issues; its points on leaving and rejoining, the wording and the loading state are fixed here. The earlier token tests still pass. Lint, typecheck, knip and docs:links. Not yet seen in a browser.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Move an issue to when its assignee is back',
    brief:
      'On an issue whose assignee is away on its due day, one click moves the day to the first working day they are back.',
    summary:
      'The issue page said “Ana is away on the day it is due.” and left the rest to you. Now, for whoever may change the issue, the line ends with Move to Tue 12 Jan: the first working day after the break that takes in the due day, a weekend between two days away counting as part of it. It moves the day as picking it would, so if other issues wait on this one with due days of their own, you are then offered to move those by the same working days.',
    checked:
      'Tests that the day is the first working day after the break that takes in the due day (a Friday and the Monday after being one break), and that there is none when the assignee is not away that day, or with no assignee or no due day. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox, away on Thu 24 Dec: WR-25, due that day, read “Visitor is away on the day it is due. Move to Fri 25 Dec”, and the button moved it to 25 Dec and the line went.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Board cards say when the assignee is away on the due day',
    brief:
      'An open card whose assignee said they are away on its due day carries an Away mark beside the date.',
    summary:
      'The issue page already said when an issue’s assignee is away on the day it is due, but on a board that meant opening each card. Now an open card shows a small Away mark beside its due date when that is so, and pointing at it, or a screen reader, says who: “Ana is away on the day it is due.” Done and cancelled cards stay quiet. It reads the days away people add on their account page, which only members see, so a guest’s board shows no mark.',
    checked:
      'Tests that the mark speaks for an open card whose assignee is away that day, and stays quiet once finished, on another day, with no due day, unassigned, or with no days away known. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox, away today and Thu 24 Dec: WR-14, WR-15 and WR-25 carried Away beside their due dates, titled “Visitor is away on the day it is due.”, and no other card did.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Move what falls due while you are away',
    brief:
      'One button on the home page moves each of your issues due on a day away to the first working day you are back, with Undo.',
    summary:
      'Needs you, on the home page, already said which of your issues fall due on a day you said you are away. Now it ends with Move to when I am back: each of those issues moves to the first working day after its own break, so one due in the middle of a week off goes to the Monday you return, and a weekend between two days away counts as part of the break. It says what it did, “Moved 2 issues to Tue 29 Dec.”, with an Undo that puts each due day back. Each issue moves on its own, so if one cannot be changed the rest still move and the note says how many did not. Workspace days off are not counted, since the list reaches across workspaces.',
    checked:
      'Tests that each issue goes to the first working day after its own break (a Friday and the Monday after are one break), that days already past and no days away move nothing, and the three ways the note says what moved. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: with WR-14 due today and WR-15 due Thu 24 Dec, both days away, the button said “Moved 2 issues to the first day back from each break.” (Wed 23 and Fri 25 Dec), and Undo said “Put 2 back.” and brought the note and the button back.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Issues due to you in your calendar app',
    brief:
      'Your calendar feed can carry the open issues assigned to you, each as an all-day event on its due day.',
    summary:
      'The calendar feed on your account page gave any calendar app your meetings. Now it has a switch, Add issues due to you: when it is on, each open issue assigned to you with a due day shows as an all-day event on that day, titled with its key and linking back to it. Done and cancelled issues, archived boards, issues still in triage, workspaces you have left and workspaces that ask for two-factor sign-in before you have it are left out, the same as for meetings. It is off by default, so an address you already shared shows no more than it did; it carries issue keys and titles, which is why the switch is yours to turn on. A new address keeps the choice.',
    checked:
      'Tests that the feed shows no issues until the switch is on, then only the owner’s open issues with a due day as all-day DATE events ending the next day (also across a month end), that a finished issue drops out, that a new address keeps the choice and turning it off removes them, that a left workspace or one needing two-factor shows none, and that the switch needs a feed, a signed-in owner and nothing but its one field. Lint, typecheck, knip and docs:links. Deployed to robis.me with its migration; not seen in a browser, as the visitor sandbox has no calendar feed (it refuses to make one).',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Workload says who is away this week',
    brief:
      'Each person’s load in Insights says how many working days they are away in the week ahead.',
    summary:
      'Workload set each person’s open issues against the busiest, with what is overdue, due this week or urgent, but a load reads differently for someone away half the week. Now the words under a person’s bar add “away 2 days this week” when they are, counting the working days they said they are away in the seven from today; a day away on a weekend does not count. It reads the days away people add on their account page, which only members see.',
    checked:
      'Tests that the count takes working days away in the seven days from today and leaves out weekends, days past the week and anyone with no days away. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox, away today and on Thursday: the visitor’s load read “4 due this week · away 2 days this week”.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'See what falls due while you are away',
    brief:
      'Needs you, on the home page, says which of your issues are due on a day you said you are away.',
    summary:
      'Adding days away did not say what they clashed with, so an issue could fall due in the middle of a holiday unnoticed. Now, under the issues assigned to you in Needs you, a line names those due on one of your days away from today on, such as “Due while you are away: WR-25 (Thu 24 Dec)”, three at most and how many more, so each can be moved or handed on before you go. It reads the issues Needs you lists, those due soonest.',
    checked:
      'Tests that the line names issues due on a day away from today on, not those due on other days, past days away or with no due day, three by name and then how many more, and says nothing with no days away. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox, away today and on 24 December: Needs you said “Due while you are away: WR-14 (Tue 22 Dec), WR-25 (Thu 24 Dec), WR-15 (Thu 24 Dec).” That check found a key broken over two lines at its hyphen, so each key and its day now keep to one line.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Pause pushes until you are back',
    brief:
      'On a day you said you are away, pausing pushes offers “Until I am back”, which ends at nine in the morning of your first working day back.',
    summary:
      'Pausing pushes offered an hour, four hours or until morning, so a day off meant pausing again each evening or turning pushes off and remembering to turn them on. Now, on a day you said you are away, your account page offers one more choice, “Until I am back (Mon 11 Jan)”: pushes start again at nine in the morning, on your device’s clock, of the first working day after your days away, a weekend inside a break counted as part of it. Notifications still reach your inbox meanwhile. It is offered only while you are away and only when you are back within a week, the longest a pause may run.',
    checked:
      'Tests that the pause runs to nine in the morning of the first working day back, a weekend after a Friday away counted in, and that it is not offered when you are not away today, have no days away, or are back further off than a week. Lint, typecheck, knip and docs:links. Not yet seen in a browser: the visitor sandbox’s account page has no pushes to pause.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Know who is away before you write to them',
    brief:
      'A direct conversation says when someone in it is away, and the people suggested for an @mention say so too.',
    summary:
      'Writing to someone on holiday meant waiting on a reply that was not coming. Now a direct conversation says, above the box, when someone in it is away: “Ana is away today, back Wed 23 Dec.”, or each name when more than one is. And when you start an @mention, in a room, a post, a comment or a space’s thread, the people suggested show “Away today” with the day back, or “Away tomorrow”. Both read the days away people add on their account page, which only members of the workspace see.',
    checked:
      'Tests for the line above a conversation: one person away with the day back, each named when more than one is, and nothing when nobody is. The suggestions use the line already tested for name hovers. Lint, typecheck, knip and docs:links. The visitor sandbox holds one person, and neither shows you to yourself, so a browser journey in CI checks both instead: with Ben away today, Ada’s @mention suggestion for him said “Away today”, and her conversation with him said he “is away today, back” on his day back.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'See who is away on the People page',
    brief: 'The People page marks who is away today, and when they are back, or away tomorrow.',
    summary:
      'Days away showed on the calendar, on name hovers and when assigning work, but not on the list of who is in the workspace. Now the People page puts a small mark beside each name: “Away today, back Wed 23 Dec” or “Away tomorrow”, by the same rule as the line on name hovers. Only members see it; a guest’s list shows no days away.',
    checked:
      'The mark uses the line already tested for name hovers: away today with the day back, a weekend inside a break counted as part of it, or away tomorrow. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: the visitor, away today, showed “Away today, back Wed 23 Dec” beside their name.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'See who is away when you assign and date an issue',
    brief:
      'The assignee list on an issue says who is away today or tomorrow, and an open issue’s page says when its assignee is away on the day it is due.',
    summary:
      'An issue could be due on a day its assignee had said they would be away, and nothing pointed it out until the day came. Now, under the due day on an open issue’s page, a line says so, such as “Ana is away on the day it is due.”, so the day can be moved or the work handed on in time. It reads the days away people add on their account page, which only members of the workspace see, and it goes once the issue is done or canceled. The assignee list on the issue page marks who is away too, such as “Ana (away today, back Mon 11 Jan)” or “Ben (away tomorrow)”, so work is not handed to someone who is not there.',
    checked:
      'Tests that the line shows when the due day is one of the assignee’s days away, and not for another day, no due day, nobody assigned or no days away; and that a name in the assignee list says away today with the day back, or away tomorrow, and is just the name otherwise. Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: with the visitor away today and on 24 December, an issue due on the 24th said “Visitor is away on the day it is due.” and the assignee list read “Visitor (away today, back Wed 23 Dec)”. That check found the issue page’s lists set every word in capitals by style, which would also have changed people’s names, so priorities are now cased in their words instead.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Plans work round days away',
    brief:
      'A new plan dates each person’s tasks round the days they said they are away, and says whose days it worked round.',
    summary:
      'A plan already stepped over weekends and the workspace’s days off, but not over a teammate’s holiday, so their tasks could be due on days they were not there. Now the planner reads each person’s time off: their tasks start after a day away and run on past it, half days included, and a task that waits on theirs waits too, while everyone else carries on. The review says whose days it worked round, such as “Days away worked round: Ana (2 days)”, counting only days between that person’s first task starting and their last ending. Each person’s lane names their days away while the plan runs, and the plan’s length is now given in working days. A day away on a weekend or on a day off changes nothing, and the due days filed on the board match the dates shown.',
    checked:
      'Tests that days away push a person’s tasks on and hold up what waits on them but not anyone else, that a half day starting on a day away starts after it, that due days step over weekday days away only and count a day off and a day away on the same day once, that the filed plan carries those due days, that a task waiting on someone away waits across their day away, for turning a date into a plan’s working day, and for the note naming who was away. A code review (no critical or high findings; the note no longer counts days away before someone’s work begins, and the review reads days off as the planner does). Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: with the visitor away on 24 December and the workspace off on Christmas Day, a calculator plan starting Wednesday 23 December ran its first task, a day and a half of design, to Monday 28 December, and the review said “Days away worked round: Visitor (1 day)”; after the next build the visitor’s lane read “Away Thu, Dec 24” and the plan “about 14.5 working days from start to finish”.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Say when you are away',
    brief:
      'Add your holiday and other days away on your account page; your teammates see who is away on the calendar and when they point at your name.',
    summary:
      'Knowing a teammate was on holiday meant asking or remembering. Now your account page has Time off, where you add the days you are away one at a time and take them out with a cross, up to 60. The members of the workspaces you share, not guests, see them: the calendar names who is away each day (the count when more than one, with the names on hover), and pointing at your name says “Away today, back Tue 12 Jan” or “Away tomorrow”, a weekend inside a break counted as part of it. Past days drop off as you save, only days from yesterday on are shown to anyone, and deleting your account empties the list. Your days away are personal; they are shown only to the members of workspaces you share.',
    checked:
      'API tests that you set and read your days away, each once and in order, past ones dropped; that a teammate sees the days ahead, and a guest or someone outside the workspace sees nothing; that a day that is not one, a word, more than 60 days or no session are refused; and that deleting an account empties them. Tests for when you are back (a weekend inside a break is part of it), for the line beside a name, and for who is away on a day. A security review (no critical or high findings; guests no longer see days away, and past days no longer fill the list). Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: saving 10, 23 and 24 December kept the two days ahead, and the calendar named the visitor as away on both, beside Friday’s day off. Time off is now offered on a sandbox’s account page too, since only its own workspace sees it.',
    feature: {
      name: 'Time off',
      where: 'Your account page, Time off; seen on the calendar and on name hovers',
      layers: [
        'Screen: a Time off section to add and remove days, who is away on each calendar day, and away lines on name hovers',
        'API: your own days, each once and in order, and each member’s days ahead on the member list',
        'Database: a list of days on your account, at most 60, emptied when it is deleted',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Keep the workspace’s days off in one place',
    brief:
      'An admin lists the workspace’s public holidays and other days off once; the calendar marks them, new plans start with them and due days moved along with what they wait on step over them.',
    summary:
      'Days off were typed into each plan again, and moving the issues that wait on a late one counted a holiday such as New Year’s Day as a working day. Now an admin keeps the workspace’s days off on the People page, picked one at a time and taken out with a cross, up to 60. A new plan starts with those from its start day on, still to change for that plan alone, and moving what waits on an issue counts and steps over them as it does weekends, so 29 December moved four working days lands on 5 January when 1 January is off. The calendar marks each one as a day off and shades it as it does a weekend.',
    checked:
      'API tests that an admin sets the days, each once and in order, that a member reads them, that clearing them works, that a member may not set them and an outsider finds nothing, and that a day that is not one, a word, or more than 60 days are refused; that moving what waits steps over a workspace day off. Tests for adding and counting working days with days off, for which of the workspace’s days a plan starts with, and for the activity line. A security review of the route (no critical or high findings; the cap of 60 is now kept by the database as well as the route) and a review of the screens (saving keeps focus and the day typed in). Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: three days added on the People page came back in order with the year, focus stayed in the date box after each add and removal, the calendar marked Friday 25 December as a day off, and a new plan started with 25 December and 1 January and dated its tasks around them.',
    feature: {
      name: 'Workspace days off',
      where: 'The People page, for admins; used by Plan a project and Move what waits',
      layers: [
        'Screen: a Days off card to add and remove days, plans that start with them, and days off marked on the calendar',
        'API: an admin route that keeps them in order, and moves of waiting due days that step over them',
        'Database: a list of days on the workspace, the change recorded with how many',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Move what waits on an issue when its due day slips',
    brief:
      'Moving an issue’s due day later offers to move the issues waiting on it by the same number of working days, once you have seen which.',
    summary:
      'When one piece of work slips, everything waiting on it slips too, and moving each due day by hand meant finding them all first. Now, when an issue’s due day is moved later on its page, Robis looks for the open issues with a due day that wait on it, however far round the chain goes, and offers to move them by the same number of working days, weekends skipped, naming the first few. Nothing moves until you say so, and leaving them is one tap. Each issue is moved only if it is still due on the day you saw, so pressing twice, or someone editing one meanwhile, does not move it twice; each move is in that issue’s history as an ordinary change. Moves of more than 60 working days are not offered, and at most 100 issues move at once.',
    checked:
      'API tests for which issues are offered (open, dated, waiting however far round, soonest first; not finished work, undated work or unrelated issues), for moving by working days, for a second send and a repeated issue moving nothing again, for a guest who may look but not move and an outsider who finds nothing, and for refusing moves of no days, too many days, part days, no issues or a day that is not one. Tests for counting and adding working days. A security review of the route (no critical or high findings; an edit landing during a move is now seen rather than overwritten, and two moves of the same issues queue instead of deadlocking). Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: moving the first task of a 20 task plan from Tuesday to the next Monday offered its 11 waiting issues, naming three; Move them moved all 11 by 4 working days (29 December to 4 January, the weekend skipped), and the list read the new days afterwards.',
    feature: {
      name: 'Move what waits',
      where: 'An issue’s page, after moving its due day later',
      layers: [
        'Screen: an offer under the due day naming the issues that wait on it, to move or leave',
        'API: lists the open dated issues waiting on it and moves those still due as seen, by working days, in one transaction',
        'Database: blocked by links followed however far round, each move recorded in the issue’s history',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'See when each sub-issue is due and who has it',
    brief:
      'An issue’s list of sub-issues now shows each one’s due day and who has it, and counts those running late beside how many are done.',
    summary:
      'An issue split into sub-issues, such as a plan added from the planner, listed each part with only its key, title and status, so finding out whether the work was on time meant opening every one. Now each row shows its due day the way cards do (louder as it nears, marked once it has passed) and the face of whoever has it, and the heading counts those past their day and not yet done or cancelled beside the number done. On a phone the due days are left off to keep rows on one line.',
    checked:
      'API tests that a parent lists each sub-issue’s due day and assignee, and empty ones as none; a test for which sub-issues count as late (past their day and not done or cancelled; due today is not late). Lint, typecheck, knip and docs:links. Checked on robis.me in the visitor sandbox: a filed plan’s 20 sub-issues listed in order, each with its due day, the nearest ones marked as soon, and its assignee’s face.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Plan a project from a description of the app',
    brief:
      'Describe the app and who is building it, answer a few questions, and get the tasks, who does each, what waits for what and a finish day, to change before it goes on the board as an issue with its tasks as sub-issues.',
    summary:
      'Plan a project, on a board, from the command palette or by asking Sapha (“plan a calculator app on Web”), takes a sentence or two about the app and the people building it, each with the kinds of work they do: design, front end, back end or testing. A planner trained here, with no paid service behind it, picks the parts the app needs, asks about the ones it is unsure of (at most five questions, the least sure first), and lays the work out contract first, so the front end builds against an agreed API instead of waiting for the back end. The plan shows one lane per person, each task placed in time with what it waits for and why, and the tasks that set the finish day marked. Titles, people, days and waits can all be changed, a wait that would make a loop is not offered, and the dates follow every change. Work starts on the next working day unless another is picked, and each task is due on the working day it should end, skipping weekends and any days off added, such as public holidays, so the plan shows on the board’s timeline; clear the day to add it undated. Adding it makes one issue with every task as a sub-issue, assigned, estimated, dated and linked by blocked by, in the plan’s order on the board and in their keys, all in one step or not at all; sending the same plan twice adds it once. The planner sees member ids and roles, never names.',
    checked:
      'The planner’s own tests and an evaluation on descriptions it was not trained on, with its figures and their limits in robis-ml/README.md (it picks parts less well than a keyword list before questions and about as well after them; its waits beat the fixed template). API tests for drafting (members only, a down or refusing planner), for filing (order, assignees, estimates, due days, links, notes), and for refusing a loop, an unknown wait, an outsider, a token, another workspace’s board and a second copy, with a task waiting on more than 20 others, and that the tasks land in the plan’s order. Tests for working days, days off and due days (including that 30 February is not a day), for the review step’s schedule, edits, drafting again after more answers and request, and for Sapha and its assistant reading the request. A security review of the routes (no critical or high findings; the double submit and live update findings fixed) and a review of the screens (Enter no longer files the plan early, and more answers keep edits). Checked on robis.me in the visitor sandbox: a calculator app drafted, its two questions answered, reviewed and added as an issue with 15 sub-issues, which showed the tasks in reverse order; after the fix, a booking site opened from the command palette, its three questions answered and added with 20 sub-issues, keyed and stacked on the board in the plan’s order, each due on its working day from the next working day and the issue due on the last. Adding 25 December and 1 January as days off to a blog plan moved its finish from Thursday 31 December to Monday 4 January, both shown as removable days. Lint, typecheck and knip.',
    feature: {
      name: 'Plan a project',
      where:
        'A board’s Plan a project button, the command palette on a board, or ask Sapha to plan an app',
      layers: [
        'Screen: describe the app and pick people and roles, answer the questions, then a lane per person to edit before adding it to the board',
        'API: a draft from the planner, asked with member ids and roles only; filing checks order, people and waits and adds everything in one transaction',
        'ML: a planner trained on written descriptions picks the parts, asks what it is unsure of, and orders the work with the waits between tasks',
        'Database: an issue, its tasks as sub-issues with estimates and due days, and blocked by links between them',
      ],
    },
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'Move between meetings on the calendar with the arrow keys',
    brief:
      'With a meeting on the calendar in focus, the arrow keys go to the meeting above or below it that day, or on the nearest day beside it.',
    summary:
      'Getting from one meeting to another on the calendar by keyboard meant pressing Tab through every meeting of the week in turn. Now, with a meeting in focus, Up and Down go to the meeting before or after it on the same day, and Left and Right go to the nearest day either side that has a meeting, landing on the one closest in time of day, as a calendar app does. Empty days are skipped, and at the week’s edges the key does nothing. Enter still opens the meeting’s card. With Alt held the arrows still step through the chat rooms, and the ? list on the calendar names the new keys.',
    checked:
      'Tests for which arrow is which step and that Alt, Shift, Command or Ctrl leave it alone; for going along a day by time and stopping at its ends; for skipping empty days, landing on the meeting nearest in time and taking the earlier of two equally near; for two meetings at the same time; and that the ? list matches what the keys do. Lint, typecheck and knip. Not checked in a browser.',
  },
  {
    date: '2026-12-22',
    area: 'Product',
    title: 'A message of emoji alone is shown large',
    brief:
      'In chat rooms and direct messages, a message of one to three emoji and nothing else is now shown larger.',
    summary:
      'A lone 👍 or 🎉 sent as an answer sat at the size of words and was easy to miss among longer messages. Now a message of one to three emoji, with nothing beside them but spaces, is shown about twice as large, as WhatsApp and Slack show it. An emoji made of several parts (a skin tone, a flag, a family, a keycap) counts as one. Any word, digit or mark keeps the message at the usual size, as do symbols such as © that are drawn as text. Its Edited and Pinned marks stay small.',
    checked:
      'Tests for which messages are shown large (one to three emoji, with spaces; four or more; emoji of several parts; a heart written as an emoji; words, digits, marks and text symbols; an empty message) and for the classes either way, with lint, typecheck, knip and docs:links. Not checked in a browser.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Join a meeting from its card on the calendar',
    brief:
      'A meeting’s card on the calendar now has a Join button when the meeting has a link, until the meeting is over.',
    summary:
      'Pressing a meeting on the calendar opens a card with its time, its repeats and your answer, but joining it meant going on to the Meetings page or waiting for the top bar’s Next up. Now the card has a Join button whenever the meeting has a link and is not over yet, as a calendar app’s event card does; it opens the link in a new tab. The week the calendar reads now carries each meeting’s link, which anyone who may read the workspace’s meetings already sees on the Meetings page.',
    checked:
      'Tests for when the card offers Join (a link before the meeting and while it runs; none without a link or once over) and for the week’s meetings carrying their link over HTTP, run in CI. Lint, typecheck, knip, docs:links and the API reference regenerated.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Join the meeting starting now from the palette',
    brief:
      'When a meeting with a join link is under way or about to start, the palette offers Join first, saying how soon.',
    summary:
      'The Join for a meeting lived only on the top bar’s Next up, which steps aside when the bar is short of room. Now, from a few minutes before a meeting with a link starts until it ends, the palette (Command-K) leads with a Now line, Join and the meeting’s name, saying “in 5 min” or “20 min left”. Enter opens the link in a new tab. It finds the same meeting as Next up, in any of your workspaces, and also answers to words like call, video and meeting. With nothing to join, there is no Now line.',
    checked:
      'Checked in the browser with a meeting made to start five minutes on: the palette opened on Now, Join Launch go/no-go, in 5 min, and typing call found it; the meeting was then deleted. Tests for which meeting can be joined (under way, a few minutes off, further off, no link, over), the command and its place above recent issues, lint, typecheck and knip.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'M starts a new meeting on the calendar',
    brief:
      'On the calendar, M opens a new meeting, as C does in Google Calendar, for anyone who may schedule one.',
    summary:
      'Making a meeting from the calendar meant reaching for the New meeting button or drawing on the week. Now M opens the same form from the keyboard, its title ready to type in. C, which Google Calendar uses, already starts a new issue everywhere in Robis, so the calendar takes M for meeting. It works only for people who may schedule meetings, never while typing or with a dialog open, and the ? list on the calendar names it beside J, K and T. The New meeting button says so in its tip and to screen readers.',
    checked:
      'Checked in the browser on the calendar: M opened Schedule a meeting with an empty title in focus, Escape closed it, and ? listed the key under On the calendar. Tests for the key with and without Command or a held key, the ? list matching what each key does, lint, typecheck and knip.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Every room in one list when the tabs run out of room',
    brief:
      'When a workspace has more rooms than fit across the chat, a small arrow after the tabs lists them all, with what waits in each.',
    summary:
      'With many rooms, or a narrow chat, the tabs ran past the edge, and a room out of sight could only be found by scrolling them sideways. Now, whenever any tab is out of view, an arrow after the tabs opens a list of every room in the same order, #general first, each saying whether it is pinned, muted or has messages waiting, with a tick by the open one. Picking a room opens it. While every tab fits, the arrow is not there. The faded edge that hints at more tabs also now shows as soon as the rooms load, where before it waited for the tabs to be scrolled.',
    checked:
      'Checked in the browser on a fresh load with the chat at 300 pixels: the arrow appears, lists #general with a tick then #design and #launch, and picking #design opens it; at 480 pixels the arrow is gone. Lint, typecheck, knip and the tests the change touches.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Alt-Up and Alt-Down move between chat rooms',
    brief:
      'With the chat open, Alt-Up and Alt-Down open the room before or after this one, along the tabs, as in Slack.',
    summary:
      'Moving between rooms by keyboard meant tabbing to the room tabs first, and Alt-Shift-Down only went to rooms with something new. Now, whenever the chat is open, Alt-Up opens the room before this one and Alt-Down the one after (Option on a Mac), in the order the tabs show them: #general, then pinned rooms, then rooms with messages waiting. It goes round from the last room to the first, and held down it keeps stepping. In the message box with words in it the keys are left alone, as there they move the caret. It is listed with the other keys on ?.',
    checked:
      'Tests that Alt with the down arrow steps forward and with the up arrow back, that Shift, Command, Ctrl or another arrow do nothing, that the step follows the tabs and goes round at either end, starts from the first room when none is open, and has nowhere to go with one room, and that ? lists it. Lint, typecheck, knip and the tests the change touches.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'The time now beside the calendar’s hours',
    brief:
      'On this week’s calendar the time now sits in the column of hours, level with its red line, so it no longer covers a meeting.',
    summary:
      'The time now was drawn on the grid at the end of its red line, so in the evening it sat on top of whatever meeting was on, and a meeting at that hour lost its name under it. Now the time sits in the column of hours, in red, level with the line, and takes the place of the hour label it would cover, so the two never print over each other. The line itself still runs across today, with its dot.',
    checked:
      'Tests that the time sits where now is in the window, is not shown before or after it or on another day, takes the place of the hour it would print over, both neighbours when the hours are short, and leaves the hours alone at half past when there is room. White on the red is 4.7 to 1. Checked in the browser. Lint, typecheck, knip and the tests the change touches.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'The calendar’s week on one screen',
    brief:
      'The calendar’s week now fits on one screen: it shows the working day, widened for early or late meetings, and folds busy due days under +N more.',
    summary:
      'The week view was a box of all 24 hours to scroll, opened at seven in the morning, so a week could not be taken in at a glance. Now it shows the working day, eight to seven, widened to take in the week’s earliest and latest meetings and the hour now, and the hours share out the height the screen has. Due issues show two a day, with +N more to see the rest and Show fewer to fold them again. Drawing a meeting, the hover time and the now line all follow the shorter day. On a screen too short to give every hour a readable height, the hours scroll rather than squash.',
    checked:
      'Tests that the window is eight to seven on a quiet week, widens for a 7 am meeting and for one running to 22:30, takes in the hour now, stays within the day, and holds on a 25 hour day when the clocks change. Checked in the browser at 1440 by 900 and 1280 by 800: neither the page nor the hours scroll. Lint, typecheck, knip and the tests the change touches.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Go straight to any week from a small month',
    brief:
      'The calendar’s title opens a small month to jump to any week, and the week now slides in from the side it came from.',
    summary:
      'Reaching a week a few months off meant pressing Next week again and again. Now the week’s title in the calendar is a button that opens a small month, with the week on show marked and today in the accent. Pick any day to go to its week. The arrows move a day or a week, Home and End go to the week’s ends, and Page Up and Page Down turn the month, as in a date picker. When the week changes, by the buttons, J and K or the small month, the grid slides in from the side it came from, unless you have asked for less motion.',
    checked:
      'Tests that the small month starts on a Monday and ends on a Sunday, keeps six rows when a month needs them and only four when February fits, steps across years, and that the keys move by a day, a week, to the week’s ends and by a month inside shorter months and leap years. Lint, typecheck, knip and the full suite.',
    feature: {
      name: 'Pick a week',
      where: 'Calendar, the week’s title',
      layers: [
        'Screen: the title opens a small month; pick a day to see its week, by pointer or by the keys',
        'API: none new, the week view asks for the picked week as it does for any other',
      ],
    },
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Draw a meeting on the calendar, answer it from its card',
    brief:
      'Press and drag on empty time in the calendar to make a meeting, and open any meeting as a card to answer yes, maybe or no.',
    summary:
      'The calendar showed meetings but every new one started on the Meetings page. Now pressing on empty time in the week view and dragging down draws a meeting in quarter hours, with its start, end and length shown as you go, and letting go opens the schedule form already filled in. A single press makes half an hour, and a faint line follows the pointer with the time under it. A New meeting button does the same from the next free slot. Pressing a meeting opens a small card beside it with its time, where it sits in a weekly series and your answer, which you can change there. The red now line also shows the time.',
    checked:
      'Tests that a drag snaps to quarter hours in either direction, that a press makes half an hour, that a drawn meeting stops at the end of the day including a 25 hour day when the clocks change, that the card sits beside the meeting and inside the window, and that the weekly line counts the right meeting. Lint, typecheck, knip and the full suite.',
    feature: {
      name: 'Draw a meeting',
      where: 'Calendar, week view',
      layers: [
        'Screen: press and drag on empty time, or press New meeting, and the schedule form opens with the drawn start and length; press a meeting for its card',
        'API: the existing schedule and answer routes, so who may make a meeting and who may answer is checked as before',
      ],
    },
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Chat rooms as tabs, with #general always first',
    brief:
      'Every chat room is now a tab along the top of the chat: #general first, then the rooms you pin, then the ones with messages waiting, in colour with a count.',
    summary:
      'Rooms were chosen from a list under the open room’s name, so a busy #general could go unseen while you sat in another room, and the name showed in more than one place. Now every room is a tab along the top of the chat, and the conversation below gets the whole width of the panel. #general is always first; then the rooms you pinned, in the order you pinned them; then rooms with messages waiting, most first, in colour with a count that gives a small bump when a new one lands; then the quiet ones by name, and muted rooms last, greyed. A bar slides under the open tab as you move between rooms. Rest the pointer on a tab, or reach it with the keyboard, and a card shows the room’s last message, who wrote it and when, with what waits there and its topic. The order holds still while the pointer or the focus is on the tabs, so a room never slides from under a click, and the left and right arrows, Home and End move between them. Right click a tab (or Shift-F10) to open it, mark it read, mute it, pin it to the top or copy its link, and + makes a new room. The open room’s topic sits on one line under the tabs, beside its Mute, Pinned and Insights, so no name is said twice, and the chat panel opens wider than before. A screen reader hears each tab by the name it shows, then what its colour and marks say.',
    checked:
      'Tests that #general stays first even when pinned, that pinned rooms keep the order they were pinned in, that waiting rooms come most first and muted rooms last, that a held order keeps rooms in place and puts a new room at the end, that the card’s line names the writer, cuts a long message and says when a picture was sent, that pins read from the device are checked and capped, and that the room menu offers pin and unpin. Lint, typecheck, knip and the full suite.',
    feature: {
      name: 'Room tabs',
      where: 'The chat panel, and the Chat screen on a phone',
      layers: [
        'Screen: a row of room tabs above the conversation with a sliding bar under the open one; a card on hover with the last message; right click for a room’s menu, + for a new room',
        'API: the card reads a room’s latest message from the same message list the conversation uses, one message at a time, kept for half a minute',
        'Device: pinned rooms are kept on this device per workspace; unread counts and mutes come from the same room reads as before',
      ],
    },
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Stop watching a board from the inbox',
    brief:
      'A notice that a board you watch has a new issue now offers to stop watching that board, right there.',
    summary:
      'When a watched board grows noisy, the notice itself is where you find out. Now each one carries a Stop watching link with the board’s name, so you can stop without opening the board. It says once it is done, and the sidebar’s mark and your account page follow at once. Notices from before this change do not carry the board, so they do not offer it.',
    checked:
      'API tests that a board notice carries its board. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'The sidebar marks the boards you watch',
    brief: 'Boards you watch now show a small eye beside their name in the sidebar.',
    summary:
      'Which boards you watched could only be told by opening each one, or from your account page. Now each board you watch carries a small eye in the sidebar, read aloud as Watching. Starting or stopping a watch, on the board or from your account page, moves the mark at once.',
    checked:
      'Tests that the marks are the boards you watch in the workspace shown, none while loading and none elsewhere. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-21',
    area: 'Product',
    title: 'Leaving a workspace ends your board watches there',
    brief:
      'When you leave a workspace, or are removed, the boards you watched there are no longer watched.',
    summary:
      'A watch used to stay behind, quiet, when someone left a workspace, and it would start telling them about new issues again if they ever came back. Now leaving, being removed, or an agent being removed clears every board watch in that workspace, so coming back starts with none.',
    checked:
      'API tests that a person who leaves, and one who is removed, watch nothing there after being added again, and that their account list is empty. Lint, typecheck, knip and the member and agent tests.',
  },
  {
    date: '2026-12-20',
    area: 'Product',
    title: 'See every board you watch in one place',
    brief:
      'Your account page now lists the boards you watch, with a way to stop watching each one.',
    summary:
      'Watches were set board by board, and the only way to see them was to visit each board. Now the Notifications part of your account page lists every board you watch, in every workspace you are in, by workspace then board name. Each one links to its board and has a Stop watching button. Archived boards, and boards in workspaces you have left, are left out.',
    checked:
      'API tests that the list holds only your own watches, in order, leaves out archived boards and workspaces you have left, and needs you to be signed in. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-20',
    area: 'Product',
    title: 'Watch a board from the command palette',
    brief:
      'On a board, the command palette now offers Watch, or Stop watching, by the board’s name.',
    summary:
      'Watching a board meant finding the Watch button in its row of tools. Now, on any board, the command palette offers Watch Web App, or Stop watching Web App once you do, found by words like follow, subscribe or notify too. It and the button share one answer, so they never disagree, and it appears only once it is known whether you watch.',
    checked:
      'Palette tests that the command is offered to anyone once the answer is known, says Watch or Stop watching by the board’s name, and runs the same change as the button. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-18',
    area: 'Product',
    title: 'Say what a board is for',
    brief:
      'A board can now carry a line or two under its name on what it is for, written by any member and read by everyone.',
    summary:
      'A board had a name and nothing else, so someone new to it, or a guest invited to report bugs, had to guess what belonged there. Under each board’s name, a member can now choose Add a description and write a line or two: what the board is for and what goes on it. Web addresses in it are links, line breaks are kept, and Edit changes it while clearing the box takes it off. Ctrl or Cmd with Enter saves, Escape leaves it as it was. Guests read it but cannot change it, and a board with none shows nothing to them.',
    checked:
      'Unit tests for what a save sends (trimmed words, none for an empty box, nothing when unchanged) and the save keys; API tests against Postgres that a member writes and clears it, a guest reads it and cannot change it, and an over-long one is refused; the permission check matches the server for every role. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Watch a board to hear of new issues',
    brief:
      'A Watch button on each board tells you of every issue that arrives on it, filed straight onto the board or accepted from its triage.',
    summary:
      'Watching an issue told you of its comments, but there was no way to keep an eye on a whole board without opening it, so a lead or a tester missed new work until they next looked. Each board now has Watch in its row of tools. While you watch, each issue someone else files straight onto the board, or accepts onto it from triage, reaches your inbox as “added WEB-12, On Web App: its title”, by email and push too unless you turn them off under New on boards you watch. You never hear of an issue you brought yourself, the person it was given to hears of it as theirs instead, an issue still waiting in triage says nothing until it is accepted, an import of many issues at once tells no one, and a burst stops reaching you after 20 notices in an hour. Watching is yours alone, and anyone who can read the board, a guest included, can watch it.',
    checked:
      'API and worker tests against Postgres: watch, read back and stop; another workspace’s board or a stranger gets not found; a watcher hears once while the filer and the assignee do not; nothing after stopping or after leaving the workspace; from triage only on acceptance; an import tells nobody; a burst stops at the hourly share; the inbox and mail lines. The notification settings and priority tests list the new kind. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Insights shows where work waits',
    brief:
      'Each board’s card on Insights now gives the median time its finished issues spent in progress and in review.',
    summary:
      'Insights said how long a board’s work took from start to finish, but not where that time went, so a team could not tell slow building from slow review. Each board’s card now adds a short line: the median time its finished issues spent in progress, and in review, every visit added up, a reopened issue’s earlier visits included. Each figure appears only once enough finished issues spent time there to say, by the same minimum as the other figures, and it is worked out from the status moves already kept, by the same rule as an issue’s own time in each status. How these are worked out on the page says so.',
    checked:
      'Unit tests that every visit to progress and review adds up, an issue filed done waited nothing, and the median needs the minimum sample; a wording test for the card; the seeded history test against Postgres now checks the median time in progress against the hand-worked answer, with nothing in review. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'See how long an issue spent in each status',
    brief:
      'Under an issue’s status, the line saying how long it has been there now opens to the time it has spent in each status, all told.',
    summary:
      'An issue’s page said how long it had sat in its current status, and nothing about where it had been before, so a week spent waiting in review vanished once the issue moved on. Once an issue has been in more than one status, the line under its status opens to a short list: each status it has been in and the time spent there all told, longest first, with the status it is in now picked out and still counting while the page is open. The times come from the status moves its history already keeps, so issues moved before today are counted too. An issue that never moved shows the plain line as before.',
    checked:
      'Unit tests for how stretches are counted (filing to first move, a status visited twice added up, an unreadable move or a backwards clock costing only its stretch, unread oldest moves not guessed) and for adding the current stretch; an API test against Postgres that an issue moved back and forth reports each status it left, adding up to the time before its last move. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'B goes to Blocked by on an issue',
    brief:
      'On an issue’s page, or in its peek over the board, pressing B now jumps to Blocked by, ready to type the key of what it waits on.',
    summary:
      'Linking blocked work meant scrolling down the issue to find the Blocked by box. Now B, from anywhere on the issue’s page or in its peek, brings the box into view and puts the cursor in it, ready for a key like REL-12; the choice beside it still switches to Holds up. It stays out of the way while you type elsewhere or a dialog is open, does nothing for someone who cannot edit the issue, and scrolls without motion when reduced motion is asked for. The ? list of keys names it.',
    checked:
      'Key tests that B in either case asks for Blocked by, that it is ignored with Ctrl held, and that the ? list names a key for each action, B included, each doing what it says. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Your blocked work is marked on the home page',
    brief:
      'Issues of yours on the home page that still wait on another now carry the same Blocked mark as on the board.',
    summary:
      'The home page lists the open issues given to you, due soonest first, but did not say which of them could not start yet, so it was easy to pick one up and find it waiting on someone else. Each issue there that still waits on an issue not yet done or cancelled now carries the Blocked mark, the same one its card has on the board. Once what it waits on is out of the way, the mark goes. The board’s filter, its marks and the home all use one rule, so they never disagree.',
    checked:
      'An API test against Postgres that an issue of yours waiting on another reads as blocked on the home, and not once its blocker is done; the board filter tests still pass on the shared rule. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Hear when an issue of yours becomes blocked',
    brief:
      'When someone makes an issue given to you wait on another, you now hear what it waits on, with a link to it.',
    summary:
      'You already heard when an issue of yours stopped waiting. The other half was missing: if a teammate said your issue waits on something else, from either issue, your plan changed and nothing told you. Now whoever has the issue gets a notice, Now blocked, naming who linked it and what it now waits on, and it opens the issue. It is quiet news, kept out of Priority. Nobody hears of a link they made themselves, an issue nobody has or one still in triage is not announced, a link taken off or a side finished before the notice goes out says nothing, and linking the same two issues again does not tell you twice. Like every other kind, it can be turned off for the inbox, email or push on the account page.',
    checked:
      'Integration tests against Postgres, through the API and the worker: the assignee hears once, with the blocker named, even when the link is taken off and made again; a link you make yourself, or on an issue nobody has, tells nobody; a link removed, or a blocker already done, before the worker runs says nothing. The email line, the inbox wording and that it stays out of Priority are tested, and the account page lists the new kind. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Agents read what an issue waits on',
    brief:
      'An agent reading an issue through the MCP server now also learns what it waits on, what waits on it, and where a chain of waiting starts.',
    summary:
      'Agents connected through the MCP server read an issue with its comments, but not its blocks, so an agent asked why something had not moved could not say. Reading an issue now also returns what it waits on, what waits on it, and the open issues at the start of a chain of waiting, each with its key, status and due day, exactly as a person sees them on the issue page. It is read with the agent’s own access, like every other tool, and adds no new tool or permission; on the Agents page, each read now shows one more call, for the blocks.',
    checked:
      'MCP tests driven by the SDK’s own client: an issue with nothing linked reads with empty lists, and one waiting on an issue that itself waits names both the blocker and the issue at the root; agent run and workflow tests count the extra call. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'See when a blocker is due after your issue',
    brief:
      'On an issue with a due day, anything it waits on that is due later is now marked Due later, so a date that cannot hold shows early.',
    summary:
      'An issue due Wednesday that waits on one due Friday will slip unless something moves, and nothing said so. Now, under Blocked by on the issue page, each open issue it waits on that is due after it carries a small Due later mark; pointing at it, or reading it aloud, gives both days. The same goes for the issues at the start of a chain of waiting. It is quiet when either issue has no due day, when the blocker is due the same day or earlier, and once the blocker is done or cancelled.',
    checked:
      'Tests that an open blocker due later is marked and one due the same day or earlier is not, and that nothing is said without both days or once the blocker is finished; API tests against Postgres that both sides of a link, and the issue at the root of a chain, come with their due days. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Order a board by what holds others up',
    brief:
      'Boards can now be ordered by Holding up others, so the cards that free the most waiting work sit at the top of each column.',
    summary:
      'The Order menu on a board gains Holding up others. Each column then starts with the card the most open work waits on, then the next, with ties settled by priority and then by the order you dragged them into. Cards nothing waits on keep their priority order below. It counts work on other boards too, uses the same links as the Holds up mark on each card, and is kept in the link like every other order.',
    checked:
      'Board order tests that the card holding up the most comes first, that ties go to the more urgent card and then to hand order, that with nothing waiting it falls back to priority, and that the order is read from the link. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'See where a chain of blocked work starts',
    brief:
      'When what an issue waits on is waiting too, the issue page and Sapha now name the issue at the start of the chain.',
    summary:
      'Work often waits in a line: the screen waits on the API, which waits on the schema, which waits on a review. The issue page showed only the first step, so finding what really held it up meant clicking down the line. Now Blocked by also says, further back in the chain, what it all waits on: the open issues at the end of each line, waiting on nothing themselves. Asking Sapha what an issue is waiting on gives the same answer. A step that is done or cancelled ends the line there, an issue already listed as a direct blocker is not named twice, and when nothing further back waits, nothing more is said.',
    checked:
      'API tests against Postgres that a three-step chain names its last open issue, that finishing it moves the answer one step closer, that a blocker waiting on nothing open adds nothing, that a cancelled step breaks the chain, and that a direct blocker is not repeated. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Cards say what they wait on and what they hold up',
    brief:
      'A Blocked card now names what it waits on, and a card others wait on says Holds up 2, so the work to finish first stands out.',
    summary:
      'The Blocked mark said a card was waiting but not on what, and nothing on the board showed which cards were holding the others up. Now pointing at Blocked, or reading it aloud, names the issues it waits on, like Waiting on REL-4 and REL-9. A card that open work waits on carries a quiet Holds up 2, naming those issues the same way, with a note that finishing it frees them. It counts work on other boards too, so a backend card holding up a mobile one says so. Once either end is done or cancelled the mark goes, and both marks update with every change.',
    checked:
      'An API test against Postgres that the board receives each open link touching it, keyed and in order, including one reaching another board, and that a cancelled end drops out; tests of how keys read (two, three, and more than three counted), the Blocked title and the Holds up chip. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Blocked, stuck and overdue work from the palette',
    brief:
      'On a board, the command palette now has Show blocked issues, Show stuck work and Show overdue issues.',
    summary:
      'The three views a stand-up reaches for most were each a few steps into the filter menu. On a board, the command palette (Ctrl K or Cmd K) now offers Show blocked issues, Show stuck work and Show overdue issues, found by words like waiting, stalled or late too. Each adds its filter to whatever the board already shows, so a board narrowed to one person can be narrowed to their blocked work, and Clear filters undoes it. The views land in the link like any filter, so they can be shared or saved.',
    checked:
      'Palette tests that the three views are offered to anyone on a board, in that order, that each sets its own filter, and that they are absent where the page cannot narrow the board. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Link blocked work from either side',
    brief:
      'On an issue you can now say what it holds up, not only what it waits on, and take either kind of link off again.',
    summary:
      'Blocked by, on the issue page, let you add only what the issue waits on, so linking from the blocker meant opening every issue it held up. Now a small choice beside the box picks the way: Waits on, as before, or Holds up, which makes the issue you typed wait on this one. What it holds up is listed under Holding up with titles, struck through once done or cancelled, and each row can be removed there, as waits-on rows already could. Both issues, and the board’s Blocked marks, update at once. A loop or the issue itself is still refused, with the reason.',
    checked:
      'Tests that a link made from either side names the right issue as waiting and the right one as blocking, and that both ways are offered with their own hint; the existing API tests cover adding, removing and refusing loops whichever issue asks. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Filter a board by what is blocked',
    brief:
      'The board’s filters now have Blocked: show only the cards waiting on others, or only those waiting on nothing.',
    summary:
      'Cards held up by another issue carry a Blocked mark, but on a busy board you still had to look for them. The board’s filters now have Blocked, with two choices. Waiting on others narrows the board to the cards held up by an issue not yet done or cancelled, for a stand-up about what is in the way. Not waiting shows the rest, for picking up something that can start now. The filter and the mark use the same rule, so they never disagree, and once the last blocker is done a card leaves Waiting on others. Like every other filter it is kept in the link, so the view can be shared or saved, and it works offline.',
    checked:
      'An API test against Postgres that blocked=yes lists only the issue still waiting, that blocked=no lists the rest, including one whose blocker is done, that both agree with the board’s mark, and that a made-up value is refused. Board filter tests that it is kept in the link, drops a made-up value and passes or holds back cards by whether they wait. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-17',
    area: 'Product',
    title: 'Hear when an issue of yours is no longer blocked',
    brief:
      'When the last issue blocking one of yours is done or cancelled, you now hear it can start, with a link straight to it.',
    summary:
      'An issue can wait on others (Blocked by, on the issue page), and the board marks it Blocked until they are out of the way. Until now, nobody was told when that happened: whoever had the issue found out by looking. Now, when the last open issue blocking it moves to Done or Cancelled, whoever it is given to gets a notice, No longer blocked, naming who finished what and that their issue can start, and it opens that issue. It sits in the Priority inbox as Ready to start, just after work assigned to you, until the issue is done. An issue still waiting on something else says nothing yet. Nobody hears of a move they made themselves, an issue nobody has is not announced, and a blocker moved out of Done and back again does not tell you twice. Like every other kind, it can be turned off for the inbox, email or push on the account page.',
    checked:
      'Integration tests against Postgres, through the API and the worker: the assignee hears once when the blocker is done, even after it leaves Done and returns; an issue with a second open blocker waits until that one is cancelled; finishing a blocker of your own issue tells you nothing; unassigned and already finished issues tell nobody; a move undone before the notice goes says nothing. The email line, the inbox wording and its place in Priority (Ready to start, gone once the issue is done, led by Holding up when others wait on it) are tested, and the account page lists the new kind. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Reply to a thread and you follow it',
    brief:
      'Replying to a thread in Spaces now follows it, so you hear how it ends, and unfollowing sticks even if you reply again.',
    summary:
      'Before, a reply only brought you news of answers to that reply itself, so whether the question was ever solved stayed out of sight. Now replying follows the thread, as pressing Follow thread does, and every later reply comes to your inbox. Whoever asked follows their own thread from the start, and the button says so. Pressing Following stops the replies for anyone, the asker included, and that choice is kept: replying again later does not follow the thread a second time. A reply to your own reply still tells you, as a mention would. Someone who starts following hears only of replies written after that, even when the inbox is running behind.',
    checked:
      'Integration tests against Postgres that replying follows a thread and the next reply tells you; that unfollowing is kept through a later reply; that whoever asked can stop hearing and follow again; and that a reply from before someone followed never tells them, which an existing test caught while this was built. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Hear when your question is marked as asked before',
    brief:
      'When someone else marks your question in Spaces as asked before, you now hear of it, with the thread it was first asked in.',
    summary:
      'An admin who marks a question as asked before points it to the first thread, and it takes no more replies. Until now whoever asked found that out only by looking. Now they get a notice in the inbox, Asked before, naming their question and where it was first asked, and it opens their thread with the way to the first one at the top. Marking your own question tells nobody. Unmarked before the notice goes out, nothing is said, and marking it again at the same first thread does not tell you twice. Like every other kind, it can be turned off for the inbox, email or push on the account page.',
    checked:
      'Integration tests against Postgres that the asker hears once, with the first thread named and a link to their own thread, even when it is unmarked and marked again; that marking your own question tells nobody; and that a mark undone before the worker runs says nothing. Unit tests of the email line and the settings list. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Follow a thread to hear of its replies',
    brief:
      'Any thread in Spaces can now be followed, so each new reply comes to your inbox even if you did not ask the question.',
    summary:
      'Until now only whoever asked, and whoever was replied to, heard of new replies. Follow thread, beside Copy link on every thread, changes that: each new reply then comes to your inbox, the same notice whoever asked gets. Pressed again, it says Following and stops. You never hear of your own replies, each reply tells you once however many reasons you have to hear of it, and someone who leaves the workspace hears nothing more. Editing a reply tells only whoever the edit newly names, so a follower who joined later is not told about old replies. Following a space, which brings its new threads to your Following feed, is unchanged.',
    checked:
      'Integration tests against Postgres that a follower hears of each new reply once and never of their own; that unfollowing stops the replies; that an edit tells a later follower nothing about an old reply; and that nobody outside the workspace can follow. The database role of the worker gains read access to who follows what, and nothing more. Lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Send a repeated question to where it was asked first',
    brief:
      'Whoever asked a question in Spaces, or an admin, can now mark it as asked before, so readers go to the first thread and its answer.',
    summary:
      'When the same question comes up twice, the answers end up split between two threads. Asked before? on a thread opens a finder that starts from threads sharing its words, as the hint under a new question does; pick the first thread and this one points there. It then shows a note leading to the first thread, with Solved if it is, takes no new replies, carries an Asked before mark in its space, no longer counts as waiting for an answer, and is left out of the Asked before? hints, so people find the first thread instead. Marks stay one step deep: the first thread cannot itself be a duplicate, and threads that pointed at a thread now marked as a duplicate point at the first one instead. Not the same question undoes it. If the first thread is taken down, its duplicates open again.',
    checked:
      'Integration tests against Postgres that only whoever asked or an admin may mark; that a duplicate refuses replies with 409 and drops out of the waiting count and the Unanswered list, and comes back when unmarked; that marks stay one step deep, a thread is never its own duplicate, and two threads marked as each other’s at once leave one mark; that taking the first thread down frees its duplicates; and that nobody outside the workspace, nor another workspace’s thread, can be used. Lint, typecheck and knip. A security review found nothing critical or high; it led to every thread moved along by a mark being written to the audit trail, and open pages refreshing when a first thread taken down frees its duplicates.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Share a thread or one reply',
    brief:
      'Threads and replies in Spaces now have Copy link, so you can point a colleague straight at the answer.',
    summary:
      'Each thread has Copy link beside Remind me, and each reply has its own beside Reply. A reply’s link opens its thread scrolled to that reply, the way search results and the most helpful lists already do. On a phone the button says Share and opens the phone’s own share sheet; elsewhere it copies the link and says Copied for a moment.',
    checked:
      'A unit test that a reply’s address opens its thread at that reply, now shared by search and the most helpful lists; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Link the issues a question led to',
    brief:
      'A thread in Spaces can now link existing issues, so whoever asked can see the work their question started and where it stands.',
    summary:
      'Make an issue already turned a thread into new work; now a thread can point at work that exists too. Link an issue this led to opens a small finder under the thread: type words from an issue’s title, or its key such as WEB-12, and pick it, or press Enter for the first match. Linked issues show their key, title and status, and open the issue on a click, so the status changes as the work moves. Anyone who may reply can link, ten issues a thread at most; whoever linked one, whoever started the thread or an admin can take it off, and the issue itself stays. An issue deleted leaves the thread with it, and an archived space takes no new links. The audit trail records each link and unlink.',
    checked:
      'Integration tests against Postgres that linking twice is once and the thread shows the key and status; who may take a link off; that ten links at once never pass the limit; that a deleted issue leaves the thread; that an archived space refuses with 409; and that nobody outside the workspace, nor another workspace’s issue, can be linked. Unit tests for the finder’s order (a typed key first, then the search, none already linked, six at most); lint, typecheck and knip. A security review found nothing critical or high; it led to a clean not found when an issue is deleted mid-link, and a workspace check on every linked issue shown.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Edit your own questions and replies',
    brief:
      'In Spaces you can now fix a typo or add a detail to a thread you started or a reply you wrote, and it is marked as edited.',
    summary:
      'A thread you started now has an Edit button beside Remind me, which lets you change its title and details in place; each reply you wrote has Edit beside Reply. Cmd or Ctrl with Enter saves and Escape leaves the words as they were. Changed words carry a small (edited) mark, with when on hover. Only whoever wrote something can change it: an admin can still take a reply down, but never rewrite it. An archived space takes no edits. Someone an edit newly @mentions hears of it once; nobody already told hears again. Saving the same words changes nothing and adds no mark. Notices already sent keep the words they went out with, so check before you post anything private. Edits are limited to 30 an hour, so editing cannot be used to ping people over and over. The audit trail records that a thread or reply was edited, never the words.',
    checked:
      'Integration tests against Postgres that only the writer may edit, admins included; that empty words or no change at all are refused; that a reply taken down stays down; that an archived space refuses edits with 409; that nobody outside the workspace or naming another workspace’s thread can edit; and that an edit tells someone newly mentioned once and tells nobody else again. A security review found nothing critical or high; it led to the hourly edit limit. A unit test for the audit wording; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Half-written questions and replies wait for you',
    brief:
      'A question or reply you started in Spaces is kept on your device, so leaving the page, reloading or closing the box no longer loses it.',
    summary:
      'Spaces now keeps drafts the way chat, comments and the feed already do. The title and details of a new thread, the reply box at the foot of a thread and the box under each reply are each kept on this device as you type, and come back when you return. The new thread button says Carry on with your draft, with the title, while words are waiting, and a reply with a draft beneath it shows a small Draft mark by its Reply button. Posting empties the box and forgets the draft; drafts nobody comes back to are forgotten after two weeks. Nothing is sent anywhere until you post.',
    checked:
      'Unit tests that each new thread keeps its title and details in two boxes of its own space, and that a thread’s reply box and each reply’s box have names of their own; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'See where questions are waiting',
    brief:
      'Each space on the Spaces page now says how many of its questions are waiting for an answer, and a click on that opens just those questions.',
    summary:
      'Someone with a few minutes to help should not have to open every space to find a question nobody has answered. Each space’s card now ends with a short line, such as 3 questions waiting for an answer, counted the way the Unanswered sort lists them: questions with no reply marked as the answer. Clicking the line opens the space sorted to Unanswered. A space’s sort is now kept in its address too, so a reload, the back button or a shared link keeps the view you chose. Spaces with nothing waiting say nothing, and an archived space never asks. It works in English and Spanish.',
    checked:
      'An integration test against Postgres that the count takes in questions only, not ideas, and drops by one when an answer is marked; unit tests that a space’s address reads and writes its sort, with anything unknown read as Active; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Archive a space',
    brief:
      'Admins can archive a space that has run its course: its threads still read and turn up in search, but nobody can start a thread or reply until it is opened again.',
    summary:
      'Spaces come and go: a project ends, a launch is over, a question desk moves elsewhere. Deleting one would lose the answers in it, so an admin can now archive it instead, with Archive beside the space’s name. An archived space says so at the top, with no box to ask in, and its threads say so in place of the reply box; everything in it still reads, and search still finds it. On the Spaces page archived spaces fold away under Archived at the foot, out of the way but a click from view. Open again puts everything back. Both are written to the audit log, and only admins and owners can do either.',
    checked:
      'Integration tests against Postgres that an admin archives a space and a member is refused; that an archived space refuses new threads and replies while its threads still read and say so; that archiving twice is once and opening it again lets people reply; that someone outside the workspace, or an admin naming another workspace’s space, is told it does not exist; unit tests that the Spaces page puts archived spaces apart and that the audit log reads both; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Security',
    title: 'One message tells at most twenty people',
    brief:
      'A comment, post, chat message, thread or reply now tells at most the first twenty people it @names, so one message cannot send a notice to everyone in a workspace.',
    summary:
      'Every @name in a comment, a post, a chat message or a space tells that person, by inbox, mail and push. Until now there was no limit: one long message naming everyone would have reached the whole workspace at once. Now the first twenty people named are told and the rest are not, everywhere a mention tells someone, decided in one place so no corner of the app can forget it. A name repeated counts once. Names past the twentieth still show in the words; nobody hears of them. The chat mark that says a message names you follows the same rule, so it never claims you were told when you were not.',
    checked:
      'Unit tests that only the first twenty handles are read and resolved, and that a repeated name counts once; the existing mention tests for comments, posts, chat and spaces; the full test suite; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Search from the Spaces page',
    brief:
      'The Spaces page has its own search box, which looks through every space’s threads and replies and opens the results on search’s Spaces tab.',
    summary:
      'Before asking a question it helps to know whether it has been answered. Search already reached into spaces, but you had to know to go there and pick the Spaces tab. Now the Spaces page has a search box under its heading: type what you are after and press Enter, and search opens with the matching threads and replies, best first, each leading to the thread or the reply. It shows once a workspace has a space, and works in English and Spanish.',
    checked:
      'A unit test that the box’s address opens search on the Spaces tab with the words given; the translation tests; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Mention someone in a space',
    brief:
      'Writing @ and a name in a new thread or a reply in a space suggests teammates, and whoever is named hears of it in their inbox, leading straight there.',
    summary:
      'Sometimes the person who knows the answer has not seen the question. A new thread or a reply in a space can now bring them in: type @ and the start of a name, pick a teammate from the list with the arrow keys and Enter, and send. They hear of it as a mention, with the same settings, mail and push as a mention anywhere else, and the notice opens the thread, at the reply when it was one. Names in threads and replies are marked and link to the person’s profile. Someone both named and already following the thread, such as whoever asked, hears once, as the mention; someone who turned mention notices off still hears of a reply to their own question. Nobody hears of naming themselves, a name of someone outside the workspace stays plain text, and one thread or reply tells at most twenty people.',
    checked:
      'Integration tests against Postgres that someone named in a reply is told, as a mention leading to the reply, while whoever asked still hears of the reply; that whoever asked, named, hears once; that naming yourself or someone outside the workspace tells no one; that with mention notices off whoever asked still hears of the reply; that a job run twice tells once; that someone named in a new thread is told, leading to the thread, while naming yourself or an outsider tells no one; a separate security review, whose findings are fixed; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Rename a space',
    brief:
      'Admins can rename a space or change what it is for from the pencil beside its name, and the change is written to the audit log with the old name.',
    summary:
      'Spaces outgrow their first names: Help becomes IT help, Ideas becomes Product ideas. An admin opening a space now sees a pencil beside Follow; it turns the heading into a small form with the name and what the space is for, with Save and Cancel, and Escape leaves it as it was. A name another space already has, whatever the case, is refused with a note saying so. The workspace activity and security views read the change as renamed the space Help to IT help. Only admins and owners see the pencil, and the server refuses anyone else.',
    checked:
      'Integration tests against Postgres that an admin renames a space and changes its description while a member is refused; that a name another space has, in any case, is refused while changing the case of its own is fine; that an empty change or an empty name is refused; that someone outside the workspace, or an admin naming another workspace’s space, is told it does not exist; that a description can be cleared; unit tests that the audit log reads a rename with both names; a separate security review, whose findings are fixed; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Pin a thread to the top of a space',
    brief:
      'Admins can pin up to three threads to the top of a space, such as a welcome or a question everyone asks, and they stay first whichever way the space is sorted.',
    summary:
      'Every space has a thread or two people should see first: how to ask well, or the answer to the question that comes up each week. An admin opening a thread now has Pin to the top, and the thread stays first in the space, marked Pinned, whether it is sorted by Active, New or Top, newest pin first. Unanswered still lists only the questions waiting for a reply. A space holds three pins at most, so the top stays short; a fourth is refused with a note to unpin one first. Unpin puts the thread back where it belongs. Pins and unpins are written to the audit log, and only admins and owners can make them.',
    checked:
      'Integration tests against Postgres that an admin pins and a member is refused; that pinned threads come first for Active, New and Top; that pinning twice is the same as once and unpinning restores the order; that a fourth pin is refused, even when three are asked for at once; that someone outside the workspace, or an admin naming another workspace’s thread, is told it does not exist; a separate security review, whose findings are fixed; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Make an issue from a thread in a space',
    brief:
      'A thread in a space now has Make an issue, which opens quick capture with the thread’s title ready to edit and a link back to the thread in the new issue’s description.',
    summary:
      'Sometimes a question in a space turns out to need work. Make an issue, beside Remind me on the thread, opens the same quick capture as the New button, starting with the thread’s title. Edit it, pick the board, and add it: the issue’s description says which thread it came from, with a link back, so whoever picks it up can read the conversation. It works offline like any quick capture, filed when the network returns. Only people who can file issues see it. Adding another issue after it starts from nothing, as usual.',
    checked:
      'Unit tests that an issue made from a thread starts with its title, tidied, and a description linking back; that a long title is cut to what an issue takes while the description keeps it whole; that a description given when filing, offline or not, reaches the server with the issue; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Put the phone’s tabs in your own order',
    brief:
      'Your account page has a new Phone tabs setting: move Feed, Boards, Chat, Inbox and Search up or down, and the bar along the foot of the screen, and the order a swipe moves in, follow.',
    summary:
      'Not everyone starts the day in the same place, so the five tabs on a phone can now be put in the order that suits you, as Linear lets its mobile app’s bar be rearranged. On your account page, under Phone tabs, each tab has buttons to move it earlier or later, and Usual order puts them back. The bar changes at once, the highlight slides to match, and swiping between screens follows the new order, so the screen beside Inbox is the one beside it on the bar. The order is kept on that device, so a phone and a tablet can each have their own.',
    checked:
      'Unit tests that a kept order naming every tab once is read back and anything else falls back to the usual order; that a tab moves one place earlier or later and stays put at either end; that the usual order is recognised; that swiping finds its neighbours in the chosen order; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Steadier menus on the phone’s tabs',
    brief:
      'Holding a phone tab before its list has loaded no longer swallows the tap or opens a menu seconds later, and the menus go away and give focus back as they should.',
    summary:
      'A review of the held tabs found some rough edges, now smoothed. Held before its boards or rooms had arrived, a tab used to open nothing, eat the tap, and then show its menu out of nowhere once the list came; now a hold with nothing to offer counts as a tap and goes. A menu whose list grows after opening is placed again, so it stays on screen. Tapping the tab again while its menu is up puts the menu away. A menu put away gives focus back to its tab. Turning the phone closes an open menu, as was always meant; the phone’s bars sliding away no longer could. The new version notice is now read out by screen readers when it appears. And the tabs no longer tell screen readers they have a menu, since only a held finger opens one; every place in them is on its screen too.',
    checked:
      'Read through by a separate reviewer, who found the issues fixed here; lint, typecheck and knip; the journeys in CI.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Hold the phone’s Search tab to search again',
    brief:
      'On a phone, holding the Search tab lists your recent searches in the workspace, so running one again is a hold and a tap, with New search to start afresh.',
    summary:
      'Following Boards and Chat, the Search tab opens a menu when held: your last five searches in this workspace, newest first, and New search, which opens the search box empty. Tapping a search runs it again. The list is the same one the search box offers, read afresh each time, so a search just made is in it. It is kept only on your device and goes when you sign out.',
    checked:
      'Unit tests that a kept list of searches is read back; that anything in it that is not a search is passed over; that something kept that is not a list reads as none; that at most five are read; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Hold the phone’s Chat tab to go to a room',
    brief:
      'On a phone, holding the Chat tab lists the rooms, those with messages waiting first, so the room that needs you is a hold and a tap away.',
    summary:
      'Like the Boards tab, the Chat tab now opens a menu when held. Rooms with messages waiting come first, the most waiting at the top and each saying how many are new; the rest follow by name, with the room you are in marked. Tapping one opens it on the Chat screen. A muted room counts nothing waiting, as on the tab’s badge. A plain tap on the tab still opens the room you were last in.',
    checked:
      'Unit tests that rooms with messages waiting come first, most waiting at the top, and say how many; that the rest follow by name with the open room marked; that past ninety-nine it says 99+; that the open room is kept when there are more rooms than the menu shows; that no rooms offer nothing; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Hold the Robis icon for Inbox, Chat, Feed or Search',
    brief:
      'With Robis added to a phone’s home screen, holding its icon now offers Inbox, Chat, Feed and Search, each opening straight into the workspace you last had open.',
    summary:
      'Phones list an installed app’s shortcuts when its icon is held, as they do for mail and messaging apps. Robis now offers four: Inbox, Chat, Feed and Search. Each opens that screen in the workspace last open on that phone, which Robis notes on the device as you move between workspaces; with none noted yet, it opens your list of workspaces. Only the workspace’s id is kept. A phone that installed Robis before this picks the shortcuts up when it next refreshes the app’s details, which some do only after a reinstall.',
    checked:
      'Unit tests that a shortcut opens its screen in the last workspace; that with no workspace noted, or a kept value that is not a workspace id, or an unknown screen, it opens the list of workspaces; that every shortcut in the app’s manifest lands on a screen the shortcut page knows; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Site',
    title: 'What’s new marks what arrived since your last visit',
    brief:
      'Coming back to this page, the entries added since you last opened it on that device carry a small New mark, so catching up does not mean reading dates.',
    summary:
      'Each visit, the page remembers on your device the newest entry it showed, and nothing else. Next time, every entry above that one is marked New, next to its area. A first visit marks nothing, since everything would be new, and if an entry was reworded since, nothing is marked rather than everything. A screen reader hears it as new since your last visit. In a private window nothing is kept, so nothing is marked.',
    checked:
      'Unit tests that a first visit marks nothing; that the entries above the last one seen are marked; that nothing is marked when the newest was already seen, when the last seen entry is no longer there, or when there are no entries; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Robis says when a new version is ready',
    brief:
      'A Robis left open, on a phone’s home screen above all, now says when a newer version has been released and offers to reload, so fixes show without guessing.',
    summary:
      'An app that stays open keeps the code it opened with until it is reloaded, so a fix released meanwhile would not show, and a phone app added to the home screen may stay open for days. Now Robis looks, each time it comes back into view and every quarter of an hour while it is showing, whether a newer version is being served. If one is, a small note at the foot of the screen says so, with Reload to load it and Later to put the note away. It never looks while the app is hidden, so a phone in a pocket does no work for it. Each release is named by when it was made, nothing more.',
    checked:
      'Unit tests that a different release served than the one running counts as newer and the same one does not; that a build without a name (a local or test build) never asks; that an answer with no name, or something that is not a name, is ignored; the check that the web app reads no secrets from its settings now lists the release name; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Share a comment or a message from the phone',
    brief:
      'On a phone, a comment’s link and a chat message’s link now open the phone’s share sheet too, so every link button in Robis shares the same way.',
    summary:
      'Following posts and profiles, the link buttons on an issue’s comments and on chat messages say Share on a phone and hand the link to the phone’s share sheet; it opens the issue at the comment, or the room at the message, for anyone in the workspace. A message’s hold menu offers Share in the same way. With a mouse they still say Copy link and copy it. All of them now word their buttons from one place, so they never drift apart.',
    checked:
      'Unit tests that a share button says Share on a phone and Copy link elsewhere, then Copied, Could not copy or its own words for a moment once pressed; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Share a post or a profile from the phone',
    brief:
      'On a phone, a feed post’s link and a profile’s link now open the phone’s own share sheet, as an issue’s already did; elsewhere they are copied as before.',
    summary:
      'An app added to a phone’s home screen has no address bar to share from, so the button that copied a link now says Share on a phone and hands it to the phone’s share sheet: messages, mail, or whatever else is installed. It does this for posts on the feed and for people’s profiles, as Share already did for an issue. With a mouse, or where the phone has no share sheet, the button says Copy link and copies it, as before; if the share sheet fails it copies instead, and putting the sheet away says nothing.',
    checked:
      'Unit tests that the share sheet is used where there is one and a finger is the pointer, and copying otherwise; and that a sheet put away says nothing while one that failed falls back to copying; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Hold Boards to switch board',
    brief:
      'On a phone, holding the Boards tab opens a list of the workspace’s boards above it, the one open marked, so moving to another board is a hold and a tap.',
    summary:
      'The Boards tab opens the board you were last on, which left no quick way across to another one on a phone. Now rest a finger on the tab for half a second: a small buzz, where the phone has one, and a menu of the open boards appears above the bar, with the one showing marked. Tap one to go straight there. A quick tap on the tab still opens your last board, and on a board it scrolls back up. The phone’s own menu for links no longer appears over the tab. The list shows up to ten boards, always including the one open.',
    checked:
      'Unit tests that the menu lists the open boards in their order with the one showing marked, none marked elsewhere, and a long list cut to ten that still keeps the one showing; that the board a page shows is read from its address; and that tapping Boards on a board goes back to the top; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Tap Search again to type',
    brief:
      'On a phone, tapping the Search tab while on Search goes straight to the search box, with the keyboard up and the last words picked to replace.',
    summary:
      'On the Search screen, tap its tab again and the screen goes back to its top with the search box ready: focused, the keyboard up, and the words already there picked, so typing starts a new search at once. Every other tab still goes back to the top of its screen when tapped where you are.',
    checked:
      'Unit tests that tapping Search where you already are goes to its box, and that from elsewhere it goes to the screen as any tab does; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'A dot on the Feed tab when there is something new',
    brief:
      'On a phone, the Feed tab shows a dot when someone has posted since you last caught up, as Chat and Inbox show their counts.',
    summary:
      'The bar at the bottom of the phone already counts the rooms and notifications waiting; now the Feed tab says when there is something new on the feed too. A small dot appears once someone else posts, or shares a picture in a room, after you last caught up with the feed, and goes as soon as you open it. Your own posts never light it, nor does anyone you muted, and it reads the same way the Everyone tab does. It arrives the moment the post does, with no checking in the background. Screen readers hear new posts on the tab.',
    checked:
      'Integration tests that a quiet feed has nothing new; that someone else’s post is new until you catch up, and the next one is new again; that your own posts never are; that a muted person’s are not; that another workspace’s posts are not new here; and that someone outside the workspace is turned away; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Pull down to refresh on the phone',
    brief:
      'On a phone, pulling the top of a screen down fetches it afresh: an arrow comes down as you pull and turns while the screen catches up.',
    summary:
      'An app added to a phone’s home screen has no refresh button, and the browser’s own pull does nothing inside a workspace, where the screen scrolls on its own. Now, at the top of any screen, pull down: an arrow comes down from under the bar, slowing as it comes, and let go once it is fully round, every list on the screen is fetched again while it spins. Short of that it goes back up and nothing happens. A list already scrolled down, such as a chat’s messages, scrolls back up first; a sideways swipe still moves between screens, and a carried card or a field is left alone. Screen readers hear Refreshing, then Done; offline, it stops turning after a few seconds rather than wait for the network. A dialog or sheet open over the screen keeps its own touches. Under reduced motion the arrow does not spin or glide.',
    checked:
      'Unit tests that a mostly downward move is a pull and an upward or sideways one is not; that the arrow comes less far than the finger, slows towards its most and never goes past it; that letting go past the trigger refreshes and short of it does not, and that a long pull reaches the trigger; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'The inbox opens above everything on the home page',
    brief:
      'On a phone, the inbox opened from the home page no longer shows behind Catch me up and the activity river; it opens on top, just under its button.',
    summary:
      'The home page’s banner stacks on its own, so the inbox panel opened inside it was drawn under the cards that follow, Catch me up and the activity river among them, and on a phone it was hard to read at all. The panel now opens in the browser’s top layer, above anything on the page, set just under the Inbox button: across the screen on a phone, lined up with the button on a wider one. The list of earlier events under the greeting, opened by Earlier, had the same fault and opens the same way now. Scrolling the page or turning the phone closes either, as they no longer move with their buttons.',
    checked:
      'Unit tests that the panel opens just under its button, across a phone’s screen with a margin each side, and on a wider screen lined up with the button’s right edge at its usual width, never wider than the screen leaves room for, and at a width of its own when it asks for one; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Tap a tab to go back to the top',
    brief:
      'On a phone, tapping the tab of the screen you are on scrolls it back to the top; on a board, tapping Boards scrolls the board back up.',
    summary:
      'Far down the feed or a long list, tap the tab you are already on in the bar at the bottom and the screen glides back to its top, as tab bars in phone apps do. On a board, Boards counts as the screen you are on, since the tab opens the board you were last on. From a page deeper in a screen, such as a saved search, tapping its tab goes back to the screen itself. Under reduced motion the screen moves at once instead of gliding.',
    checked:
      'Unit tests that tapping another screen’s tab goes to it, that tapping the screen showing goes back to its top, and that on a board Boards goes back to the top, while from a page deeper in another screen the tap goes back to that screen; lint, typecheck and knip.',
  },
  {
    date: '2026-12-16',
    area: 'Product',
    title: 'Five screens on the phone',
    brief:
      'On a phone, Feed, Boards, Chat, Inbox and Search are now five full screens: swipe sideways between them, or tap the bar at the bottom, which shows where you are.',
    summary:
      'The phone used to open chat as a sheet from the side and the inbox as a panel that could slip behind the page. Now each is a screen of its own, with its own address, so the back button, a shared link and a refresh all land where you expect. Swipe left or right anywhere on a screen to move to the one beside it; swiping right from Feed opens the side menu, where the calendar, people, documents and the rest live. A swipe inside a chat message or an inbox entry still replies or files it, as before, and typing or scrolling a row sideways never turns the screen. The bar at the bottom slides its highlight to the screen you are on and keeps the unread counts for chat and the inbox. Pages no longer spill sideways past the screen edge: long titles and comments wrap, and the notch and rounded corners are kept clear. Under reduced motion the screens change without sliding. A wider screen keeps the chat sheet and the inbox panel as they were.',
    checked:
      'Unit tests for the order of the five screens, the address of each, which screen an address belongs to and which screen sits beside it; that a swipe turns the screen only past a quarter of the width or as a quick flick, opens the menu from the first screen and does nothing past the last; that the keyboard’s cover is measured for the chat screen; that the inbox counts what is shown; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A link that starts an issue',
    brief:
      'Opening /share with a title, words or a web address in the link fills in a new issue, ready to pick a board for, as a share from another app does.',
    summary:
      'Anything that can open a link can now start an issue: a bookmark, a script, a button in another tool. Open /share?title=…&text=…&url=… and the share page is filled in from it: the title as the issue’s title, the words and the address as its first comment. Pick the board and it is filed, offline too. It waits through signing in like a share from another app, but never in place of photos or PDFs still waiting to be filed. Only an address on the web is kept (never javascript:, data: or one hiding a name before the host), control and hidden direction marks come out, and the address bar is cleared once it is read.',
    checked:
      'Unit tests that a link’s title, words and web address are read and trimmed; that a link carrying none is no share; that only http and https addresses are kept, without a name or password or a line break in them; that control and direction marks come out while the words keep their line breaks; that each part is cut to the length a share from another app keeps, never between the halves of a character; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Label an issue from the palette',
    brief:
      'On an issue’s page, the palette offers Add label and Remove label for each of the workspace’s labels, found by typing the label’s name.',
    summary:
      'With an issue open, press Command K and type a label’s name: the palette offers to add it, or to take it off if the issue already has it, and does so at once. Labels of the issue lists them all together. It stops offering to add once an issue carries the most labels it may, and someone who may only read the issue is offered none of it, as the picker’s button is hidden from them too.',
    checked:
      'Unit tests that the palette offers to add each label the issue lacks and remove each it has, and sets the result; that typing a label’s name finds it; that a guest is offered none of it; that a workspace with no labels offers nothing; and that at the most an issue carries, only removing is offered; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'L opens an issue’s labels',
    brief:
      'On an issue’s page, or in its peek over the board, L opens its labels with the first one ready to tick, and Escape closes them.',
    summary:
      'Labelling an issue no longer needs the mouse. Press L on an issue’s page, or in its peek over the board, and its labels open with focus on the first, so Tab and Space tick the ones it needs; Escape closes them and puts you back on the button. The key is listed under ? with the issue’s other keys, and it does nothing for someone who may only read the issue.',
    checked:
      'Unit tests that L in either case opens the labels, that it does nothing with Command held, and that the ? list names it and it does what the list says; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Find a label, or see the most used first',
    brief:
      'Once a workspace has six labels or more, the Labels page has a box to find one by name or description, and can list the most used first.',
    summary:
      'A long list of labels is slow to scan. From six labels on, the Labels page has a find box that matches every word typed against a label’s name and what it is for, accents aside, so cafe finds Café. Beside it, the list can be put in order by name or with the most used first, which brings the labels that matter to the top and leaves the unused ones together at the bottom, ready to merge or delete.',
    checked:
      'Unit tests that nothing typed shows every label by name; that every word must be in the name or description, accents and capitals aside; that most used comes first with ties by name; and that the list given is left as it was; the People page and palette tests still pass on the shared accent folding; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'See which issues carry a label',
    brief:
      'On the Labels page, the count beside a label opens the issues that carry it, across every project, open work first.',
    summary:
      'Before merging, renaming or deleting a label, it helps to see what it is on. On the Labels page the count beside a label now opens a list of the issues carrying it, from every project in the workspace: each with its key, title, project and status, open work first and then the most recently changed. Each one opens the issue. A label on a great many lists the first fifty and says how many more there are.',
    checked:
      'API tests that the list holds every issue with the label across two projects and no others, open before finished; that an unused label lists nothing; that a guest may read it while a label from another workspace, a malformed id and someone outside the workspace are not found; a unit test for the line saying how many more there are; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Merge two labels that mean the same',
    brief:
      'On the Labels page, Merge folds one label into another: its issues get the other label instead, and the first one goes.',
    summary:
      'Labels drift. One person makes bug, another makes defect, and a board filter on either misses half the work. On the Labels page each label now has Merge: pick the label it should become, read how many issues will change, and confirm. Every issue that carried the first label carries the second instead, issues that already had both keep just the one, and the first label is deleted. The change is on the trail, and every open board and issue sees it at once.',
    checked:
      'API tests that a merge moves every issue across without doubling the ones that had both, deletes the merged label and writes it on the trail; that merging a label into itself is refused, a guest is refused, and a label from another workspace or a malformed id is not found; unit tests for the sentence that says what will happen, for none, one and many issues, and that boards and open issues refresh on a label change; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'The Labels page says how much each label is used',
    brief:
      'Each label on the Labels page says how many issues carry it, and deleting one says how many it comes off.',
    summary:
      'Tidying labels is easier knowing which ones matter. The Labels page now says beside each label how many issues carry it, or that none do, and deleting one says in its confirmation exactly how many issues it comes off, so an unused label can go without a second thought and a busy one is not removed by accident.',
    checked:
      'An API test that each label in the list counts the issues carrying it, an unused one included; unit tests for the wording beside a label and in the delete confirmation, for none, one and many; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Label names keep only the marks you can see',
    brief:
      'Invisible marks that turn text around or take no space are taken out of label names and descriptions, so a label cannot look blank or read as something else.',
    summary:
      'Some characters show nothing at all: marks that make text run the other way, and spaces with no width. Pasted into a label, they could make it look blank, or make one label pass for another. Now they come out of a label’s name and description when it is saved, and a name made of nothing else is refused like an empty one. The joiners that emoji and scripts such as Persian need are kept, so those still read as written.',
    checked:
      'Unit tests that direction marks and zero-width marks come out while emoji sequences, Persian and ordinary accented or Japanese text stay as written; API tests that a name of nothing but hidden marks is refused and that direction marks come out of a name and a description; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Label changes show at once on every open board',
    brief:
      'Making, renaming, recolouring, describing or deleting a label now shows at once on everyone’s open boards and issues, without a reload.',
    summary:
      'A label renamed on the Labels page used to keep its old name on a teammate’s open board until they reloaded. Now any change to a label (made, renamed, recoloured, described or deleted) tells every open page in the workspace, and the dots on the cards, the label list on an issue and the Labels page read the labels again. As with everything live here, only the fact that labels changed is sent; each page reads them again through the same checks as any other request.',
    checked:
      'A test listening to the live channel that making, changing and deleting a label each tell the workspace, and that a refused rename tells nobody; a unit test that the event refreshes the workspace’s labels; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Make a label, with what it is for, from the Labels page',
    brief:
      'The Labels page has New label: a name, a colour and what it is for, in one go, without opening an issue first.',
    summary:
      'Setting up a workspace’s labels meant opening an issue for each, then coming back to the Labels page to say what it was for. Now New label at the top of the Labels page takes its name, colour and description together, so a team can lay out its labels before the first issue is filed. Guests still read the list; members make, change and delete.',
    checked:
      'The API tests from the Labels page cover making a label with a description and without one; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Filter a board to work in no cycle or no release',
    brief:
      'The Cycle and Release filters start with No cycle and No release, to see what is not planned yet.',
    summary:
      'Planning the next cycle starts with what is not in one. The board’s Cycle filter now opens with No cycle, and its Release filter with No release, beside the cycles and releases themselves, as Label already offers No labels and Assignee offers No one. Like every filter it is kept in the link, so a board narrowed to unplanned work can be shared or saved.',
    checked:
      'API tests that cycleId=none and releaseId=none list only issues in none, beside a cycle or release of its own, and that any other word in place of an id is refused; board filter tests that both are kept in the link and pass only cards with none; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Your stuck work on the home page',
    brief:
      'In Needs you on the home page, an issue of yours a week or more in progress or in review carries the same 9d here mark as its card.',
    summary:
      'The issues assigned to you on the home page said where each one was, not how long it had been there. Now one that has sat a week or more in progress or in review carries the same small mark as its card on the board, 9d here, with the whole sentence on hover, so what has stalled in your hands stands out without opening a board. It follows the one rule the board’s Stuck filter uses.',
    checked:
      'An API test that each issue in the home overview says since when it has been in its status, from when it was filed and again after a move; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A Stuck filter on the board',
    brief:
      'Filter a board to Stuck a week or more: only the cards a week or more in progress or in review, the ones carrying a 9d here mark.',
    summary:
      'The 9d here mark shows a stalled card where it sits; on a busy board you still have to look for them. The board’s filters now have Stuck, which narrows it to the cards a week or more in progress or in review, for a stand-up that starts with what is not moving. It is kept in the link like every other filter, so a stuck view can be shared or saved, and it works offline. The board, the card’s mark and the API all use one rule, so they never disagree.',
    checked:
      'An API test that stuck=yes lists only work a week or more in progress, leaving fresh work and old work in Todo out; board filter tests that it is kept in the link, refuses a made-up value, and passes or holds back cards by column, age and a missing date; the card mark tests again on the shared rule; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Labels you can rename, recolour and describe',
    brief:
      'A Labels page lists every label with what it is for; members rename, recolour, describe or delete them, and the description shows on hover wherever the label is.',
    summary:
      'Labels could be made from an issue but never changed: a typo stayed, and nobody new knew what p-infra meant. Now a Labels page, from the command palette or from Rename or describe labels in any issue’s label list, shows every label with a line on what it is for. Members rename, recolour and describe them there, or delete one, which takes it off every issue that has it. The description shows when you hover the label on a card or an issue. Names stay unique whatever their case, and every change is in the activity trail.',
    checked:
      'API tests for a description kept on making a label and listed with it, blank meaning none, the length limit, a rename with recolour and redescribe recorded in the trail, changing one thing leaving the rest, a name clash in any case refused, a guest refused, another workspace’s label and a malformed id not found, and an empty change refused; unit tests for the hover text and the palette entry; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Cards say when they have been stuck a while',
    brief:
      'A card a week or more in progress or in review shows how long, such as 9d here, so work that has stalled stands out on the board.',
    summary:
      'A board shows where work is, not how long it has been there, so the card that stalled a fortnight ago looks the same as the one picked up this morning. Now a card that has sat a week or more in progress or in review carries a small mark saying how long: 9d here. Hover or read it aloud and it says it in full, such as In review for 2 weeks. Nothing shows in other columns or inside a week, and moving the card starts the count again at once, before the server has even heard.',
    checked:
      'An API test that each card in the board list carries the same time as the issue page; unit tests for the mark (a week in progress or in review, nothing inside a week, in other columns or without a date); offline engine tests that a move restarts the count on the device, other edits leave it, and it is never sent with the change; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'How long an issue has been in its status',
    brief:
      'Under an issue’s status the page says how long it has been there, such as for 3 days, read from its last move.',
    summary:
      'An issue that has sat in review for a fortnight looks the same as one moved there this morning, unless you dig through its history. Now the issue page says it plainly under the status: for 5 hours, for 3 days, for 2 weeks. It counts from the issue’s last change of status in its history, or from when it was filed if it never moved; editing the title or the description does not reset it. Hover for the exact moment.',
    checked:
      'API tests for an issue that never moved, one that moved, a title change that leaves the time alone and a second move that resets it; unit tests for the wording from minutes to months, and a clock slightly ahead; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Mark all direct messages read at once',
    brief:
      'Direct messages has Mark all read above the list while anything waits, as a room list does, muted conversations included.',
    summary:
      'Coming back to a pile of direct messages you have already seen elsewhere, you no longer open each one to clear it. Mark all read sits above your conversations whenever any of them has something unread, muted ones included, and clears them in one go; the counts in the list and the sidebar follow. If some do not go through, it says so and offers to try again. Only your own place moves; nobody else sees that you read anything.',
    checked:
      'Unit tests for what Mark all read takes: every conversation with something unread, muted ones too, none when nothing waits, and at most fifty at once, well inside the server’s limit on read marks; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'G then D opens your direct messages',
    brief:
      'Press G, then D, on any workspace page to open Direct messages, as G then F opens the Feed. The ? list of shortcuts shows it too.',
    summary:
      'Every page in the sidebar has a G-then-letter shortcut, and Direct messages now has one as well: G then D. The sidebar link says so when you hover it and to a screen reader, and the ? list of keys that work everywhere includes it. In a workspace with direct messages off, it leads to the page that says they are off.',
    checked:
      'Unit tests for the go-to keys: each letter still leads to one page, and G then D leads to Direct messages and is the key the sidebar names; lint and typecheck.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Approve an agent’s changes from your home page',
    brief:
      'Needs you on the home page now starts with the changes an agent asks you to approve, across your workspaces, with Approve and Decline right there.',
    summary:
      'Agent workflows ask a person before they change anything, and until now each proposal waited in the inbox or on its issue. The home page’s Needs you now gathers every change you may answer, across all your workspaces, at the top: what it would change, on which issue and workspace, and which agent asked, with Approve and Decline beside it. You see the ones you were asked, the ones anybody who may edit issues may answer, and, as an admin, all of them; never one already answered or past its seven days. Answered here, in the inbox or on the issue, it leaves the list, and its count joins the number waiting.',
    checked:
      'API tests: the one asked sees it with its workspace and summary, an admin sees one asked of someone else while another member and a guest do not, anyone who may edit issues sees one nobody in particular was asked, it is gone once answered and once lapsed, and someone outside the workspace sees nothing; the existing proposal tests; the full suite; lint, typecheck and knip.',
    feature: {
      name: 'Changes to approve',
      where: 'Home, Needs you',
      layers: [
        'Screen: each waiting change with its issue, workspace and agent, and Approve or Decline in place',
        'API: GET /proposals/mine reads only workspaces you may see into, with the same rules as deciding',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Mark a direct message unread to come back to it',
    brief:
      "Mark unread on someone's direct message sets the conversation aside: it and what follows count as unread again, for you alone, until you open it.",
    summary:
      "Rooms could already be marked unread from a message; direct messages now can too. Mark unread on anything someone else wrote moves your place to just before it, closes the conversation, and its count in the list and the sidebar comes back, so it waits for you like something new. It is yours alone: the other people's places do not move, and only your own tabs hear of it. Your own messages never count as unread to you, so the button is not on them, and opening the conversation again reads it as before.",
    checked:
      'API tests: what is marked counts again and the answer agrees with the list, your own words never count, reading clears it, the other person is untouched, and a message from another conversation is not found; the route joins the table that holds every direct route to the same 404 for anyone outside; the full suite; lint, typecheck and knip.',
    feature: {
      name: 'Mark a direct message unread',
      where: "A direct message's actions: hover, right click or long press",
      layers: [
        "Screen: Mark unread on someone else's message, which closes the conversation and brings its count back",
        'API: PUT /direct/:id/unread moves only your own place, to just before a message of that conversation',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Message anyone from the command palette',
    brief:
      'Type a name in the command palette and "Message" them opens New message with them picked, where the workspace has direct messages on.',
    summary:
      'The command palette already found a person by name and showed their issues. Where a workspace has direct messages on, it now also offers Message beside them, which opens New message with that person picked, as the button on their profile does. It answers to dm, direct and chat too, so "dm zoe" finds it. It is not offered for yourself or an agent, and a guest, who answers direct messages but does not start them, does not see it, through the same permission check that hides the New message button.',
    checked:
      'Unit tests for the palette: Message for each person where direct messages are on, none for yourself, an agent or while they are off, and none for a guest through the palette’s permission filter; lint and typecheck.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'I twice on an issue takes you back off it, however quickly',
    brief:
      'Pressing I on a board card, an issue page or the peek, and then again straight away, now takes you off it, as it should, instead of giving it to you a second time.',
    summary:
      "I on a board card gives it to you, and I again takes you off. The second press read the card as the board last drew it, and the board only reads again once the first change is saved, so a quick second press gave the card to you again. The board now remembers what each I sent until it has read again after it, so the next I acts on that, and once the board shows anything else (someone else's change, or a refusal) the board is believed. The issue page and the peek had the same race and work the same way now.",
    checked:
      'Unit tests for I pressed twice before the board reads again, and for the board being believed once it shows the change or another; the browser journey that presses I twice on a card, which had failed on this; lint and typecheck.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Message someone from their profile',
    brief:
      "A Message button on a teammate's profile, and on their row on People, opens New message with them already picked. It still says who can read the conversation before anything is sent.",
    summary:
      "Where a workspace has direct messages on, someone else's profile and their row on the People page now have Message beside Follow. It opens Direct messages on New message with that person picked, so the line on who can read it and where the words are kept is still in front of you before anything is sent, and you can add more people for a group. The button is left off your own profile, off agents, and for guests, who answer direct messages but do not start them. A link that names nobody here, yourself or an agent picks nobody rather than sending something the server would refuse.",
    checked:
      'Unit tests for when Message is offered (on, off, loading, your own profile, an agent, a guest), for who a link picks, and for the address it leads to; source checks that the profile and the page are wired; lint, typecheck and knip.',
    feature: {
      name: 'Message from a profile',
      where: "A teammate's profile, and their row on People, beside Follow",
      layers: [
        'Screen: Message on the profile, and New message opening with that person picked',
        'Address: /direct?with= names the person, checked against the workspace members before it picks anyone',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'The command palette finds Automations, and Direct messages where they are on',
    brief:
      'Typing "automations", "rules" or "dm" in the command palette now goes straight to the page. Direct messages show up only in a workspace that has them on.',
    summary:
      'Automations was in the sidebar but not in the command palette, and Direct messages was in neither until a workspace turned them on. Both are now places the palette knows by name and by the words people use for them: rules, triggers and when for Automations; dm, private and conversation for Direct messages. Direct messages appear only where the workspace has them on, read from the same workspace setting the sidebar already loads, so the palette never offers a page that would only say they are off.',
    checked:
      'Unit tests for the palette commands: Automations leads to its page and answers to rules, and Direct messages is missing while off and leads to its page once on. Lint and typecheck.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title:
      'Agent workflows: triage, a review chaser and a weekly update, each asking before it changes anything',
    brief:
      'Three workflows from a fixed catalogue, each running as its own agent member. A change they want waits for a person to approve it, and a workflow mostly declined pauses itself.',
    summary:
      "Admins can turn on three workflows on the Automations page, and each runs as an agent member of its own, marked as one everywhere. The triage workflow comments its reasons on a new issue and proposes a priority, a label from similar issues and whoever is on triage duty, as one change. The stale review chaser nudges the assignee of a review that has waited three working days, comments on day five and tells the board's approver on day seven. The weekly update workflow drafts each board's week on Friday afternoon, on the admin's clock, for the approver an admin named for that board, and only they can post it. Any change a workflow wants waits as a proposal that the person asked approves or declines, and one nobody answers lapses after seven days. Admins may let triage set priority or labels directly, pause one workflow or all of them, and a workflow whose proposals over thirty days were mostly declined pauses itself. Rewording the weekly draft with a language model is off by default; an admin can turn it on, the reworded text shows beside the template marked as generated, and the workflow's card counts its calls this month. The Agents page groups runs by workflow and shows each one's proposals approved, declined and lapsed.",
    checked:
      'Lint, typecheck and knip; API and worker tests for proposals, the catalogue, triage, the chaser, the weekly drafts and rewording (with a stand-in for the language model, never a real one), plus the full suite.',
    feature: {
      name: 'Agent workflows',
      where:
        'Automations page, Workflows; proposals on the issue page; the weekly draft on a board',
      layers: [
        'Screen: workflow cards with on, pause and direct-write switches, board approvers, proposals to approve or decline, and the weekly draft with its reworded text',
        'API: the catalogue, proposals with approve and decline, approvers per board, and the Friday drafting, all checked against who may decide',
        'Worker: triage and the review chaser as agent members through MCP, with per-run tokens and bounds, and the optional rewording',
        'Data: workflows, proposals, review chases and language model calls, each kept or pruned on its own schedule',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Direct messages, read by the people in them and nobody else',
    brief:
      'Write to one person or a small group privately. Admins and owners cannot read it, it is off until an owner turns it on, and it can be searched, downloaded, blocked and reported.',
    summary:
      "Direct messages are here, off until a workspace's owner turns them on. Start a conversation with one person, or a group of three to eight, from Direct messages in the sidebar; guests can answer but not start one. Only the people in a conversation read it: admins and owners cannot, in the app or in the workspace export, and agents and access tokens are refused. Everything chat has is here too: unread counts, typing, edits, replies, reactions, pins and pictures. A notice says who wrote, never what. You can leave a conversation, block someone (they are not told), or report a message, which sends the admins a copy of it and of up to five before it that you choose. Search covers your own conversations, and Download my messages gives you a file of them by a link that works once. An owner can set how long messages are kept; a resolved report's copy goes at the same time, or 90 days after it was resolved if no period is set. Deleting your account deletes your messages. Leaving or being removed is for good: rejoining does not bring old conversations back. The retention, report and deletion rules are a draft for legal review.",
    checked:
      'An access table that asks every direct route as a member not in the conversation, an admin, an owner, a guest, an outsider, someone removed, an agent token and a personal token, and expects the same 404 as an unknown id; a canary test that writes a unique word and reads every other surface and every other table for it; tests by name for leaving, groups, blocking, reports, limits, search, the download link, retention and account deletion; a live-connection test that a non-participant hears nothing; lint, typecheck, knip and the full suite.',
    feature: {
      name: 'Direct messages',
      where: 'Direct messages in the sidebar, once an owner turns them on under People',
      layers: [
        'Screen: a conversation list with search and unread counts, a thread with replies, reactions, pins and pictures, and block, report and leave',
        'API: every route reaches a conversation only through your own current place in it, and refuses agent and access tokens with the same 404',
        'Realtime: personal events and typing to participants alone, checked against the database each time',
        'Database: tables of their own, never named by workspace search or the export; a worker job deletes messages past the retention period hourly',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A calmer, sharper look across the app',
    brief:
      'The signed-in app has a new coat: Geist type, softer corners, cards that lift off the page, quieter lines and focus rings in your theme’s colour.',
    summary:
      'Every workspace page and your account now use Geist, the typeface the home page already had, with tighter headings and figures that line up. Corners follow one scale: 8px for buttons and fields, 10px for cards, 14px for panels and 18px for dialogs. Things are told apart by layers, not lines: a board column is a quiet lane and its cards lift off it, rising a pixel under the pointer; menus, the peek and dialogs sit on deeper shadows, which on light themes take the theme’s own ink instead of black. Borders inside panels are fainter, rows and menu items light up with the same soft wash on every theme, and anything that can take focus shows a ring in your accent. Empty places say what goes there in a soft panel with an icon, the account page groups its settings in panels, documents read as a page in 15px type, and the issue page gathers its fields in one panel. Nothing moves when you ask for less motion, and nothing loops. The landing pages are unchanged. The rules are written down in docs/DESIGN.md.',
    checked:
      'Typecheck, lint and the full test suite; a production build of the web app; then looked at on robis.me after deploying, on a board in a dark theme (Midnight) and a light one (Daylight) at a laptop size, and at a phone size, with nothing scrolling sideways.',
  },
  {
    date: '2026-12-15',
    area: 'Site',
    title: 'The landing page starts with the name, and scrolling tells the rest',
    brief:
      'The first screen is ROBIS and nothing else. Scrolling walks through its letters, and after S the promise and the way in rise under the whole word and stay.',
    summary:
      "The landing page's first screen is now the name alone, at the centre. Scrolling starts it: each letter lights in turn with what it stands for, Realtime, Offline, Boards, Idempotent and Sync. Once S has had its turn the whole word lights again, and Never lose a change, the line on what Robis is and the buttons rise beneath it. They stay for a whole screen of scrolling, until the demo takes over. Before, they rose on their own a moment after the page opened, which took the first screen away from the name. Get started is still in the header from the first moment, and the intro's buttons cannot be tabbed to while they are hidden.",
    checked:
      'Lint and typecheck; the landing page checked on robis.me at a laptop and a phone size after deploying.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A board opens cleanly in Safari',
    brief: 'Opening a board in Safari no longer makes the page throw itself away and draw again.',
    summary:
      "A board sits in its own part of the page, which the browser can bring to life a moment after the frame around it. Safari often did, and by then the frame had already loaded the board's name and your role, so the board's first draw showed the name and buttons where the page as sent had a placeholder. The browser saw the two disagree, reported an error and drew the board again. The workspace frame around it had the same race with who you are: in a sandbox its banner could show the real closing time where the page as sent had a placeholder. The board is now drawn once the page has settled, and the frame comes to life in the same moment as the part of the page that asks who you are, so there is nothing to disagree about.",
    checked:
      'Tests that the board waits for the page to settle and that the frame has no boundary of its own; the Safari (WebKit) checks in CI on an iPhone 15 and a Mac; lint, typecheck and knip.',
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Table and timeline views of a board',
    brief:
      'See a board as a sortable table or on a week-by-week timeline, filters kept, in a link you can share.',
    summary:
      "A Board, Table and Timeline switch sits beside the board's name. The table has a row per issue (key, title, status, priority, assignee, due, estimate, cycle) and sorts by any column from its header; a click peeks at the issue and J and K move between rows. On a phone it is a compact list. The timeline pins each issue to its due day on a week-by-week axis, today marked and cycles as bands, grouped by assignee or status, with undated issues listed below. The view and its sort or grouping are in the address, so a link opens the same view.",
    checked:
      'Unit tests for the view address, table sorting (stable, empty cells last), the timeline span, lanes, grouping and cycle bands; checked in a browser on a laptop and a phone; lint, typecheck and the full suite.',
    feature: {
      name: 'Board views',
      where: 'Any board: Board, Table and Timeline beside its name',
      layers: [
        'Screen: a sortable table and a week-by-week timeline; the view, sort and grouping kept in the address',
        "Data: the board's own issues and cycles from the sync engine, live as they change; no new route or table",
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Ask someone from chat, and it waits in their Needs you',
    brief:
      'Turn a chat message into an ask of one person, with a day if it has one; it waits on their home until it is answered.',
    summary:
      "Questions and requests used to get lost in the scroll. Now a message's menu (a right click, a long press, or Shift-F10) has Ask someone: pick who it is for (the person the message names, unless you pick another) and, if there is one, the day it is needed by. They are told at once, in the inbox's Priority tab, by email and on their phone, and the message carries a small mark in the room, such as Asked of Mia, due Fri, which turns red once the day has passed. On the home, the card that listed your issues is now Needs you: what was asked of you comes first, with who asked, in which room and by when, and Mark answered beside it. The one asked marks it answered, whoever asked can resolve it, and either can open it again. Only members of the workspace see an ask.",
    checked:
      "Route tests for who may ask, answer, resolve and reopen, for 404 to anyone outside the workspace, for the notification and the rate limit; unit tests for the states, the mark's words and the Needs you order; asks ranked in Priority; checked in a browser on a laptop and a phone; lint, typecheck and the full suite.",
    feature: {
      name: 'Asks from chat',
      where: "A chat message's menu, the mark under a message, and Needs you on the home",
      layers: [
        'Screen: Ask someone on a message, its mark in the room, Needs you with Mark answered',
        'API: asks made, answered, resolved and reopened by the asker or the one asked, members only, rate limited',
        'Notifications: an ask kind in Priority, by email and push',
        'Database: asks, one per message, with an index of open asks per person',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Forecasts for releases and cycles',
    brief:
      'A release still to ship now says when its open work is likely done, and a running cycle says the chance of finishing by its last day, both worked out from how much its boards actually finished each week.',
    summary:
      "Open a release and a Forecast card says, for example, Likely by Mon 11 Jan, almost surely by Mon 25 Jan, with the chance of being done by the day it is aimed at. The board's cycle bar says the chance its open issues are done by the cycle's last day, and when that is short of even odds, when they are likely done instead. Both come from the team's own history: issues finished each week on the boards involved, over up to twelve weeks and never before a board began. The coming weeks are played out 2,000 times, each week taking the count from one past week picked at random, and the dates are where half and 85 in 100 of those runs had finished. Each forecast says how many weeks it rests on, and How is this worked out? explains the method in two sentences. With fewer than three weeks of finished work it says there is too little history rather than inventing a date.",
    checked:
      'Unit tests for the seeded runs, percentiles and edge cases (no throughput, more open than the whole history, weeks with nothing finished, too little history); API tests for both forecasts, who may ask and the rate limit; tests for the wording; lint, typecheck and the full suite.',
    feature: {
      name: 'Forecasts',
      where: "A release's panel on the Releases page, and the cycle bar on a board",
      layers: [
        "Screen: a release card with two dates, the chance by its day and the weekly bars; one line under a running cycle's bar",
        'API: releases/:id/forecast and cycles/:id/forecast, members only, rate limited',
        'Model: a seeded Monte Carlo over issues finished per week, worked out on each request',
        'Database: done issues counted by week on the existing index; nothing stored',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A priority inbox you can trust first thing',
    brief: 'Priority now ranks what needs you, says why, and clears with a key or a swipe.',
    summary:
      "The inbox's Priority tab used to list kinds of notification newest first. Now it ranks what needs you, most pressing first: anything overdue, then due today, then your work that other issues are waiting on, then mentions, reminders, triage arrivals in your rota week, issues given to you, invitations and meeting changes, then what is due tomorrow or soon. Each entry says why in a few words (Overdue, holding up 2 issues, urgent; Mentioned you; Assigned to you), and a line at the top sums up the morning. Work that has been finished or cancelled since leaves Priority on its own. E or Delete marks an entry done, with Undo (or Z) for five seconds, and H still snoozes. On a phone, swipe an entry right for done or left to snooze. Comments, watched issues, replies and suggestions stay in Other.",
    checked:
      "24 unit tests of the ranking (every reason, ties, finished work leaving Priority, the summary line); 5 API tests of each entry's issue state, including a workspace you have left; swipe and key tests; lint, typecheck and the full suite.",
    feature: {
      name: 'Priority inbox',
      where: 'The inbox, Priority tab',
      layers: [
        'Screen: entries ranked with a reason line, a summary line, E to mark done with Undo, H to snooze, swipes on a phone',
        "API: each notification carries its issue's state (open, how many it holds up, its priority), worked out fresh; nothing new stored",
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'A weekly status draft for each board, posted only once someone approves it',
    brief:
      'Every Monday each busy board gets a draft update written from its week, with a suggested health and why. Edit it, approve it, and it posts; or discard it.',
    summary:
      "Writing a board's weekly update meant going back over the week by hand. Now, every Monday morning (or whenever you press Draft this week in a board's Updates), Robis writes the board's last seven days out as a draft: what shipped, what was started, what slipped past its due day and what is blocked, a few of each named, with how much was filed and logged. It suggests a health, with the reason in a sentence. It is worked out from the board's own issues, never sent to a model, and never posted by itself. Someone who may write updates reads it, changes the words and the health, and approves it; it then posts as an ordinary update, on the board and the feed, marked as approved by them. A discarded draft is not written again that week. Guests do not see drafts.",
    checked:
      'Unit tests for the drafting and the health rules; route tests for drafting, approving, discarding, guests, strangers and other workspaces, and the weekly look; lint, typecheck and the full suite.',
    feature: {
      name: 'Weekly status drafts',
      where: "A board's Updates panel, and the feed",
      layers: [
        'Screen: Draft this week, a draft to edit with a health picker, Approve and post, Discard, Draft again',
        'API: update drafts prepared, approved and discarded by those who may write updates, rate limited and audited',
        'Job: each Monday a draft for every board busy that week, never over one waiting',
        'Database: project_update_drafts, one waiting draft per board',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Product',
    title: 'Make the home yours',
    brief:
      'Choose which cards your home shows and in what order; it follows you to every device. Two new cards: Meetings today and Yours by board.',
    summary:
      'Edit home lists every card on your home with a switch to show or hide it and arrows to move it, by keyboard or by touch; on a laptop you can drag them too. Reset puts the usual home back. Two new cards join the others: Meetings today, with a way in once one is about to start, and Yours by board, how many of your open issues each board holds. Your arrangement is kept with your account (only which cards, in which order), so your phone and laptop show the same home, and a card added later appears in its usual place.',
    checked:
      "Unit tests for merging, moving and resetting; route tests that only known cards are saved, that saves are rate limited, and that nobody can read or change another person's home; checked in the browser on a laptop and a phone; lint, typecheck and the full suite.",
    feature: {
      name: 'Edit home',
      where: 'The home, Today, Edit home',
      layers: [
        'Screen: show, hide and order the cards; Meetings today and Yours by board',
        'API: auth/me/home-layout, your own layout only, known cards only, rate limited',
        'Database: users.home_layout, card ids and whether each is shown; cleared when the account is deleted',
      ],
    },
  },
  {
    date: '2026-12-15',
    area: 'Site',
    title: 'The landing page opens on the name, with the way in beneath it',
    brief:
      'The first screen shows ROBIS, and a moment later the promise and the way in rise beneath it, with no scrolling; they stay for a whole screen before the letters take over. The button to start or open your workspaces works again.',
    summary:
      "The landing page's first screen now opens on the name. A moment later Never lose a change, a line on what Robis is and the buttons rise under it, without a scroll, and they stay while you scroll almost a full screen before the letters take their turn. On a phone the name starts at the centre and moves up as they arrive. It is done in the page's styles, so it shows even before the page's script has loaded. The button under the name had stopped working: each letter's caption shares the same spot, hidden ones still caught the click, and once the line above the buttons was made smaller the buttons sat under them. Hidden captions now let clicks through and cannot be tabbed to. Search inside the app also focuses its own field again, not the top bar's, when you press Up from the first result.",
    checked:
      'Clicked with a real mouse in a browser on the local production build, as a visitor (to the intro) and signed in (to your workspaces), on a laptop and a phone; what shows at each scroll depth measured; the keyboard journey; lint and typecheck.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Quieter labels and tidier edges',
    brief:
      'Drop-down lists, roles, tags and headings no longer shout in capitals, and every screen lines up on one edge on a phone: home cards, the board toolbar, chat, the feed and the issue page.',
    summary:
      "Many small labels were set in capitals with wide letter spacing, so a role read as MEMBER and a priority as URGENT, and on a phone they looked like warnings. They now read as words in sentence case, and every drop-down list shares one style with its own arrow. Across the app, rows that started a few pixels apart now share the screen's edge: the home's cards and their lists, the board's toolbar (which now starts at the board's left edge and wraps as one block), chat's day divider (which now stays at the top as you scroll), the composers, the feed and the issue page's panels. On a phone the round New button still has its name for a screen reader, now spoken from the word itself rather than a separate label.",
    checked:
      'Every screen looked at on a phone and a laptop in the local app; a test for role names and one that fails if a label is set in capitals again; lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'The phone app, finished off',
    brief:
      'On a phone, Search now opens inside the app with the tab bar still under it, the inbox opens as a card above the tab bar, and the top bar shows only the round plus. The calendar no longer redraws itself as it opens.',
    summary:
      "Seen on an iPhone after the tab bar went live, three things were off. Some of the phone-only styles were never made: the board's own screen size for laptops switches off Tailwind's way of writing styles for small screens only, so the top bar still showed Chat and a boxed New, and the inbox opened off the left edge. Those styles are now written for the phone first and undone for larger screens, and a test fails if the old way is used again. Search opened as a page of its own with no tab bar, so the only way back was the browser's; it now opens inside the app. And the calendar and the year in review read the time zone while the page was drawn, so the page as sent (drawn in UTC) and the page in the browser disagreed and the browser drew it again; they now draw in UTC first and switch to your zone a moment later.",
    checked:
      'Checked on the live site at iPhone size; a test against small-screen-only styles; lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Catch me up',
    brief:
      'Back after a while? A Catch me up card on the home says what changed since you last looked: issues filed, moved or finished, new comments on issues you follow, where you were mentioned, and the rooms with messages waiting.',
    summary:
      'Coming back to Robis used to mean opening each board and room to see what had moved. Now the first card on the home, under Today, gathers it in one place, across every workspace you are in: issues others filed, moved to another column or finished; how many new comments are on issues you watch or are assigned, opening at the newest; where someone mentioned you; and each room with messages waiting, with how many. Every line is a link. Nothing you did yourself is listed, since it is not news to you. Your last visit is kept in this browser, so the card reads from then (a day back the first time, at most a week back), and a reload keeps the same list until you choose Mark as seen. With nothing new, it says you are up to date.',
    checked:
      'API tests for what is listed and what is left out (your own changes, other workspaces, muted rooms, more than a week back); tests for the wording and the remembered visit; lint, typecheck and knip.',
    feature: {
      name: 'Catch me up',
      where: 'The home, Today, the first card',
      layers: [
        'Screen: grouped lines for issues, comments, mentions and chat, each a link, and Mark as seen; the last visit kept in this browser',
        'API: workspaces.catchUp, across your workspaces since a moment, at most a week back; mentions come from the inbox',
      ],
    },
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'An app on your phone',
    brief:
      'On a phone a workspace now works like an app: a tab bar at the bottom for Feed, Boards, Chat, Inbox and Search, a one-line bar at the top, and only the middle scrolls. Tapping a text box no longer zooms the page in and leaves it stuck there.',
    summary:
      "On an iPhone a workspace was a web page squeezed small: two rows of controls at the top, the search box among them, and the whole frame could be dragged past its edges. Tapping any text box zoomed Safari in, because its text was under 16px, and the page stayed zoomed with no way to scroll back. Now the top bar is one row: the workspace's name, which opens the menu with the boards and docs, a round plus for a new issue, and you. At the bottom is a tab bar in reach of a thumb, as phone apps have it: Feed, Boards, Chat and Inbox, each with a count of what is waiting, and Search at the end, where Apple's guidance puts it. The page between them is the only thing that scrolls, and the page itself no longer moves at the edges. Every text box on a touch screen is 16px, so nothing zooms, and pinch-to-zoom still works. While you type, the tab bar steps aside for the keyboard. The inbox opens as a card above the tab bar. Ideas came from Apple's tab bar guidance and from how Instagram and Linear moved Create to the top of the screen.",
    checked:
      'Tests for which tab is current and for the badge counts; lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Checked in Safari',
    brief:
      "Every change is now checked in Safari's own engine, as an iPhone and on a Mac. Its first run found two faults, both fixed: a board's first load briefly redrew itself, and on an iPhone the site's Get started button broke over two lines.",
    summary:
      "The browser checks ran only in Chrome, even when pretending to be a phone. Now each change is also opened in WebKit, the engine inside Safari, as an iPhone 15 and as Safari on a Mac: the landing page, the tour, What's new and a board, looking for page errors, a page that scrolls sideways and short labels broken over lines, and checking that a right click on a card and a held finger on a chat message open their menus. The first run found two faults. Opening a board for the first time, the page as sent and the page in the browser disagreed about the theme picker's choice when your last workspace had a theme of its own, so the browser threw the page away and drew it again; the remembered theme is now read just after the page has settled. And on an iPhone the site's header had no room for Get started on one line beside its links; Overview and What's new now give it room there (the logo goes home, and What's new is in the footer).",
    checked:
      'The new WebKit check in CI, desktop and iPhone; the theme tests; lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-14',
    area: 'Site',
    title: 'The first screen says it all',
    brief:
      'The landing page now opens with the promise, what Robis is and the way in under the name, so a visitor knows all three without scrolling; the letters still take their turns as the page moves, and the live demo further down asks you to cut the network and try to lose something.',
    summary:
      'The landing page used to open on the name alone: the claim, what Robis does and the buttons to start only came after scrolling through all five letters. Now the first screen carries them under the name: Never lose a change, a line on what Robis is (issues, documents, chat and meetings in one workspace, live for everyone and still working when the network is not), and Get started beside Try it without an account. As the page scrolls the letters take their place, as before, and the buttons are out of the tab order while hidden. The demo further down has its own heading now, Cut the network. Try to lose something., with a line on how to try it, so the page no longer says the same thing twice.',
    checked:
      'Lint, typecheck and the full suite in CI; the accessibility journey over the landing page; opened on robis.me at a laptop, a short laptop and a phone size after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Next up, in the top bar',
    brief:
      "Beside the workspace's name at the top of every workspace page, the meeting under way or starting within the hour, in any of your workspaces: its name, how long until it starts or ends, and Join near its time.",
    summary:
      "A meeting could start while you were deep in a board, with nothing on the page to say so. Now, while one is under way or due within the hour, in any workspace you are in, the top bar names it beside the workspace's name: a green dot and the minutes left while it runs, or how far off it is, with Join from ten minutes before its start when it has a link, and its name opening the meetings page. With nothing that close it shows nothing at all, and where the bar is too narrow to hold it beside the name it steps aside rather than squeeze the name.",
    checked:
      'Unit tests for choosing the meeting (none, none within the hour, one starting soon, one under way first, the earlier of two, the latest begun of two overlapping); lint, typecheck and the full suite in CI; checked on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Your day, at a glance',
    brief:
      'The home now fits one screen on a laptop or desktop: what is assigned to you, a plan for the rest of your day and your mentions side by side, each scrolling inside itself; your workspaces moved to a section of their own beside Today.',
    summary:
      "The home used to run down the page: the greeting, the cards, then every workspace below, so the day could only be read by scrolling. Now, on a screen wide and tall enough, it is held to the window. A switch under the greeting picks Today or Workspaces (kept in the address, so a reload or a link opens the same one, and moved with the arrow keys). Today sets three cards side by side, each as tall as the room and scrolling inside itself, so all of them are seen at once and none is cut off: Assigned to you; Your day, which lays out the rest of the day to six o'clock, meetings at their times and the gaps between them given to your issues, what is due first, in fifty-minute focus blocks with ten minutes' break, under a bar showing the shape of the day, with what is next named beside its title and Join near a meeting's time; and Mentions. The activity river gives up height first on a short window. On a phone the cards stack and the page scrolls, as before.",
    checked:
      'Unit tests for the plan (it starts at the next quarter hour, works around meetings, leaves gaps too short to focus in, shows a meeting under way from now, uses each issue once, and stops at the end of the day) and for the sections in the address and their keys; lint, typecheck and the full suite in CI; opened on robis.me at several window sizes after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'One line of filters, and a message box that fits',
    brief:
      "A board's filters now sit behind one Filter button: the ones in use show as words along the bar (Status: Done), each taken off with a tap, with Order at the end; the chat's message box keeps its hint on one line, drops the keyboard tip where there is no room for it, and its buttons stand level.",
    summary:
      'A board used to show ten dropdowns at once, which wrapped into ragged rows of different widths as the window narrowed, with the order on a line of its own. Now the bar is one line: the saved view, Mine, a Filter button counting the filters in use, then each filter in use read as words (Status: Done, Assignee: Ana), taken off with a tap, Clear filters, and Order at the end. Filter opens a panel of every field, each named above its choice, in even columns; F still goes straight to Status, Escape or a click elsewhere closes it, and Tab past the last field moves on. In chat, a narrow room used to wrap the box\'s hint onto a second line and cut it off, and cut the keyboard tip to "Enter to send," with nothing after; the hint now stays on one line, the tip steps aside when the box is too narrow to show it whole, the message box, Later and Send are one height, and Replies is framed like Photo and Camera beside it.',
    checked:
      'Unit tests for reading the filters in use as words (in the order offered, your own name left to Mine, a choice no longer offered still shown so it can be taken off); the keyboard smoke test (F to Status, saved views) in CI; lint, typecheck and the full suite; checked on robis.me at several window widths after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Site',
    title: 'Download Robis',
    brief:
      'A Download page (linked along the top and the foot of the site) installs Robis on the device you are on: one button where the browser offers it, the two taps on an iPhone, Add to Dock on a Mac, and the steps for every other device.',
    summary:
      'Robis is a web app, so it installs from the browser rather than an app store, but nothing on the site said how. Now Download, along the top of every public page and at its foot, opens a page that works out the device in hand: where the browser offers its own install prompt (Chrome or Edge on a computer or Android) a single Install Robis button brings it up; on an iPhone or iPad it shows the two taps (Share, then Add to Home Screen); Safari on a Mac is told File, then Add to Dock; a browser that cannot install says which can; and an installed copy says so. The steps for every other device are listed below, for setting up the next one. The page is in the sitemap.',
    checked:
      'Unit tests for telling the way from the browser (installed, an install prompt, an iPhone and an iPad that calls itself a Mac, Safari on a Mac, Android, Chrome or Edge without a prompt yet, and a browser that cannot) and for the steps of each; the sitemap test; lint, typecheck and the full suite; opened on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'A roomier, readable home',
    brief:
      'The home now scrolls like a page instead of squeezing onto one screen: Assigned to you takes the wide side with each issue’s whole title, key, workspace and due day, Mentions and Today’s meetings sit beside it, and the activity river is taller, shows its busiest day, pins a day on a click and switches between two weeks and one.',
    summary:
      'On a large screen the home fitted everything onto one screen, so each card was a sliver whose rows scrolled out of sight and were cut in half. Now the page scrolls and each card shows its rows whole. Today is laid out as a bento: Assigned to you takes the wide side, each issue with its title over up to two lines, its key, its workspace marked in that workspace’s colour and when it is due, its status beside it and Show all past the first six; Mentions, with the start of what was said over two lines, and Today’s meetings stack beside it. The activity river is taller, keeps the busiest day well below the top with a faint line and its count, so a run of equally busy days reads as busy rather than cut off, and puts a dot on that day. A click (or Enter) pins a day, whose tooltip then links to each workspace’s activity, and Escape or a click elsewhere lets go; a switch shows the last two weeks or the last week up close.',
    checked:
      'Unit tests for the room above the busiest day, finding the busiest day, the river by keyboard (arrows, Enter to pin and let go, Escape) and the last week of a series; the full suite, lint, typecheck and knip; looked at on robis.me and on the local stack with a full day of activity.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'A board no longer jumps as it opens',
    brief:
      'Opening a board, the page no longer jumps down as its parts arrive: the box for a new issue, the cycle’s bar, the filters, the chat’s stories and room topic, the feed’s stories and, when trying Robis, the sandbox’s notice all have their room from the start.',
    summary:
      'A board drew its columns first and then, a moment later, the parts that wait on a reply: the box to add an issue once your role was known, the filters for cycles and releases, the cycle’s bar, and for a visitor the line saying it is a sandbox. Each pushed the board down as it came, so what you were about to click moved; a measure of how far a page jumps while loading put it at 0.56, where a tenth is already poor. Now each keeps its room while it loads: the new-issue box shows, still, until your role is known (and goes only for someone who may not add issues), the filters still to come are held as greyed selects, the cycle’s bar keeps its height, and the sandbox’s notice is drawn unseen until the account is known. For that last one the browser keeps a small cookie saying only that it is in a sandbox, read by the server so the room is there from the first paint; it holds nothing about you, goes when the sandbox ends or after a day, and the privacy notice (a draft) says so.',
    checked:
      'Measured on robis.me in a sandbox, reloading the board with a recorder of every layout shift and what moved, before and after each part; unit tests for the sandbox note’s cookie; the full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-14',
    area: 'Site',
    title: 'What’s new shows every entry at once',
    brief:
      'On What’s new, only the first few entries now rise in one after another; the rest show straight away, where an entry a hundred down used to stay blank for seconds. Its feed link is underlined, and its buttons and the tour’s notes are named by the words they show.',
    summary:
      'Each entry on What’s new rose in a moment after the one above it, which reads well for the first few but, with more than a hundred entries, left one far down the list blank for several seconds for anyone who scrolled to it quickly. Now only the first eight are staggered and the rest arrive together. Two smaller fixes from an accessibility audit came with it: the link to follow the page in a feed reader is underlined rather than told apart by colour alone, and each entry’s Copy link button, like each note in the Get started tour, is named for a screen reader and for voice control by the words it shows (Copy link, ROB-3 Fix the login copy), so saying what you see reaches it.',
    checked:
      'Lighthouse on robis.me before and after (the feed link and the mismatched names gone from its findings); the list checked by eye scrolled quickly to its end; lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Finishing a cycle is cheered',
    brief:
      'When the last issue in a board’s cycle is done while you are looking, the cycle’s bar glows and a line says everything in it is done, for a few seconds.',
    summary:
      'A card moved into Done already gets a moment of its own; finishing a whole cycle did not. Now, when the last counted issue in the cycle shown above a board is done while you watch (moved there by you or anyone else), its progress bar glows from the accent to Done’s green and a line beneath says Everything in that cycle is done, then both settle after a few seconds. A screen reader hears the line. It is never shown for a cycle that was already finished when the board opened, nor for one with nothing in it, and taking the last open issue out of a cycle counts as finishing it. Under reduced motion the line shows without the glow.',
    checked:
      'Unit tests for when a cycle counts as just finished (the last issue done while watching, the last open one taken out, never one already finished or empty, never another cycle in its place). The full suite, lint, typecheck and knip; watched on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'A room stays at its newest message',
    brief:
      'Opening a chat room lands on its newest message even when something appears under the list just after, such as a tip, the reply bar or a message waiting to send.',
    summary:
      'A room opens at its newest message and stays there while it is the one in view. But when something was drawn under the list in the moment after it opened (the tip about a message’s menu, the reply bar, a message waiting to send), the list grew shorter and the newest message could be left just below the fold. The browser reports the scroll before the resize within the same frame, so the room took the resize for the reader scrolling away. Now a scroll that comes with a change in the list’s height is left to the resize to settle, which keeps the room at its end; scrolling up yourself still leaves it where you put it, with Jump to latest for what arrives. A menu opened on a message now closes when you scroll, by wheel or finger, but not when the room moves itself to keep its newest message in view, which on a phone was closing it as it opened.',
    checked:
      'Reproduced on robis.me with a long room and the tip showing (the newest message sat 69 pixels below the fold), and gone after the fix (it lands at the end); the browser journeys that open a long conversation at its newest message and read up in a room; the full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-14',
    area: 'Site',
    title: 'Link to a chapter of the tour',
    brief:
      'The Get started tour now keeps the chapter you are on in its address (robis.me/start?slide=desk), so a link opens that chapter and a reload stays where you were.',
    summary:
      'The tour before sign-up always opened at its first chapter, so there was no way to send someone straight to the part about sorting the desk or working as a team, and a reload sent you back to the start. Now the address names the chapter you are on as you turn through it, without filling your browser’s history with every turn, and a link with that name opens there. The first chapter needs no name, and a name the tour does not know opens the first.',
    checked:
      'Unit tests for reading a chapter from a link (one it knows, nothing, and a name it does not know) and for the address of each chapter. The full suite, lint, typecheck and knip; opened by link and turned on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Right-click a chat room',
    brief:
      'In the chat’s list of rooms, right-click a room, or press Shift-F10 on it, to open it, mark it read, mute or unmute it, or copy its link, without leaving the room you are in.',
    summary:
      'Muting a room meant opening it first, and marking one room read meant Mark all read or going there. Now a right click on a room in the list (or Shift-F10 with it focused) opens its menu: Open, Mark read when messages wait there, Mute or Unmute, and Copy link, which says Link copied once it is on your clipboard. The room you are in is not offered to open, and Escape puts the menu away before the list. It is the same menu as a message’s and a card’s, so it keeps inside the window and moves by arrow keys and first letters.',
    checked:
      'Unit tests for the room’s choices (another room with messages waiting, the room you are in, a muted room, what Copy link says, and nothing offered that the panel cannot do), each doing what it says. The full suite, lint, typecheck and knip; tried on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Undo a new priority',
    brief:
      'Giving a card another priority on a board, from its menu or with P and a number, now offers Undo at the foot of the screen, as moving a card does; Command-Z or Control-Z takes it back too.',
    summary:
      'Moving a card to another column offered Undo for a few seconds, but changing its priority, just as easy to do by mistake from a menu or a key, did not. Now it does: the note says, for instance, WR-6 is now Urgent, with Undo beside it and Command-Z or Control-Z doing the same while it shows. It is one note for the board, so whichever came last, a move or a new priority, is what Undo takes back. Choosing the priority a card already has changes nothing and offers nothing, and if someone else changes that card’s priority in the meantime, Undo leaves theirs alone.',
    checked:
      'Unit tests for a priority change as an offer to undo (what it was, nothing for the same priority) and for what the note says of a move and of a priority. The full suite, lint, typecheck and knip; tried on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Finishing a card feels like it',
    brief:
      'Moving a card into Done, by dragging it, from its menu or with a key, now plays a short ring in Done’s green and a tick at its corner, once, after it lands.',
    summary:
      'Finishing something on a board looked the same as any other move. Now a card that arrives in Done from another column, however it got there, gets a moment of its own once it has landed: a ring in the green that marks Done opens around it, and a tick pops up at its corner and fades. Reordering cards within Done, or moving one out again, plays nothing. Under reduced motion nothing plays at all.',
    checked:
      'Unit tests for when a card counts as finished (moved into Done from any other column, not reordered within it or moved out). The full suite, lint, typecheck and knip; watched on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Right-click a card',
    brief:
      'Right-click a card on a board, or press Shift-F10 on it, for a menu at the pointer: open it here or in a new tab, take it, copy its link, move it to another column or give it another priority, its own column and priority ticked.',
    summary:
      'Everything you could do to a card from the keyboard or by dragging it was spread over keys to learn and buttons on the open issue. Now a right click on a card opens its menu where you clicked: Open, Open in a new tab, Take it (or Give back when it is yours), Copy link, then under Move to each of the board’s columns and under Priority each priority, the card’s own ticked. A move can be undone as any move can. Copy link says Link copied once the link is on your clipboard, or Could not copy if the browser would not let it. With the keyboard, Shift-F10 or the menu key opens it beside the focused card, arrows and a first letter move through it, and Escape puts it away and hands focus back to the card. Someone who may not change cards sees only Open, Open in a new tab and Copy link; a card not yet saved has nothing to link to. On a phone, holding a card still opens its own menu from the bottom of the screen, as before, and Shift with a right click keeps the browser’s menu. ? on a board lists it.',
    checked:
      'Unit tests for the menu’s choices (their order, the card’s own column and priority ticked and changing nothing, Give back for your own card, nothing to take for nobody known or a card not yet saved, and only opening and copying for someone who may not change cards) and for the board’s shortcut list. The full suite, lint, typecheck and knip; checked on robis.me after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'A message’s actions on a right click',
    brief:
      'A chat message’s actions no longer pop up as you move the pointer over it. Right-click a message, press and hold it on a phone, or press Shift-F10, for a menu with every reaction in one row, then Reply, Edit, Remind me, Pin, Save, Mark unread, Copy text, Copy link, Make an issue and Delete.',
    summary:
      'Moving the pointer down a busy room flashed a strip of small buttons over every message it crossed, and in a narrow chat panel their words broke over two lines and ran off its edge. Now nothing appears as the pointer passes. A right click on a message opens its actions at the pointer, growing out of it: every reaction in a row at the top, yours marked, then each action this message allows you, with Delete set apart below a line. On a phone, press and hold the message (with a small buzz where the phone has one); with a keyboard, Shift-F10 or the menu key opens it for the message you are in, and Tab still reaches the actions themselves. Arrow keys, Home, End and a first letter move through it, and Escape or a click elsewhere lets it go, back to where you were typing. An action that answers in words, as Copy link’s Copied, shows them a moment before the menu closes. A right click on a link, a picture or text you have selected still opens the browser’s own menu, as does Shift with it. Delete now asks once more, quoting the message, before it goes, as deleting a comment does. Until you have used it once, a quiet tip just above the message box says how to open it (press and hold on a touch screen), and Got it puts the tip away; it is remembered in this browser only. Unread is now called Mark unread. ? lists Shift-F10.',
    checked:
      'Unit tests for moving through a menu by keyboard and keeping it inside the window at any corner. The journeys that press a message’s actions, the full suite, lint, typecheck and knip; checked in a browser after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'Toolbars that fit their room',
    brief:
      'The actions above an issue and in the chat’s header now fit whatever room they have: each stays on one line, and those that do not fit go into a More menu (⋯), coming back as the window or the chat panel widens. The room’s name in the chat header no longer runs over Mute, and the bar along the top no longer lets the search box cover New or a badge cover Chat on a tablet or phone.',
    summary:
      'An issue opened beside a board had a dozen actions in a row, and when the room ran short their words broke over two lines (Open / as page, Copy / Markdown). In the chat’s header, a narrow panel let the room’s name run over Mute and Insights. Both rows now measure the room they have as the window, a panel’s edge or the layout changes: every action shows, each on one line, while they fit, and the rest go into More (⋯) at the end of the row, last first, opening a menu that keeps inside the window. Discuss and Open as page are the last to go; Delete and Close always stay. A hidden action still answers its keyboard shortcut (Shift-Y still copies the branch), and pressing it in More does exactly what pressing it in the row would, with its Copied showing a moment in the menu. The room’s name now shortens with an ellipsis rather than spilling over its neighbours. A comment on an issue does the same: its writer’s name and time come first, Delete stays at the end, and Copy text, Copy link and Edit fold into More when a phone or a narrow peek has no room for them. Along the top of a workspace, the buttons on the right now keep the room they need and the workspace’s name shortens instead, so on a tablet the search box no longer covers New and Set status no longer breaks over two lines; the Owner and Demo badges show only where there is room for them beside the name, giving way before the name is shortened (the banner above already says a demo is a demo), and Focus, still on \\, shows its button from a laptop’s width up. Below a laptop’s width the way back to your workspaces is an arrow, leaving the room to the workspace’s name. The name always keeps some room, so on a tablet the search box gives way before the name does. A board’s column names are read whole: in a narrow column (a chat open beside the board, a smaller window) Limit and Fold move to their own line under the name, in every column alike so the cards stay level, and only a column narrower still shortens its name, which then shows whole when pointed at.',
    checked:
      'Unit tests for how many actions fit (all, as many as leave room for More, none, an action that draws nothing) and for what a hidden action is called in More. The journeys that press the issue’s actions, the full suite, lint, typecheck and knip; checked in a browser at several widths after deploying.',
  },
  {
    date: '2026-12-14',
    area: 'Product',
    title: 'The activity river keeps its shape',
    brief:
      'The two-week river on your home page is now drawn at its real size, so it keeps its shape as the window changes, with rounded crests and room above the busiest day. Point at a band or a workspace’s name to light it, press the name to hide or show it, and step through the days with the arrow keys.',
    summary:
      'The river was drawn once and stretched to fit, so a wide window flattened it and a busy run of days met the top of the box in a flat shelf, which read as cut off. It is now measured and drawn at the size it is shown, as the window, the layout or a phone’s turn changes it. Its curves follow each rise and fall without overshooting, so a steady climb is one slope and the busiest day is a rounded crest with room above it. Pointing at a day puts a dot on each workspace’s crest beside the counts; pointing at a band, or at a name under the river, lights that workspace and dims the rest, and pressing a name hides or shows its band (the last one showing stays). Each workspace keeps its colour as others come and go. With the river focused, the arrow keys, Home and End step through the days and a screen reader hears each one; Escape clears it.',
    checked:
      'Unit tests for the curve (a steady rise is one slope, it passes through every day, a crest is level only at its top, nothing leaves the box), the band under the pointer, stepping by keyboard, hiding and showing without emptying the river, and the room above the busiest day at any height. The shape drawn at three widths and looked at. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'E edits your profile',
    brief:
      'On your own profile, E now opens Edit profile, as E on an issue opens its description; it keeps out of the way while you type or a dialog is open.',
    summary:
      'Changing your bio or intro meant finding Edit profile with the mouse. Now, on your own profile, E opens the editor, as it opens an issue’s description; with G then Y to get there, your profile is two keys from anywhere. It does nothing on anyone else’s profile, while you type, with a dialog open, or with Command, Ctrl or Alt held, and ? on a profile lists it.',
    checked:
      'Unit tests for the key (E alone in either case; nothing with Command, Ctrl or Alt, held, or another key). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'Pronouns on a profile',
    brief:
      'A profile can now say its person’s pronouns (she/her, they/them), beside their name, written as they choose, as GitHub has them.',
    summary:
      'There was nowhere for someone to say how they would like to be referred to. Now Edit profile has Pronouns, written however the person chooses, and they show beside the name on their profile, on the People page, when their name is pointed at in chat or on a comment, and beside it when someone goes to @mention them. Like the rest of a profile they are optional, for this workspace alone, and seen only by its members; nobody is asked for them.',
    checked:
      'API tests: pronouns trimmed and saved, shown to the workspace and in the members list, nothing when none are given, and their length kept to thirty characters; unit tests for the name’s hover with them. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'A profile says when someone joined',
    brief:
      'Every profile now says when its person joined the workspace (Joined December 2026), on the row under the name, as GitHub does.',
    summary:
      'How long someone had been on the team was nowhere on their profile, though the workspace knew. Now the row under a profile’s name says it, Joined and the month and year, beside where they work and study when they have said; it is there on every profile, whether or not the rest has been filled in.',
    checked:
      'A unit test for the month and year. The keyboard journey finds Joined on a profile. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'G then Y goes to your profile',
    brief:
      'G then Y now opens your own profile in the workspace, beside G then P for People and the rest; the note that shows after G lists it.',
    summary:
      'G then a letter goes to the workspace’s pages (Feed, Calendar, People and the rest), but your own profile, now with a bio, an intro and a year to look at, took a trip through People. Now G then Y opens it straight away, and the note that appears after G lists it with the others. Before Robis knows who you are, which is only a moment after a page opens, it goes to People instead.',
    checked:
      'Unit tests for the key (your profile by who you are; People while that is not known yet; each letter still one page). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'Closing a dialog on a board gives focus back where it was',
    brief:
      'A card moved by keyboard and then a dialog opened (the shortcut help, the palette) no longer pulls focus onto the card when the dialog closes; it goes back to what opened the dialog.',
    summary:
      'A card moved to another column by keyboard is drawn anew, and for a moment after, the board puts focus back on it so you can keep going. If a dialog opened in that moment (the shortcut help, the palette) and was closed, the board saw focus fall to the page as the dialog let go and put it on the card, not on what opened the dialog. Now a dialog opening ends that moment: focus belongs to the dialog, and on closing it goes back where it came from. Found when the keyboard journey caught it once in CI.',
    checked:
      'The keyboard journey’s dialog checks (each dialog closed by Escape hands focus back to what opened it) pass, and the board-key journeys that follow a moved card with focus are unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'Recent searches, one press to run again',
    brief:
      'Opening the search box empty (a click, or /) now offers your last few searches in that workspace, one press to run again, with Clear to forget them; they stay on your device and go when you sign out.',
    summary:
      'Looking for the same thing twice meant typing it twice. Now the search box at the top remembers what you searched for, when you pressed Enter or opened a result there or searched on the search page itself, and shows the last five when you open it empty (with a click, or /): press one and its results are there. Clear forgets them all. They are kept on this device only, the way unsent drafts are, so they go when you sign out and a shared computer never shows the next person what you looked for; nothing about them is sent anywhere. Making this found that what a device keeps (recent searches, and unsent drafts) was only kept across a reload once the device had been claimed for you, which signing in through the form did but some pages never asked for; now any workspace page claims it, so both survive a reload however you signed in.',
    checked:
      'Unit tests for the list (newest first, each kept once whatever its case, spaces tidied, at most five). The keyboard journey searches from the top bar, goes to another page, opens the box empty and finds the search offered under Recent searches. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'A due day says today when it is today',
    brief:
      'The inbox notes that an issue or a release is due, or a cycle ends, now say tomorrow, today or past as you read them, where before they said tomorrow even on the day itself.',
    summary:
      'The note that an issue given to you is due comes the morning before, and it said Due tomorrow for good: read on the day, or after, it was wrong. Now the note carries the day the issue is due, and the inbox words it from today as you read it: Due tomorrow the day before, Due today on the day, Was due after it. The same goes for a cycle ending (ends tomorrow, ends today, has ended) and a release due (is due tomorrow, is due today, was due). Notes sent before today, which do not carry their day, still say tomorrow, as they did; the email, which goes out the morning before, says tomorrow, which is then true.',
    checked:
      'The issue-due test now finds the note carrying its day and worded Due tomorrow the day before, Due today on the day and Was due after; the cycle-ending and release-due tests find their notes carrying their day; unit tests for the wording (later, tomorrow, today, past), and an older note without its day, or with something that is not a day, saying tomorrow. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'A board on a phone comes back to the column you were on',
    brief:
      'On a phone, where a board shows a column at a time, leaving it and coming back now opens it on the column you were on, rather than the first.',
    summary:
      'On a phone the board’s columns sit side by side, one in view at a time. Swipe across to In progress, open a card’s issue, come back, and the board opened at its first column again, a swipe or two from where you were. Now each board remembers, for this visit, where its columns were left, and opens there again. It is kept in the browser for the session only, and if the browser keeps nothing (private browsing) the board opens at its start as before. On a wider screen, where every column is in view, nothing changes.',
    checked:
      'Unit tests for keeping the place (per board, read back; nothing kept, a bad value or no storage meaning the start; storage that refuses costing nothing more). The phone journey jumps to the Done column, leaves the board, comes back and finds Done still in view. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'A comment notification opens at the comment',
    brief:
      'Being told of a comment on an issue, or of a mention in one, now opens the issue at that comment, from the inbox or the email, rather than at the top of a long discussion.',
    summary:
      'A notification about a comment (someone commented on your issue, or named you in a comment) opened the issue at its top, and on a busy issue the comment you were told about was a long scroll down. Now the notification remembers which comment it is about, and both the inbox and the email open the issue at that comment, marked and with focus on it. Notifications made before today still open the issue as before.',
    checked:
      'Unit tests: an inbox entry and an email about a comment lead to the issue at the comment, and an older one without it to the issue; every other inbox and email link unchanged (the notification tests, 111 of them, pass). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'A link to a feed post opens at it',
    brief:
      'Feed posts now have Copy link, and a link to a post (from Copy link, the inbox, or the email that says someone mentioned you there) opens the feed at that post, where before it opened at the top, or from the inbox at the workspace’s home.',
    summary:
      'The email telling you someone named you in a post linked to that post, but the feed opened at its top and left you to find it, on whichever tab you had last chosen; the same mention in the inbox did not lead to the feed at all, but to the workspace’s home. Now a link to a post, from the email or the inbox, opens the feed on Everyone, where any post can be, scrolls to the post, marks it and puts focus on it; if it is older than where you had caught up, the earlier posts are shown first so it is there to go to. Each post also has Copy link beside its author, for pointing someone at it.',
    checked:
      'Unit tests for reading a link to a post (the post named, nothing else), finding it among the feed’s items, and an inbox mention in a post leading there (every other inbox link unchanged). The feed journey, with Following last chosen, opens a link to a new post and finds the feed on Everyone with focus on that post, then presses its Copy link and finds that address. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'Find someone on the People page',
    brief:
      'Once a workspace has six or more members, the People page has a box to find someone by name, username, what they do or their bio, so @design finds the designers.',
    summary:
      'In a growing workspace the People page became a long list to scroll for the one person you wanted, and nothing found the backend people unless you knew their names. Now, once there are six members or more, a box above the list finds people as you type: by name, username, what they do here or their bio, every word you type having to fit, capitals and accents never mattering (zoe finds Zoë), an @ before a username read as the name. Nothing typed shows everyone; nothing that fits says so. Smaller teams see the list as before, without a box they do not need.',
    checked:
      'Unit tests for the finding (by name, username, title or bio in any case; every word fitting; accents not needed; nothing typed and nothing fitting). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'See how a chat room is going',
    brief:
      'A chat room’s header now has Insights: its last two weeks a bar a day, the messages people reacted to most, and who writes there most, as Slack shows a channel’s.',
    summary:
      'Whether a room was busy or quiet, and what in it had landed with people, was something to scroll back and guess. Now Insights beside Pinned in a room’s header shows how it has been going: a bar for each of the last fourteen days with the total, the three messages people reacted to most in the last thirty days (choosing one goes to it in the room, as a pin does), and the three people who wrote most there in that time. It is there for anyone who may read the room, and shows nothing of any other.',
    checked:
      'API tests: messages a day over two weeks, the most-reacted messages in order with their counts, who wrote most, for a guest as for anyone; an empty room shows two weeks of nothing; a stranger, and a room that is not there, a 404. The chat journey opens Insights in a room and finds its two weeks and who writes most. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Room insights',
      where: 'Chat, Insights in a room’s header',
      layers: [
        'Screen: a bar a day for two weeks, the most-reacted messages (choosing one goes to it), and who writes most',
        'API: channels.insights, for anyone who may read the room',
      ],
    },
  },
  {
    date: '2026-12-12',
    area: 'Product',
    title: 'Copy the words of a chat message or a comment',
    brief:
      'A chat message’s actions, and an issue comment’s, now include Copy text beside Copy link, for its words as written without picking them out by hand.',
    summary:
      'Taking a message’s words elsewhere (into an issue, a document, another room) meant selecting them by hand, which in a busy room catches the name and time as well. Now the actions that appear over a message have Copy text, which copies its words exactly as they were written, links and @names included, and says Copied for a moment. Comments on an issue have it too, beside their own Copy link. A picture with no words has nothing to copy, so it is not offered there.',
    checked:
      'The chat journey presses Copy text on a message, and the keyboard journey on a comment, and each finds exactly its words copied. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Copy a link to someone’s profile',
    brief:
      'A profile now has Copy link beside its buttons, for pointing a teammate at someone; the link opens only for members of the workspace, as the profile does.',
    summary:
      'Sending someone to a teammate’s profile meant copying it from the address bar. Now every profile has Copy link, beside Edit profile on your own and beside Follow and Mute on anyone else’s, and it says Link copied for a moment, or that it could not. The address it copies opens only for members of the workspace; anyone else sees what they would for any page that is not theirs to see.',
    checked:
      'The keyboard journey presses Copy link on a profile and finds that profile’s address copied. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Preview your intro before you save it',
    brief:
      'Writing your profile’s intro, Preview now shows it as it will read (headings, lists and links), as GitHub previews a README, and Write goes back to the words.',
    summary:
      'An intro is plain text read as a README, so whether a # made a heading or a - a list showed only once it was saved. Now the intro in Edit profile has Write and Preview beside its name: Preview shows exactly what your profile will show, drawn by the same code, and Write returns to the box with your words as you left them. An empty intro says there is nothing to preview yet.',
    checked:
      'The keyboard journey opens the editor from Add an intro, writes a heading and a list, presses Preview and finds the heading drawn in place of the box. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'The tab names the issue open in the peek',
    brief:
      'With an issue open in the peek over a board, the browser tab now names that issue, and goes back to the board’s name when the peek closes.',
    summary:
      'Tabs name their page now, but an issue opened in the peek over a board left the tab saying the board, so a tab you came back to did not say which issue you had been reading. Now the tab names the issue in the peek (REL-4 Fix the login · Robis), follows it as J and K move through the column, and says the board again once the peek closes. Underneath, each page or panel that names the tab takes its turn: the newest open one is shown, and the one beneath comes back when it goes.',
    checked:
      'Unit tests for which title is shown (the newest open page or panel, the one beneath once it goes, plain Robis with none). The keyboard journey opens an issue in the peek, finds its key and title in the tab, closes it and finds the board’s name back. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Links on a profile: your GitHub, LinkedIn and more',
    brief:
      'A profile can now carry up to four links besides its website, as GitHub has social accounts, each shown by its site’s name (GitHub, LinkedIn, X) and its address.',
    summary:
      'A profile had room for one website, and the places people are actually found (their GitHub, their LinkedIn, a portfolio) had to go in the intro. Now Edit profile has four link boxes. Each is shown on the row under your name with its site’s name when it is a well-known one (GitHub, GitLab, LinkedIn, X, Dribbble, Behance, Medium, YouTube, Instagram, Mastodon, Bluesky) or Link otherwise, then its address without the https://, opening in a new tab. Each must be a web address, as the website must: anything else is refused, one typed without https:// gets it, empty boxes are left out and the same link is kept once. Like the rest of your profile, they are for this workspace and seen only by its members.',
    checked:
      'API tests: links saved as web addresses with their scheme, a blank and a repeat dropped, shown to the workspace; javascript: refused, a fifth link refused, none clearing them. Unit tests for how a link is shown (a known site by name, its address without scheme or trailing slash, any other site as Link). The keyboard journey adds a GitHub link and finds it on the profile. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Site',
    title: 'The stalled first visit in the smoke test, found',
    brief:
      'The smoke test’s occasional unhydrated first page came from the test browser updating its own certificate list mid-load; it no longer fetches updates while testing.',
    summary:
      'On 9 December a likely cause was given for the smoke test’s first page sometimes loading but never coming alive, with the next runs to say whether it was the whole answer. It was not: today it happened again, and this time Chrome named the reason. Every script failed with net::ERR_CERT_VERIFIER_CHANGED, which Chrome gives when its certificate checking is reset while requests are in flight. A browser started with a fresh profile fetches an update to its list of trusted certificate authorities soon after it starts, and applying it does exactly that. The test browser now starts without component updates or background fetches, so nothing changes under a page while it loads. Nothing about the site itself changed; the retry added on 9 December stays.',
    checked:
      'Read from the failing run’s record, which named the error for each failed script. The change is to the test browser’s flags alone; the smoke tests and journeys in CI.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'A profile’s year says the run going now',
    brief:
      'Beside the total and the longest run, a profile’s year now says how many days in a row someone has been at it up to now (5 days running now), the way a streak does.',
    summary:
      'The line over a profile’s year gave the year’s total and the longest run of days with something done, both of them about the past. Now it also says the run going now: days in a row up to today, counted from yesterday while today is still empty, so the run is not broken just because the day has not started. It shows once a run is longer than a day, and goes once a whole day passes with nothing.',
    checked:
      'Unit tests for the run going now (back from yesterday while today is empty, today adding to it, a missed day ending it, nothing at all). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Pick a day on a profile’s year to see what was done',
    brief:
      'Clicking or tapping a day on someone’s year of activity, or pressing Enter on it, now lists what they did that day underneath, not only how much.',
    summary:
      'A profile’s year said how many things someone did on a day, and the list under it showed only their latest thirty, so a busy Tuesday in March could not be looked into. Now click or tap a day (or step to it with the arrow keys and press Enter), or press Show them beside its count: what they did that day opens under the year, newest first, in the same lines as their recent activity, with a Close to put it away. It is on your own calendar, as the year is, and holds only what your role may read there, the same rule as the rest of the profile; a day with nothing you can see says so.',
    checked:
      'API tests: the day picked on the viewer’s calendar (Tokyo) lists the issue made then and another day lists nothing; a day that is not a day and a zone that is not a zone refused, a stranger shown nothing. The keyboard journey clicks today on a profile’s year and finds that day’s activity listed. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'A day of someone’s activity',
      where: 'A profile, under The last year',
      layers: [
        'Screen: a day clicked, tapped or Entered on the year, or Show them, opens that day’s activity under it',
        'API: profiles.activityOn, one day on the viewer’s calendar, only the kinds the viewer’s role may read',
      ],
    },
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Mention someone by what they do',
    brief:
      'Typing @ to mention someone now shows what each person does beside their name, and finds people by it too, so @design offers the design lead even if you have forgotten their name.',
    summary:
      'Suggestions for an @mention, in chat, on the feed and in comments, matched only names and usernames and showed nothing else, so two people with similar names were hard to tell apart and someone whose name escaped you could not be found. Now each suggestion shows, on the right, what that person does here, from their profile, and the word after @ matches it as well: @design offers the design lead, @backend the backend people. Anyone whose name or username fits still comes first, and what goes into the message is still their @username.',
    checked:
      'Unit tests for the matches (by what they do as well as by name, those whose name fits first). The existing mention tests pass unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Point at a name to see who it is',
    brief:
      'Pointing at someone’s name in chat, on a comment, on a feed post or its replies, in a Space or under a story now says what they do here and their bio, as well as their local time, so you know who you are talking to without opening their profile.',
    summary:
      'A name in chat, on an issue’s comments, on a feed post or under one, on a Space’s threads and replies, or under a story showed, when pointed at, only the writer’s local time, and only if they shared their time zone. Now it says, a line each, their name and what they do here (Rohit · Founder), the line they wrote about themselves, and their local time, each only when there is one. Someone whose profile says nothing and who shares no time zone shows no tooltip at all, rather than one that repeats their name. A long bio is cut to fit. It all comes from their profile in this workspace, so it is the same members-only detail the People page shows.',
    checked:
      'Unit tests for the words (what they do, bio and local time a line each; only what there is; nothing when it would only repeat the name; a long bio cut). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'An empty profile offers to say who you are',
    brief:
      'While your own profile has no bio and no intro, it now offers Add an intro, which opens the editor at the new fields; nobody else sees the offer, and it goes once either is written.',
    summary:
      'The new bio, work, school and intro fields were easy to miss behind Edit profile. Now, on your own profile, while it says nothing about you, a quiet card under your name says Tell your team who you are, with Add an intro to open the editor there. Only you see it, never a teammate looking at your profile, and it goes as soon as you have written a bio or an intro.',
    checked:
      'Unit tests for when the card shows (no bio and no intro, blank ones counting as none) and when it goes. The keyboard journey opens an empty profile of its own, finds Add an intro, presses it and finds the editor open at the bio. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'The People page says what each person does',
    brief:
      'Each name on the People page now has a quiet line under it with what that person does here and their bio, from their profile, so the list reads as a team rather than a column of usernames.',
    summary:
      'The People page listed names, usernames and roles, and to learn who did what you opened each profile in turn. Now, under each name, one line says what they do here and the line they wrote about themselves (Founder · Building Robis…), cut to fit with the whole bio a point away. Someone who has filled in neither looks as before. Both come from their profile in this workspace, so they show only to its members, as on the profile itself.',
    checked:
      'An API test: the members list carries each member’s title and bio, and nothing for someone who set neither. Seen on the People page in a browser. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Say who you are: a bio, where you work and study, and an intro like a README',
    brief:
      'A profile can now carry a line about you, where you work, your school, where you are based, a website, and a longer intro read as a GitHub README is, with headings, lists and links.',
    summary:
      'A profile said your name, your title and what you were on, and little else, so a new teammate could not tell who you were. Now Edit profile has more, each part optional: a bio, a line under your name; where you work; your school or college; where you are based; a website; and an intro, as long as a README, shown in its own card under your name. The intro is plain text read the way a README is: lines starting with # are headings, lines starting with - are a list, a blank line starts a new paragraph, and web addresses are links. Nothing else in it is read as markup, so nothing written there can run as code. A website must be a web address (http or https): anything else is refused, and one typed without https:// gets it. Like your title, each part is for this workspace alone and seen only by its members; the workspace’s data export, which an admin downloads, leaves them out.',
    checked:
      'API tests: each part saved, trimmed and shown to the rest of the workspace, a line break in a one-line part made a space, the intro’s own line breaks kept, a part cleared alone; javascript:, data:, ftp:, a host with no dot and a name and password in the address refused as a website, one without https:// given it; each part’s length enforced; a port not taken for a scheme. A security review (no way in for markup or scripts, no field set that is not yours to set, members only), whose small findings were fixed. Unit tests for reading the intro (headings, lists, paragraphs, a hash that is not a heading, a blank line ending a list, angle brackets left as words). The keyboard journey fills in a profile and finds its bio, work and intro shown, the intro’s heading and list as such. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'More about you on your profile',
      where: 'Your profile in a workspace, then Edit profile',
      layers: [
        'Screen: a bio under your name, a row of where you work, study and are and your website, and an Intro card read as a README',
        'API: profiles.update takes bio, company, school, location, website (http or https only) and intro, each optional and per workspace',
        'Database: six optional columns on the workspace membership (migration 0139)',
      ],
    },
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'The year on a profile fits, and answers when pointed at',
    brief:
      'A profile’s year of activity now shrinks to fit its space instead of running off the edge, says what was done on any day you point at, tap or reach with the arrow keys, and shows what its shades mean; the picture sits in front of the cover again.',
    summary:
      'On a narrower window, the grid of a profile’s last year ran past the edge of the page, cut off, and only a hover tooltip said what each square was. Now the grid fits whatever width it has, its squares growing or shrinking, so the whole year is always there. Point at a day, tap it on a phone, or tab to the grid and step through it with the arrow keys (Home for the first day, End for today): the day is outlined and a line below says what was done (3 things on Mon 1 Dec). A key beside it shows what the shades mean, from less to more. And the profile picture is drawn in front of the cover again: a drawn cover’s slight transparency had painted it over the top of the picture.',
    checked:
      'Unit tests for stepping through the year by keyboard (a week left and right, a day up and down, never off the grid or onto a day to come, Home and End). Seen in a browser at a narrow width: the grid inside its section, the day’s line, the key, and the picture in front of the cover; the keyboard journey checks the grid fits and the picture is on top. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'A way back to the latest message, counting what came in',
    brief:
      'Reading up through a chat room, a button now offers the way back to the newest message and counts what has come in meanwhile (2 new messages), as in Slack.',
    summary:
      'Scrolled up into a room’s history, nothing said that the conversation had moved on below, and getting back meant a long scroll. Now, once you are well up, a small button floats over the bottom of the room: Back to the latest, or, when messages arrive while you read, how many (1 new message, 3 new messages). Pressing it brings you to the newest, smoothly unless you have asked your system for less motion, and from there the room follows the conversation again. Scrolling back down yourself puts it away. Nothing pulls you down while you read: the count is all that changes.',
    checked:
      'Unit tests for the button’s state (offered once well up, counting arrivals; nothing counted at the end; gone, with its count, on scrolling back or pressing it; a scroll that changes nothing redraws nothing). The chat journey reads up to an old message, finds 1 new message offered when one arrives, presses it and lands at the newest. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Every tab says what it is',
    brief:
      'A browser tab on Robis now names its page (an issue’s key and title, a board, a document, a search, the feed or the calendar) rather than only Robis, so tabs and history tell pages apart.',
    summary:
      'With a few issues open in tabs, every one of them said Robis, and so did every line of the browser’s history. Now a tab names its page first and Robis after: an issue by its key and title (REL-4 Fix the login · Robis), a board by its name, a document by its title, the calendar, the feed, Spaces, People, Insights, Meetings, Releases, Activity, Automations, Agents, Security and your list of workspaces by their heading, search by what was searched for (Search: invoice), a person by their name, a space by its name and a thread by its title. A long name is cut with an ellipsis, since a tab has room for little, and while a page is still loading the tab keeps the title it had. The count of unread notifications still sits in front when there is one.',
    checked:
      'Unit tests for the title (the page first then Robis, blank parts left out, line breaks flattened, a long name cut). The keyboard journey opens an issue and finds its tab titled with its key and title, then Robis. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: '/ goes to search',
    brief:
      'On any workspace page, / now puts the caret in the search box with what was there selected, as on GitHub, Linear and Slack; the ? list says so.',
    summary:
      'Searching meant reaching for the mouse to click the box at the top. Now / does it from any workspace page: the caret goes into the search box, anything already in it selected so you can type straight over it. On the search page it is that page’s own box. Where no box is drawn, / opens the search page with the caret in its box. On a board, / still opens the command palette, as it always has there. Like the other single keys it keeps out of the way while you type, when a dialog is open, and with Command, Ctrl or Alt held. It is in the ? list with the keys that work everywhere.',
    checked:
      'Unit tests for the key (/ alone; not with Command, Ctrl or Alt, held down, or ?) and for the ? list naming it. The keyboard journey presses / on the Feed and finds the caret in the search box. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'H snoozes an inbox entry from the keyboard',
    brief:
      'Moving through the inbox by keyboard, H now opens the snooze choices for the entry in hand, focus on the first, as in Linear; on one already snoozed it brings it back.',
    summary:
      'The inbox could be read by keyboard (up and down, Enter to open, Delete to dismiss), but putting an entry off till later still took the mouse. Now H on the entry in hand opens its snooze choices with focus on the first, so Enter on Later today, Tomorrow or Next week, or a time typed in plain words, puts it off without leaving the keys. On an entry already waiting under Later, H brings it back. The hint under the list and its name for a screen reader say so.',
    checked:
      'A unit test for the key (H in either case, and not another). The chat journey moves down to an inbox entry, presses H and finds focus in its snooze choices, then dismisses it with Delete as before. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Move through the calendar by keyboard',
    brief:
      'On the calendar, J or N goes to the next week, K or P to the one before and T back to this week, as in Google Calendar; the buttons and the ? list name their keys.',
    summary:
      'Looking a few weeks ahead meant clicking the arrow each time. Now the week answers to the keys people already know from Google Calendar: J or N for the next week, K or P for the one before, and T for this week again. Pointing at the arrows and This week shows each one’s key, and ? on the calendar lists them first. The keys keep out of the way while you type, when a dialog is open, and with Command, Ctrl or Alt held, and a held key does not race through the year.',
    checked:
      'Unit tests for the keys (each in either case; nothing with Command, Ctrl or Alt, held down, or another key). The keyboard journey opens the calendar, presses J and finds the next week, then T and finds this week again, and ? lists the calendar’s keys. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Copy the cards you picked as a list',
    brief:
      'With cards picked on a board, Copy in the bar now gives them as lines, each key and title, ready for a stand-up note or a chat message, where every key opens its issue again.',
    summary:
      'Listing a handful of issues for a stand-up or a message meant copying each by hand. Now, with cards picked on a board (Select, or X on a card), the bar beside the bulk changes has Copy: each picked card becomes a line with its key and its title, in the order the board shows them, and the button says Copied. Pasted into chat, each key is a link to its issue. It needs no connection, unlike the changes, and a card made offline, which has no key yet, is its title alone.',
    checked:
      'Unit tests for the lines (key then title in the board’s order, a card with no key yet, a title’s line breaks flattened, nothing picked). The keyboard journey picks a card with X, presses Copy and finds exactly its key and title copied. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'The last words typed survive a reload',
    brief:
      'A half-written message or comment is now written down as the page is left, so words typed just before a reload are not lost, and a box you emptied does not come back with its old words.',
    summary:
      'Unsent words in chat, comments and the other boxes are kept on the device once typing pauses for a moment. Leave the page inside that moment, by reloading, closing the tab or a phone putting the browser away, and the last words were never written down: they were lost, and a box just emptied came back after a reload holding what it said before. Found while writing a browser test that did exactly that. Now what is in the box is written down as the page is left too, and as a phone hides the browser, which may be the last chance before it is closed. As before, drafts stay on this device only and go when you sign out.',
    checked:
      'Unit tests for leaving (a reload or closed tab writes the draft, a phone hiding the browser writes it but coming back does not, and nothing is written once the box is gone). The existing draft tests and the journeys that keep and restore drafts pass. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Up edits your last comment, as in chat',
    brief:
      'Pressing Up in an issue’s empty comment box now opens the last comment you wrote there to edit, the way it already opens your last chat message.',
    summary:
      'Fixing a typo in the comment you just posted meant finding it and pressing its Edit. Now, with the comment box empty, Up opens your newest comment on that issue with its words ready to change; Enter keeps the change and Escape leaves it as it was. A comment that is only a picture is passed over, someone else’s is never offered, and with words in the box Up moves the caret as ever. The same check now serves chat and comments, so the two always agree.',
    checked:
      'Unit tests for the key (Up alone in an empty box; not with words in it, another key, or Shift, Command, Ctrl or Alt held). The keyboard journey posts a comment, presses Up in the empty box and finds that comment open to edit with its words. The chat tests pass unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Press an issue’s key to copy it',
    brief:
      'The key at the top of an issue (REL-4), on its page and in the peek, now copies itself when pressed, the shortest way to name it in chat, a commit or a call.',
    summary:
      'Naming an issue elsewhere meant selecting its key by hand, or copying its whole link. Now the key at the top of an issue is a button: on its page, in the trail above the title, and in the peek over a board. Press it and it is copied, says Copied for a moment (or that it could not), and a screen reader hears the same. Written in chat, a key opens the issue again, so the key is often all anyone needs.',
    checked:
      'The keyboard journey presses an issue’s key on its page and finds exactly that key copied. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'J and K go through issues in the peek',
    brief:
      'With an issue open in the peek over a board, J and K show the next or previous issue in its column there, and H and L the one beside it, so a column can be read through without closing the peek.',
    summary:
      'Reading down a column meant opening a card, closing it, and opening the next. Worse, J pressed in the peek went off to the first card on the board behind. Now, with focus in the peek, J shows the issue below in the same column and K the one above, H and L the one at the same height in the column beside, the way Linear steps through issues. The peek stays open with focus in it, its card comes into view on the board behind, and the address follows, so Back walks you back through them. At the end of a column it stays where it is, as it does for an issue the board’s filter is hiding. Half a comment still asks before it is left behind. The ? list says so.',
    checked:
      'Unit tests for the step from the peek (down, up and across a column, nothing at either end, nothing for an issue not on the board as shown). The keyboard journey opens an issue in the peek, adds a second to its column, presses J (or K) and finds the other issue in the peek with focus still in it. The existing board-key tests pass unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Set a due day in one tap',
    brief:
      'Under an issue’s due day are Today, Tomorrow, Friday and Monday, so the days people pick most no longer mean opening a calendar; the one set now is marked.',
    summary:
      'Giving an issue a due day meant opening the date picker and finding the day, on a phone a fiddly wheel. Now four buttons sit under the field: Today, Tomorrow, Friday for the end of this week, and Monday for the start of the next. Each sets the day at once, on your own calendar, and shows its date when you point at it; the one the issue is due on now is marked. A day is never offered twice, so on a Thursday Friday is simply Tomorrow, and on a Friday it is Today. The date field is still there for any other day, and anyone who cannot edit the issue sees only the day.',
    checked:
      'Unit tests for the days offered (a Wednesday, a Thursday and a Friday folding a day already named, a Sunday, a Monday meaning next week, across a month and a year). The keyboard journey taps Tomorrow on an issue and finds the issue due the next day on the browser’s calendar. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'The command palette forgives a typo',
    brief:
      'Ctrl K or Cmd K now finds what you meant through one slip of the finger, so "calender" still goes to the calendar, while anything spelt right always comes first.',
    summary:
      'One wrong letter in the command palette used to leave it empty. Now a word of five letters or more that is one slip from a word in a command (a letter wrong, missing, extra, or two swapped) still finds it, and so does a word that is one slip from the start of one while you are still typing. A true match always ranks above a forgiven one, and a match found only in a command’s other names ranks lowest, so spelling a word right never shows you a guess first. Shorter words must be typed right, since four letters are too few to guess at: "fees" never finds the Feed.',
    checked:
      'Unit tests for the slips (a letter swapped, missing, extra and wrong; two slips and other words refused; the start of a word while typing; words of four letters or fewer left alone) and for the palette (a misspelt word finding its command, two slips finding nothing, an exact match ranked above a forgiven one). The existing palette tests pass unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Filter a board to the cards with no labels',
    brief:
      'The board’s Label filter now has No labels, for finding the work nobody has sorted yet; like any filter it lives in the link and a saved view can keep it.',
    summary:
      'Sorting a board meant scanning every card for the ones nobody had labelled. Now the Label filter starts with No labels, the way Assignee starts with No one: the board narrows to cards carrying no label at all, and widens again with Any label. It is kept in the address (label=none), so a link to it opens the same board, and a saved view keeps it by name. On the device it works offline like the other filters, and a card made offline, with no labels yet, is one of them. The server reads it as issues with no label rather than as a label called none, and any other word that is not a label is still refused.',
    checked:
      'An API test: the list narrowed to the issue with no label and not the labelled one, combined with another filter, kept by a saved view, and a word that is not a label refused. Unit tests for the filter on the device (no labels, an offline card, a labelled card left out, the address both ways). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'R answers in a comment, quoting what you selected; E edits the description',
    brief:
      'On an issue, or in its peek over the board, R takes you to a new comment with any words you selected quoted at its top, as on GitHub, and E opens the description to edit.',
    summary:
      'Answering one line of a long description or comment meant scrolling down to the box and copying the line over by hand. Now select the words and press R: the comment box opens at the bottom of the issue with them quoted, each line after "> ", and the caret on a fresh line below for your answer. Anything you had already started writing stays above the quote. Only words selected on the issue itself count, so a line left selected in the chat is not quoted by mistake; with nothing selected there, R simply takes you to the box. E opens the description, ready to change, as clicking it does. Both are in the ? list with the issue’s other keys, and neither fires while you are typing or a dialog is open. A selection over a thousand characters is cut and ends in an ellipsis, since a quote points at words rather than repeating a page.',
    checked:
      'Unit tests for the quote (one line, several lines with gaps folded, words already written kept above, nothing selected leaving the box alone, a long selection cut) and for the keys (R and E in either case, nothing with Command, and the ? list naming each). The keyboard journey selects words in a description, presses R and finds them quoted in a focused comment box, then presses E and finds the description open. A code review, whose finding (a selection elsewhere on the page being quoted) was fixed. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-11',
    area: 'Product',
    title: 'Web addresses you write are links',
    brief:
      'A web address in a chat message, a post, a comment, a space thread, a project update or an issue description now opens in a new tab when you click it, instead of sitting there as text to copy.',
    summary:
      'Sharing a link meant the other person copying it into the address bar. Now an address beginning http://, https:// or www. is a link wherever people write: chat, the feed and its comments, issue comments, issue descriptions (checklists too), space threads and their replies, and project updates. A full stop, comma or closing bracket after it stays with the sentence, while a bracket the address opened itself, as on Wikipedia, stays in it. Only web addresses ever become links, so no other kind of address can be slipped in, and an address with a name and an @ before its host (one that reads as one place and opens another) stays text. The text is split, never read as markup, and links open in a new tab that cannot reach back into Robis. Found first, so a @name or an issue key inside an address stays part of it. A description with words in it now has Edit by its heading, as a checklist does, since a link cannot sit inside the button the words used to be; clicking the words still edits them, unless you were selecting some to copy.',
    checked:
      'Unit tests for finding addresses: the link and the words around it, www. read as https, the sentence’s full stop, comma and brackets left out but an address’s own bracket kept, queries and fragments whole, several on separate lines, no other scheme (javascript:, data:, ftp:, mailto:, file:) ever a link, a scheme alone or a host with no dot left as text, nothing taken from inside a word or an email address, no link for an address with a name before an @ (it opens somewhere other than it reads), and an address ending in fifty thousand brackets trimmed at once. A security review and a code review, whose findings were fixed. The chat journey sends an address and finds it a link opening in a new tab, with its full stop left out. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Links in what you write',
      where: 'Chat, the feed, issue comments and descriptions, spaces and project updates',
      layers: [
        'Screen: each web address underlined in the accent colour, opening in a new tab; Edit by a written description’s heading',
        'Text: split into words and addresses, never parsed as markup; only http and https become links, opened with noopener, noreferrer, nofollow and ugc',
      ],
    },
  },
  {
    date: '2026-12-10',
    area: 'Product',
    title: 'A board loads in one trip to the database',
    brief:
      'A board’s cards, with their labels, time logged and comment counts, are now read in one query rather than four in turn: fewer trips to the database for every board, each time it refreshes.',
    summary:
      'Cards had gained their time logged against estimates and how much each is talked about, and each of those was a query of its own after the cards were read: four trips to the database, one after another, for every board, every time it refreshed after a change. Now the labels, the time and the comment count come with the cards in one query, each an index lookup by issue. The weekly load test had caught realtime delivery slowing, on one week’s code but not on today’s; with this change, CI’s load test measured board reads, writes and delivery within their usual range (read p99 123 ms against a baseline of 84 to 137), so the gain is in the database work saved rather than a time a person would notice.',
    checked:
      'The tests that read cards’ labels, time logged and comment counts (board filters, estimates, comment edits, the week view, templates, issues and labels) pass unchanged; the full suite, lint, typecheck and knip; CI’s load test after pushing: read p99 123.2 ms, write 308.8 ms, delivery 177.6 ms, each within its ceiling and its usual spread.',
  },
  {
    date: '2026-12-10',
    area: 'Product',
    title: 'Print a page, or save it as a PDF',
    brief:
      'Printing a page of Robis (or saving it as a PDF) now gives the page alone, without the top bar, the side rail or the chat, and a document prints its whole text rather than what fits in its box.',
    summary:
      'Printing a document gave the app around it, held to one screen, and only as much of the document as its box showed. Now, on paper or in a saved PDF, the top bar, the side rail, the chat and a document’s tools are left off, the page runs onto as many sheets as it needs, and a document prints all of its words, its # headings and line breaks as written. Nothing changes on screen.',
    checked:
      'The keyboard journey switches the browser to print and finds a document’s box and the app around it gone and its whole text shown, its headings included; on screen they are as before. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-10',
    area: 'Site',
    title: 'A sitemap for search engines',
    brief:
      'robis.me now has a sitemap of its public pages, What’s new dated by its newest entry, and robots.txt points to it on whichever address serves the site.',
    summary:
      'Search engines found the public pages only by following links; /sitemap.xml was a 404. Now it lists the public pages (the landing page, How it works, What’s new, Try, Get started, sign-up and sign-in, Status, Privacy and Terms) as whole addresses, with What’s new dated by its newest entry so a crawler knows when it changed. It never lists a workspace, the API, an account page, or a page whose address is a secret someone shared. robots.txt keeps the same rules and now names the sitemap, made on whichever address serves the site rather than one written into a file.',
    checked:
      'Unit tests: the public pages as whole addresses on the site’s own origin, What’s new dated by its newest entry, no private or secret page listed; robots.txt with the same rules and the sitemap on the site’s address. Fetched both from robis.me after deploying. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'How it works and Status, read right by a screen reader',
    brief:
      'An accessibility audit of the public pages found How it works’ steps not read as a list and the Status page skipping a heading level; both are fixed.',
    summary:
      'Lighthouse on the public pages gave How it works 92 and Status 98 for accessibility. On How it works, the four steps of a write were list items wrapped in the fade-in’s own boxes, so a screen reader did not hear them as a numbered list; the fade-in can now be the list item itself. On Status, each service’s name was a third-level heading straight under the page’s first, skipping a level; it is a second-level heading now, looking just as it did. The other public pages (the landing page, sign-in, Get started, What’s new, Privacy) were already at 100.',
    checked:
      'Lighthouse accessibility audits of the live pages before (How it works 92: list structure; Status 98: heading order) and after deploying. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'A first visit that does not stall',
    brief:
      'The offline helper now asks once more for a script that fails to arrive, where a dropped connection on a first visit could leave the page loaded but dead.',
    summary:
      'About one CI run in five, the landing page loaded in the smoke test but never came alive, and the check’s own record showed why: a dozen of its scripts failed at once (net::ERR_FAILED). On a first visit the offline helper takes the page over as it loads, so scripts already on their way pass through it, and when one connection dropped, every one of them failed with no second try. Now a script that fails outright is asked for once more before giving up; a script never changes, so asking again is always safe. This is a likely cause found from the evidence, not one reproduced, so the smoke test will say over the next runs whether it is the whole answer.',
    checked:
      'Read from the failing runs’ records, which named the failed scripts. The change is to the offline helper alone; the full suite, lint, the journeys (offline ones included) and the smoke tests in CI. Whether the one-in-five stall is gone shows over the next runs.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'Follow what’s new in a feed reader',
    brief:
      'What’s new now has an Atom feed at /whats-new/feed.xml with the newest fifty entries, each linked to its own place on the page; the page says so, and feed readers find it on their own.',
    summary:
      'Keeping up with Robis meant coming back to the page. Now /whats-new/feed.xml is an Atom feed of the newest fifty entries, newest first, each with its title, its day, its short summary and a link to its own place on the page. Every word is escaped, so an entry’s quotes or ampersands cannot break it. The What’s new page links to it, and names it in its head, so a feed reader given the page finds the feed by itself.',
    checked:
      'Unit tests for the feed (an Atom feed of the newest entries, each linked to its anchor, the day as its time; quotes, ampersands and angle brackets escaped; the real changelog gives at most fifty entries, every id unique); fetched from robis.me after deploying and parsed as XML. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'Link to one entry of what’s new',
    brief:
      'Each entry on the What’s new page has an anchor of its own, and the page keeps its search, its area and the open entry in the address, so a link opens just as it was shared.',
    summary:
      'Sharing one thing from What’s new meant sending the whole page and saying where to look. Now each entry has an anchor made from its title (robis.me/whats-new#mute-a-chat-room), and a link to it opens that entry and brings it into view. The search and the area chosen are kept in the address too (?q=mute&area=Product), so a search can be shared as it stands. The address changes in place, never filling the back button. Each entry, opened, has Copy link, which puts that link on the clipboard from the landing page or its own.',
    checked:
      'Unit tests that a title makes a short, readable anchor, and that every one of the entries has an anchor of its own; checked on robis.me after deploying, opening a link to one entry and a link with a search. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'Search what’s new',
    brief:
      'The What’s new page has a search: every word typed is looked for in each entry’s title and summary, and the area counts follow it.',
    summary:
      'What’s new had grown past three hundred and seventy entries, filtered only by area. Now a search box under the areas narrows the list as you type: an entry stays when every word is in its title or its short summary, in any case, with curly and straight apostrophes the same. The counts on the areas follow the search, a screen reader is told how many were found, and when nothing matches the page says so and suggests fewer words. On the landing page, where the list is a preview, the search looks at titles only, so the first page every visitor loads stays as light as it was.',
    checked:
      'Unit tests for the matching (every word, title or summary, any case, nothing typed matches all, apostrophes alike); checked on robis.me after deploying, typing into the search and seeing the list narrow. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'P sets a card’s priority',
    brief:
      'On the board, P then a number sets the focused card’s priority, as Linear has it: 1 urgent, 2 high, 3 medium, 4 low, 0 none.',
    summary:
      'A card’s status had its keys (1 to 4) but its priority meant opening the issue. Now P on the focused card, then a number within a moment, sets it: 1 urgent, 2 high, 3 medium, 4 low, 0 none. A number without P before it is still a column, and another key after P is itself. It works offline like the status keys, kept on the device and sent when back, and is listed in the ? shortcuts for those who may change issues. The same P and number work on an issue’s own page and in its peek over the board, and on a phone a held card’s menu has a row for its priority, one tap each.',
    checked:
      'Unit tests for the keys (P alone, each number after it, a number without P still a column, another key after P itself) and that guests are not offered it; the keyboard journey presses P then 1 on a card and finds the issue urgent through the API. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'A pull request only related to an issue leaves it open',
    brief:
      'An issue a pull request’s title names as only related (“part of WEB-12”, “related to WEB-12”, “refs WEB-12”, “see WEB-12”) is linked, but merging no longer moves it to done.',
    summary:
      'With merges set to move issues to done, every issue a pull request named was closed when it merged, even one it only touched in passing (“Fix WEB-11, related to WEB-12”). Now, as Linear has it, a key just after “related to”, “relates to”, “part of”, “refs” or “see” in the title is linked to the pull request and shows its state, but the merge leaves that issue as it is. A bare key, or one after “fixes”, still closes as before, and so does a key in the branch name. The GitHub panel says so.',
    checked:
      'Unit tests for which keys a title names as only related; an API test delivers a merged pull request that fixes one issue and is related to another, and finds the first done, the second still to do and linked. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'A board’s cycles never overlap',
    brief:
      'Planning or moving a cycle onto days another cycle on the same board already has is now refused, naming the one in the way, so the current cycle is always one.',
    summary:
      'Two cycles on one board could cover the same days, and then “the current cycle”, its burn-up and the issues planned for now were a guess between them. Now a cycle planned or moved onto another’s days is refused with a message naming that cycle and its dates, as Linear does. Cycles back to back are fine, as are cycles on different boards on the same days. The check is made under a lock for the board, so two people planning at once cannot both slip past it. On the board, the form says so as soon as the days chosen share some with a cycle, and Plan it waits for other days.',
    checked:
      'API tests: a cycle on another’s days is refused naming it; right after it is fine; moving a cycle onto another’s days is refused, within its own fine. Tests that planned overlapping cycles to check celebrations and cycle-ending notices now put those cycles on boards of their own. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Comments on one issue are one inbox entry',
    brief:
      'Several new comments on one issue now show in the inbox as one entry, the newest, with how many more there are; opening it reads them all, dismissing it clears them all.',
    summary:
      'A busy issue could fill the inbox with an entry per comment. Now comments on one issue fold under the newest, as Linear has it, which says “and 3 more comments on it”. Opening the entry marks every comment in it read, and dismissing it (or Delete on it) clears them all. Anything else stays an entry of its own, a mention or an assignment on the same issue included, so nothing that asks something of you is hidden in a fold. Each tab’s count counts entries as they show, a fold once.',
    checked:
      'Unit tests for the folding (comments on one issue under the newest, in the list’s order; mentions and assignments never folded; a comment that names no issue never folded). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Search results by keyboard',
    brief:
      'On the search page, Down from the field goes into the results, the arrow keys (or J and K) move through them, Enter opens one, and Up from the first goes back to the field.',
    summary:
      'Search could be typed into but its results only reached by Tab, one at a time. Now Down from the search field goes to the first result; up and down, or J and K, move through them, Home and End to the ends; Enter opens the one in hand; and Up from the first goes back to the field to change the words. Each result shows a ring when it has focus. The moves are the inbox’s own, from one shared, tested list of keys.',
    checked:
      'Unit tests for the moves (shared with the inbox); the keyboard journey searches for its issue, goes down from the field to the result and back up to the field. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'The inbox hears at once',
    brief:
      'A new notification now shows in your inbox the moment it is made, not at the inbox’s next look up to twenty seconds later; only you are told.',
    summary:
      'The inbox looked for news every twenty seconds, so a mention could sit unseen for a while after it was made. Now, as a notification is made, the live connection tells its recipient alone, and their inbox and its count read themselves again at once, whatever page they are on. The message carries ids only, and the gateway sends it to that person’s own connections and nobody else’s; the twenty-second look stays as a fallback for a dropped connection.',
    checked:
      'A realtime test: a mention’s recipient, on a board page that hears only its project, is told at once with the workspace and their own id; the writer, hearing the whole workspace, is never told. Unit tests that a notification is for its one recipient and makes the inbox read itself again. A security review of the delivery. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'The inbox by keyboard',
    brief:
      'In the inbox, the arrow keys (or J and K) move between notifications, Enter opens one, and Delete dismisses it, as Linear has it.',
    summary:
      'The inbox could be read with the keyboard only by tabbing through each notification’s link, Snooze and Dismiss in turn. Now Down from the Priority and Other tabs goes into the list; up and down, or J and K, move from one notification to the next, Home and End to the ends; Enter opens the one in hand; and Delete (or Backspace) dismisses it, focus going on to the next. A line at the foot of the inbox says so, and each notification shows a ring when it has focus. Opening the inbox now also reads it afresh, where before it could be up to twenty seconds behind.',
    checked:
      'Unit tests for each move (down and up, J and K, stopping at the ends, Home and End, in from the tabs, nothing on another key or an empty list) and the dismiss key; the chat journey opens the inbox, goes down from the tabs to the mention, and dismisses it with Delete. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Shift-Escape marks every room read',
    brief:
      'With the chat open, Shift-Escape marks every other room with messages waiting as read, as Slack has it; Escape alone still closes things.',
    summary:
      'Catching up after a day away meant opening the room list and pressing Mark all read. Now Shift-Escape does it from anywhere while the chat is open, even from the message box: every other room with messages waiting is marked read (the open one reads itself as ever). It is heard before Escape’s own uses, so it never closes the chat over the page or leaves a reply being written, and it is listed in the ? shortcuts.',
    checked:
      'Unit tests for the key (Shift and Escape together; not Escape alone, another modifier, or held down) and its place in the ? list; which rooms it marks is the same tested list Mark all read uses. No journey: another room’s count reaches an open tab every thirty seconds, too slow to wait for in one. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Mute a chat room',
    brief:
      'Mute, in a chat room’s header, quiets a busy room for you alone: its messages stop counting as waiting, and a mention there still tells you.',
    summary:
      'A busy room you only dip into kept its count in the list and drew Alt-Shift-Down to it. Now Mute, in the room’s header, quiets it for you alone, as Slack has it: the room is marked Muted in the list, its messages no longer count as waiting there or for the next unread room, and Mark all read passes it by. An @mention of you in it still tells you, in the inbox and by mail as you have chosen. Pressed again, the room is heard as before.',
    checked:
      'API tests: a muted room says so and keeps its count, muting twice is once, unmuting puts it back; yours alone; a guest may mute; another workspace’s room is not found; a mention in a muted room still tells you. The chat journey mutes a room from its header and unmutes it. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Mute a room',
      where: 'Chat, in the room’s header: Mute',
      layers: [
        'Screen: Mute and Muted in the header; Muted in the room list, with no count',
        'API: PUT and DELETE /channels/:channelId/mute; the room list says which are muted',
        'Database: channel_mutes, one row per person and room (migration 0138)',
      ],
    },
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'An issue’s keys work in its peek',
    brief:
      'S, W, I, Y and Shift-Y now work in the issue peek over the board, as on the issue’s own page: star it, watch it, take it, copy its link or its branch name.',
    summary:
      'The single keys on an issue’s page (S to star, W to watch, I to take it, Y to copy its link, Shift-Y its branch name) did nothing in the peek that opens over the board, where most issues are read. Now they work there too, while focus is in the peek; a key pressed on the board behind it is still the board’s, so the two never act on one press.',
    checked:
      'The keyboard journey opens an issue’s peek, presses W and I in it, and finds the issue watched and assigned to its owner through the API. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Chat’s new parts, for keyboards and screen readers',
    brief:
      'A message’s Reply, Unread, Edit and Delete show where the keyboard is; Replying to is read out as it appears; and a message that names you says so, not only by its colour.',
    summary:
      'An interface audit of the week’s chat changes (replies, mark unread, mentions) against the web interface guidelines found four gaps, now closed. The small actions on a message showed no ring when reached by Tab; they do now. Replying to appears over the message box while focus is already in the box, so it was not said; it is now announced as it appears. A message that names you was marked by colour alone; it now also says “Mentions you” to a screen reader. And the message box has a name, no autofill, and a placeholder that ends with an ellipsis, as the other boxes do.',
    checked:
      'The audit itself, line by line against the guidelines; the chat journeys, which find Replying to and the mark on a message naming you as before. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Site',
    title: 'A cleaner first visit',
    brief:
      'The landing page no longer leaves an error in a visitor’s console, and its description is in the page’s head, where link previews and audits look for it.',
    summary:
      'A Lighthouse audit of robis.me found two things. The landing page asked “who am I?” of every visitor and was answered with a 401, which the browser logs as an error; it now asks a new question that is always answered plainly, signed in or not, and says nothing more about an account. And the page’s description was streamed into the body after the page, so readers that look only at the head, as some link previews and the audit do, missed it; it is now in the head for everyone, which costs nothing, as it is worked out at once.',
    checked:
      'API tests: a visitor is told no with a 200, someone signed in is told yes and nothing more, a cookie that is no session counts as a visitor. Lighthouse on the live landing page before the change: accessibility 100, best practices 96 (the console error), SEO 92 (the description). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'I takes an issue',
    brief:
      'Press I on a board card, or on an issue’s page, to give it to yourself; press it again to take yourself off, as Linear has it.',
    summary:
      'Taking an issue meant opening it and choosing yourself in Assignee. Now I on the focused board card gives it to you, and on a card that is already yours takes you off it; the same key works on an issue’s own page. It is listed in the ? shortcuts, only for those who may change issues, as the Assignee field is, and goes through the issue’s own update, so everyone’s board shows the change. On a phone, a held card’s menu has Take it, or Give back on a card that is yours.',
    checked:
      'Unit tests for the key (either case, never with Ctrl, Cmd or Alt), for who the card goes to (you, or nobody when it is yours), and that guests are not offered it; the keyboard journey presses I on a card and finds it yours, then I again and finds it unassigned. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Chat messages that name you stand out',
    brief:
      'In chat, each @name of a member is marked and links to their profile, and a message that names you is marked with an accent edge, as Slack has it, so it is not lost in a busy room.',
    summary:
      'Mentions in chat now tell people, but in the room an @name was plain text, and a message naming you looked like any other. Now each @name of a member is marked and links to their profile, your own a little stronger, and a whole message that names you carries a soft accent background and edge. A handle that is nobody here stays plain text, as on the feed, and your own messages are never marked as naming you.',
    checked:
      'Unit tests for when a message names the reader (any case, punctuation after it; not a longer name that starts the same, not an email address, not when nobody is signed in); the chat journey names Ben and finds the message marked in his open room with his name linked to his profile. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Mention someone in chat',
    brief:
      'An @name in a chat message now tells that person, in their inbox and by mail as they have chosen, opening at the message; the message box suggests people as you type @.',
    summary:
      'Writing “@ben can you look?” in a chat room used to tell Ben nothing unless he happened to read the room; mentions only worked in issue comments and on the feed. Now an @name in a chat message tells that member as any mention does, with their own settings for the inbox and mail, and the notification opens the room at the message. The message box suggests people as you type @ (arrows and Enter or Tab to choose). Never the writer, never someone outside the workspace, and once per message: editing it tells only whoever it newly names.',
    checked:
      'API tests: a mention tells the member with the room and message; not the writer, not an outsider; a guest can name and be named; an edit tells only the newly named, once; the inbox link and the mail link both open the message in its room. The chat journey types @ and part of a name, picks it with Tab, sends, and finds the mention in the other person’s inbox. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Chat mentions',
      where: 'Chat: type @ and a name',
      layers: [
        'Screen: the message box suggests people as you type @; the inbox entry opens the room at the message',
        'API: posting or editing a message tells each newly named member (POST /channels/:channelId/messages, PATCH /messages/:messageId)',
        'Database: a mention notification keyed on the message, so it is sent once; the mail links to the message',
      ],
    },
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'Swipe a chat message left to reply',
    brief:
      'On a phone, swiping a chat message to the left answers it, as Telegram has it: the message follows the finger, is marked once far enough, and Replying to opens over the box.',
    summary:
      'Replying on a phone meant finding the small Reply among a message’s actions. Now a message swiped left with a finger answers it: the row follows the finger, slows and is marked once it has gone far enough, and let go there, Replying to opens over the message box; short of it, the row springs back. Left, because right already swipes the chat away. Up and down stays a scroll, and a swipe starting in a text box is left alone.',
    checked:
      'Unit tests for how far counts and how the row follows (slowing past the point, never past its limit); the phone journey swipes a message left in the open chat with a real touch, sees Replying to, and the chat stays open. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Swipe to reply',
      where: 'Chat on a phone: swipe a message left',
      layers: [
        'Screen: the row follows the finger leftwards, marked past the reply point, and Replying to opens on letting go there',
        'API: the same reply as Reply, POST /channels/:channelId/messages with replyToId',
      ],
    },
  },
  {
    date: '2026-12-09',
    area: 'Product',
    title: 'A reply’s quote finds a message further back',
    brief:
      'Pressing the quote on a chat reply now finds the message it answers even when it is further back than what is loaded, and brings it into view.',
    summary:
      'A reply’s quote jumped to the message it answered only when that message was already on screen; one further back did nothing. Now the room loads earlier messages, a page at a time, until the original is there, then brings it into view with a brief mark. It looks back about a thousand messages; past that, or at the start of the room, it says the message is too far back to find.',
    checked:
      'Unit tests for each step of the search (show once loaded, load the next page, give up when a page fails, at the start or after twenty pages); each page is waited for and never asked twice, and the list stops keeping to its newest message while searching. The chat journey replies to a message more than a page back and sees the quote bring it on screen. A review of the first version found the jump could be snapped back to the end and a failed page left the search waiting; both are fixed. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-08',
    area: 'Product',
    title: 'Reply to a chat message',
    brief:
      'Reply on a chat message answers that one: Replying to sits over the box while you write, and the message sent carries a quote of the one it answers, which jumps back to it.',
    summary:
      'In a busy room an answer could land several messages after its question, and nobody could tell which question it answered. Now Reply, among a message’s actions, puts Replying to over the message box (Escape or × leaves it), and the message sent carries a small quote above its words: who said the original and its first line, or Picture. Pressing the quote brings the original into view with a brief mark. An edit to the original shows in the quote; a deleted original drops the quote and keeps the reply. A reply can only answer a message in the same room. A pinned or saved reply shows its quote on the room’s Pinned list and on Saved too.',
    checked:
      'API tests post a reply and find the quote on posting and on the list, see an edit to the original in the quote, delete the original and keep the reply, and refuse an answer to a message in another room or workspace; unit tests for the quote’s first line, including emoji. The chat journey replies to Ada’s message as Ben and finds the quote in Ada’s room. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Replies in chat',
      where: 'Chat, on a message: Reply',
      layers: [
        'Screen: Replying to over the box, and a quote above the reply that jumps to the original',
        'API: POST /channels/:channelId/messages takes replyToId (same room only); messages carry replyTo',
        'Database: messages.reply_to_id, cleared when the original is deleted (migration 0137)',
      ],
    },
  },
  {
    date: '2026-12-08',
    area: 'Product',
    title: 'Mark a chat room unread from a message',
    brief:
      'Unread on a chat message puts your place back to it: New moves there and the room counts as unread again, to come back to when there is time.',
    summary:
      'Reading a message you cannot deal with yet used to mean remembering it, because opening a room marks it read. Now Unread, among a message’s actions, puts your place just before it: the New line moves to that message, the room’s count comes back, and the room stays unread while it is open, until you go to another room. Your own messages never count as unread, so they do not offer it. Marking a room read also now uses the database’s clock, so a message posted in the same millisecond as the read is not left behind as unread.',
    checked:
      'API tests mark a room unread from a message (it and what follows count, the place the app works out matches the server’s, a message from another room or workspace is not found); a unit test for the place; the chat journey marks Ada’s message unread for Ben and sees New and the count. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Mark unread',
      where: 'Chat, on someone else’s message: Unread',
      layers: [
        'Screen: Unread among the message’s actions moves New to it and leaves the room unread while it stays open',
        'API: PUT /channels/:channelId/unread with the message, returning the place and the count',
        'Database: the reader’s place in channel_reads set a millisecond before the message',
      ],
    },
  },
  {
    date: '2026-12-08',
    area: 'Product',
    title: 'Undo send in chat',
    brief:
      'For a few seconds after a chat message goes, Sent · Undo takes it back from the room and puts its words back in the box, for the wrong room or the typo seen too late.',
    summary:
      'A message sent to the wrong room, or with the typo seen a moment too late, used to stay until deleted by hand, with its words lost. Now, for five seconds after sending, a quiet Sent · Undo sits above the message box. Undo removes the message from the room for everyone, as deleting it would, and puts its words back in the box to fix or send elsewhere. After five seconds it goes by itself.',
    checked:
      'The chat journey sends a message, sees it reach the other open room, undoes it, finds it gone there and its words back in the box. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-08',
    area: 'Product',
    title: 'Cards with a comment started say Draft',
    brief:
      'A card on the board now says Draft when you started a comment on its issue and did not send it, so the thought is never left behind.',
    summary:
      'A comment begun and left was kept, but only the issue itself showed it. Now its card on the board says Draft, as a chat room with a message started does in the list of rooms. It reads only what is kept on this device, goes once the comment is sent, and goes on sign-out with the rest.',
    checked:
      'A unit test that an issue’s comment box has one name, used by the thread that keeps the words and the board that marks the card. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-08',
    area: 'Product',
    title: 'Filter a board to the issues nobody has taken',
    brief:
      'The Assignee filter now starts with No one, showing only the issues given to nobody yet, for triage and planning; it can be kept as a saved view.',
    summary:
      'Planning who takes what meant scanning every card for a missing face. Now the Assignee filter offers No one first: the board shows only the issues nobody has been given, keeping any other filter you set. Like every filter it lives in the address, works for the board’s list in the API, and can be kept as a saved view (“Unassigned”) for the whole workspace. On a board the palette has it too, as Show issues nobody has taken, beside Show my issues.',
    checked:
      'A unit test that No one matches only cards without an assignee. API tests that the issue list narrows to the issues given to nobody, that a view can keep it, and that a value that is neither a person nor none is refused. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Keys on an issue’s page: S, W and Y',
    brief:
      'On an issue’s own page, S stars it, W watches it, Y copies its link and Shift-Y its branch name, as in Linear and GitHub.',
    summary:
      'An issue’s page had its buttons but no keys. Now, with nothing being typed and no dialog open, S stars or unstars it, W watches or stops watching it, Y copies its link, and Shift-Y copies its git branch name. Each does exactly what its button does, saying Copied or showing the change the same way. Each button’s tooltip names its key, and ? on an issue’s page lists them under On this issue, above the keys that work everywhere.',
    checked:
      'Unit tests for the keys (S, W, Y and Shift-Y, and nothing with Command, Ctrl or Alt, held down, or another key). The issue journey presses W twice on an issue’s page and sees it watched and then not, and ? lists the keys under On this issue. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'A teammate’s local time on their name in chat',
    brief:
      'Hover a name in chat to see what time it is for them, “22:40 for them”, when they share their time zone, so a late message is seen for what it is.',
    summary:
      'Working across time zones, it was easy to expect an answer from someone whose day had ended. Now, in chat and on an issue’s comments, the author’s name shows their local time on a hover, for anyone who chose to share their time zone on Account, saying tomorrow or yesterday when their day is not yours. It is the same local time their profile and the People page already show.',
    checked:
      'The local time line’s own tests (time, tomorrow and yesterday) carry over unchanged. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Link straight to a comment',
    brief:
      'Each comment on an issue now has Copy link, and its time is its own link: either opens the issue scrolled to that comment, marked.',
    summary:
      'Pointing someone at one comment in a long thread meant “scroll down to Tuesday’s”. Now Copy link, beside each comment’s time, puts the comment’s own address on the clipboard, and the time itself is a link to it, as on GitHub. Opening the address takes anyone who can see the issue straight to the comment, scrolled into view with a soft ring, the way chat messages and replies in spaces already open.',
    checked:
      'A unit test for the address. The issue journey copies a comment’s link and checks it names the issue and the comment. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Alt-Shift-Down goes to the next unread room',
    brief:
      'With the chat open, Alt-Shift-Down moves to the next room with messages waiting, from anywhere, even mid-message, as in Slack.',
    summary:
      'Catching up meant opening the list of rooms and picking the next one with a count. Now, whenever the chat is open, Alt-Shift-Down (Option-Shift-Down on a Mac) goes straight to the next room after this one with messages waiting, round from the top after the last. It works from the message box too, and does nothing when no other room has anything new. It is listed with the other keys on ?.',
    checked:
      'Unit tests for the key (all three together, and not without Alt or Shift, with Command or Ctrl, or another arrow) and for the room it goes to (the next waiting, round from the top, none when only the open room or no room waits), and that ? lists it. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Mark every chat room read at once',
    brief:
      'When other rooms have messages waiting, the chat’s list of rooms offers Mark all read, clearing every count at once after time away.',
    summary:
      'Coming back after a day off meant opening each room in turn to clear its count. Now, whenever other rooms have messages waiting, the list of rooms starts with Mark all read: every room with a count is marked read up to its newest message, as opening it would, and the counts go. The room you have open is already read and is left as it is.',
    checked:
      'Unit tests for which rooms are marked (those with messages waiting, the open one left out, none when nothing waits). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Assigned to you puts what is due first',
    brief:
      'On the home page, Assigned to you now lists what is due soonest first, overdue at the top, each with its due day, then everything undated by what changed last.',
    summary:
      'The home’s list of your issues was in order of what changed last, so something due tomorrow could sit below a quiet issue someone had just touched. Now it lists issues with a due day first, soonest first, so anything overdue is at the top, each showing its due day in the same chip the board uses (overdue, today, tomorrow, or the date). Issues with no due day follow, most recently changed first, as before.',
    checked:
      'An API test that the list orders overdue, then nearer, then later due days, then undated issues newest first, and says each one’s due day. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Mine: your issues on a board in one tap',
    brief:
      'Mine, at the start of a board’s filters, narrows the board to the issues given to you, and a second tap shows everyone’s again; on a phone too.',
    summary:
      'Finding your own cards meant opening the Assignee filter and choosing yourself. Now Mine sits first among a board’s filters, even on a phone where the rest fold away: one tap shows only the issues given to you, keeping any other filter you set, and another shows everyone’s again. It is the same filter as choosing yourself as assignee, so it lives in the address, can be kept as a saved view, and Clear filters clears it.',
    checked:
      'Unit tests for the toggle (narrowing while keeping other filters, widening again, moving from someone else’s issues to yours). The issue journey taps Mine on a board, sees it pressed and in the address, and taps it off. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Paused pushes say so beside the bell',
    brief:
      'While your pushes are paused, a quiet “Paused” sits beside the bell with until when, so a pause is never forgotten; it opens the setting to resume.',
    summary:
      'A pause set before a meeting was easy to forget, and then the phone stayed quiet. Now, while pushes are paused, “Paused” shows beside the bell on every workspace page, its tooltip saying until when, and it opens Account’s quiet hours to resume. It looks again every few minutes, so it goes away by itself when the pause ends, and at once when you resume.',
    checked:
      'The account journey pauses pushes, finds Paused beside the bell on a workspace page, and resumes. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'The palette knows your status, pauses and saved things',
    brief:
      'The command palette now opens Saved messages, Set a status, Pause notifications and quiet hours, and Saved replies, found by the words people use: away, do not disturb, snippets.',
    summary:
      'Today’s new places were a click or two away but not a keystroke. Now Ctrl-K or Cmd-K finds them by name and by the words people reach for: Saved messages (bookmarks, kept), Set a status (away, busy, in a meeting), Pause notifications and quiet hours (do not disturb, mute, silence) and Saved replies (snippets, canned, templates), each opening its place on Account or in the workspace.',
    checked:
      'Unit tests that each new entry opens its place and is found by its words, alongside the palette’s other tests. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Copy an issue as a Markdown link',
    brief:
      'Copy Markdown, beside Copy branch on an issue, gives a Markdown link with the issue’s key and title as its words, ready for a doc, a pull request or any chat that shows Markdown.',
    summary:
      'Pointing at an issue from a pull request or a doc meant pasting a bare link and typing its name beside it. Now Copy Markdown, on an issue from a laptop’s width up, puts a Markdown link on the clipboard: the issue’s key and title as the words, its own page as the link. Brackets in a title are escaped so they cannot break the link, and a title over several lines is kept to one.',
    checked:
      'Unit tests for the link (key and title, brackets and backslashes escaped, one line). The issue journey copies an issue as Markdown and checks it links to the issue. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'A reminder the day before an issue is due',
    brief:
      'The morning before an issue given to you is due, Robis tells you, in the inbox, by email or on your phone as you have chosen, so a due date is never a surprise.',
    summary:
      'Due dates were only seen by looking. Now, from nine in the morning the day before, on your own clock (the local time you share, or your quiet hours’ zone, else UTC), the assignee of each open issue due tomorrow hears that it is due, with its key and title, opening the issue. Done and cancelled issues, unassigned ones and agents are told nothing; each issue is told once for its day, and again if it is moved to a later one. Like every other notice it can be turned off per channel on Account, and quiet hours and pauses hold back its push.',
    checked:
      'Worker tests on its own database role: the assignee told once with the issue named and linked, not before nine on their own clock, nobody told for done, cancelled, unassigned or later work, and told again after a move to a later day. The settings, inbox and email text tests include the new kind. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Due tomorrow reminders',
      where: 'Inbox, email and push; Account, Notifications, Issues due',
      layers: [
        'Screen: “Due tomorrow:” and the issue key in the inbox, opening the issue; its own switches on Account.',
        'Worker: an hourly scan finds open issues due tomorrow on each assignee’s clock and tells each once for that day.',
        'Database: the new kind allowed in notification settings.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Unread notifications in the tab title',
    brief:
      'The browser tab now says how many notifications wait, “(3) Robis”, so a glance at another tab is enough; on an installed app, the icon shows it too.',
    summary:
      'New notifications were only seen by looking at the bell. Now the tab’s title starts with the unread count, as Slack and Gmail do, reading 99+ past 99 and dropping away once everything is read. It stays as pages change their own titles while you move around. Where Robis is installed as an app and the system allows it, the same count shows as a badge on its icon; where it does not, the title still says it.',
    checked:
      'Unit tests for the title (the count in front, replaced rather than stacked, taken off at none, 99+, brackets that belong to the title left alone). The meeting journey reschedules a meeting and finds the invitee’s tab title counting the notification. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Download a document as Markdown',
    brief:
      'Download .md, under a document, saves its text as a Markdown file named after its title, to keep, send or open in another editor.',
    summary:
      'Taking a document elsewhere meant selecting all and pasting. Now Download .md, beside its word count, saves the text as it stands as a Markdown file named after the title (“Launch plan: Q1” becomes launch-plan-q1.md), made in the browser with no trip to the server. The time export and the audit trail download now share the same way of handing over a file, which also stops the time export’s file being cancelled by browsers that drop a download whose link is let go too soon.',
    checked:
      'Unit tests for the file name (punctuation and accents, no usable title). The keyboard journey downloads a document and checks the file’s name, kind and size. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Checklists in issue descriptions',
    brief:
      'Write “- [ ] item” in an issue’s description and it becomes a box to tick in place; the issue shows how many are done, and its card on the board does too.',
    summary:
      'Small steps inside one issue (write the notes, tag the build) did not deserve sub-issues, but a plain list could not be ticked. Now lines written as GitHub writes them, “- [ ] item” and “- [x] item”, show as checkboxes in the description. Ticking one saves straight away, the description says how many are done with a small bar, and the card on the board shows ☑ 2/5 beside the sub-issue count. Two quick ticks never undo each other while the first is saving. Edit still opens the words as written, everything but the checklist stays plain text as before, and guests see the boxes without being able to tick them.',
    checked:
      'Unit tests for reading items (ticked and unticked, starred and indented, an empty item left as text), progress, and ticking one item while every other character stays as written. The issue journey writes a two-item checklist, ticks one, sees “1 of 2 done”, and reads the saved description back. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Description checklists',
      where: 'Any issue’s description; the ☑ count on its board card',
      layers: [
        'Screen: boxes to tick, a done count and bar, Edit for the words, and a chip on the card.',
        'Text: only “- [ ]” and “- [x]” lines are read; a tick changes one character and saves the description as ever.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Contents for long documents',
    brief:
      'A document with headings written the Markdown way (# Plan, ## Risks) now shows its contents above the text; choosing one jumps straight to it.',
    summary:
      'A long spec meant scrolling to find the section you wanted. Now lines starting with #, ## or ### become a Contents list above the document once it has two or more, indented by level. Choosing one puts the caret at that heading and scrolls the text so it sits near the top, measured against the text as it actually wraps, not by counting lines. The section you are in is marked as you move through the text, and lines inside a fenced code block are left as code. It keeps up as anyone in the document types.',
    checked:
      'Unit tests for the outline (three levels, where each starts, a hash without a space or on its own, closing hashes, code blocks, no headings) and for the section the caret is in. The keyboard journey types two headings, finds them in the contents, and lands the caret on one from its entry. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Saved replies for comments and chat',
    brief:
      'Keep words you write again and again under a name on Account, then put one into any comment or chat message from Replies beside the box.',
    summary:
      'Triage means writing the same few sentences all day: thanks, could you share the steps, fixed in the next release. Now Account, Saved replies keeps them under a name, in every workspace. Replies, beside a comment box, an issue’s description, the chat’s message box and the feed’s post box, lists them by name with the start of each, and choosing one puts it in where the caret is, kept apart from the words around it. They can be changed or removed at any time, nobody else sees them, and each person keeps up to 50.',
    checked:
      'Unit tests for putting a reply in (an empty box, after words, between words, a caret past the end). API tests for keeping, listing by name, changing and removing, someone else’s replies neither listed nor changed, refusals for an empty or over-long reply, a made-up id and a signed-out caller, and the limit of 50. The account journey adds a saved reply; the issue journey puts one into a comment. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Saved replies',
      where:
        'Account, Saved replies; Replies beside a comment box, the chat’s message box or the feed’s post box',
      layers: [
        'Screen: add, edit and remove on Account; the picker beside each box, putting a reply in at the caret.',
        'API: list, create, change and delete your own under /me/saved-replies, up to 50, counted under a lock.',
        'Database: a name and words per reply, the person’s alone, gone with the account.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Save chat messages to come back to',
    brief:
      'Save, among a chat message’s actions, keeps it on your own Saved page, a link away from the conversation it came from. Nobody else sees your list.',
    summary:
      'Reminders are for things to do; some messages are just worth keeping, a recipe for a deploy, a link someone shared, an answer you will need again. Now Save, among a message’s actions, puts it on Saved (in the sidebar, or G then V), the latest saved first, each saying who said it and in which room, and opening the conversation at the message. The button says Saved on messages you kept, and Remove takes one off the list. Saving is private: nobody else sees what you saved, or that you saved it. A deleted message leaves every list, and each person keeps up to 200 in a workspace. The Saved page lists the issues you starred above them, so everything kept is in one place.',
    checked:
      'API tests for saving (listed with its room and author, read as saved by the saver alone), saving twice, unsaving, the latest first, a guest saving, a deleted message leaving the list, another workspace’s message or a made-up id not found, and the limit of 200. The chat journey saves a message and finds it marked and on the list. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Saved messages',
      where: 'Chat: Save among a message’s actions; Saved in the sidebar (G then V)',
      layers: [
        'Screen: Save and Saved on a message, and the Saved page that opens each at its place.',
        'API: PUT and DELETE a message’s save, your list, and whether each message in a room is saved by you.',
        'Database: one row per person and message, gone with the message, the account or the workspace.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Schedule a chat message for later',
    brief:
      'Write a message now and send it later: Later, beside Send, offers in an hour, tomorrow at nine, Monday at nine or a time you pick, and the message waits above the box until then.',
    summary:
      'A thought at eleven at night is better read at nine in the morning. Now Later, beside Send, keeps the message to send at a time: in an hour, tomorrow at 9:00, Monday at 9:00, or any time you pick, up to 60 days ahead. Until then only you see it, in a line above the message box saying when it goes, with Send now and Cancel. At its time the worker posts it to the room as yours, exactly once, even if Send now and the timer meet. If you have left the workspace by then, it is dropped rather than posted. Each person can have 25 waiting at once.',
    checked:
      'Unit tests for the offered times (an hour, tomorrow at nine, Monday at nine, never Monday twice, next week from a Monday) and how a time reads. API and worker tests, the worker on its own database role: a message seen only by its author, left alone before its time and posted once at it, cancelled and never sent, sent now with the timer finding nothing after, someone else’s refused, dropped when its author has left, and refusals for under a minute away, over 60 days, empty words, an unknown room and the limit of 25. The chat journey schedules a message, finds it waiting, sends it now and sees it reach the other open room. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Send later',
      where: 'Chat: Later, beside Send',
      layers: [
        'Screen: the times menu, a line per waiting message with Send now and Cancel, and the box emptied only once it is kept.',
        'API: schedule, list your own, cancel and send now; a minute to 60 days ahead, 25 waiting each, counted under a lock.',
        'Worker: a job delayed to the moment claims the message by deleting it, checks its author may still post, and posts it.',
        'Database: a table of waiting messages, theirs alone, gone with the room, the workspace or the account.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Rooms with a message started say Draft',
    brief:
      'In the chat’s list of rooms, a room where you started a message and did not send it now says Draft, so half a thought is never forgotten.',
    summary:
      'Words typed in one room and left for another were kept, but nothing said where. Now the list of rooms marks each room holding unsent words with Draft, as it marks unread messages with a count. It keeps up as you type, clears once the message is sent, and leaves the open room unmarked, since its words are right there in the box. Like the drafts themselves, it reads only what is kept on this device and goes on sign-out.',
    checked:
      'Unit tests for the room’s box name, shared by the message box and the list of rooms, and for what counts as a draft (recent, not blank, well formed). The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Copy a link to a chat message',
    brief:
      'Copy link, among a chat message’s actions, gives a link that opens its room scrolled to the message and marked, to paste into an issue, a doc or another room.',
    summary:
      'Pointing someone at what was said meant “scroll up to yesterday afternoon”. Now Copy link, among a message’s actions, puts a link to it on the clipboard and says Copied. Opening it takes anyone in the workspace to the room, scrolled to the message with a soft ring around it, the same way a search result or a notification about a message lands. Search, notifications and the new links now share one way of writing a message’s address.',
    checked:
      'Link tests for search results and notifications, which now go through the same address. The chat journey copies a message’s link and checks it names the room and the message. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Pause pushes for now',
    brief:
      'Pause push notifications for an hour, four hours or until morning from Account; they start again by themselves, and the inbox fills as ever meanwhile.',
    summary:
      'Quiet hours cover every night, but a talk, a long lunch or a deep hour of work needs quiet once. Now Account, Quiet hours starts with Pause pushes for now: 1 hour, 4 hours or Until morning (the next 09:00 on your clock). While paused, no push reaches any of your devices; every notification is still made and waits in your inbox, and email is unchanged. It says until when, offers Resume now, and ends by itself, so a forgotten pause never silences tomorrow. A pause runs a week at most.',
    checked:
      'Unit tests for when each pause ends (an hour, four, and the next 09:00 from before and after nine) and whether a pause is on at its very end. API tests for pausing, reading it back, resuming, and refusing a time passed, more than a week ahead, not a time, or a signed-out caller. Push tests that a paused person’s phone is not pinged, and is once the pause is over. The account journey pauses for an hour and resumes. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Pause pushes',
      where: 'Account, Quiet hours: Pause pushes for now',
      layers: [
        'Screen: three choices, then until when it is paused and Resume now.',
        'API: GET, PUT and DELETE /me/push-pause, signed in only, a week ahead at most.',
        'Notifications: push sending skips anyone paused, as it does anyone in quiet hours; the inbox notice is made as ever.',
        'Database: one nullable time on users, when pushes start again.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Pin messages in a chat room',
    brief:
      'Pin the messages a room keeps coming back to, a link, a decision, a date; everyone in the room sees them marked and listed under Pinned.',
    summary:
      'The message with the release checklist link or the decision everyone agreed was always somewhere up the scroll. Now Pin, among a message’s actions, keeps it for the whole room: the message is marked Pinned, and a Pinned count in the chat’s header opens the list, the latest pinned first, saying who wrote each and who pinned it. Choosing one goes to it in the conversation. Pins show up for everyone in the room straight away, with no reload. Members and up pin and unpin; guests can read the pins but not change them. A room holds 50 pins at most, so the list stays worth reading, and pinning something already pinned keeps the first pin as it was.',
    checked:
      'API tests for pinning (marked, listed with author and who pinned it, shown in the history), pinning twice, unpinning, the latest first, a guest refused but able to read, another workspace’s message or a made-up id not found, the 50 pin limit and room again after one comes off, and a deleted message leaving the list. The chat journey pins a message and finds it marked, then counted and listed in the other person’s open room. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Pinned messages',
      where: 'Chat: Pin among a message’s actions; Pinned in the chat’s header',
      layers: [
        'Screen: Pin and Unpin on a message, a Pinned mark, and the list from the header that goes to a message.',
        'API: PUT and DELETE a message’s pin for members and up, and a room’s pins for everyone in it, with the room told at once.',
        'Database: when and by whom on each message, with an index over pinned rows only and the limit counted under a lock on the room.',
      ],
    },
  },
  {
    date: '2026-12-07',
    area: 'Product',
    title: 'Set a status that clears itself',
    brief:
      'Set an emoji and a few words, “🗓️ In a meeting”, that teammates see beside your name in chat and on your profile, gone by itself when the time you chose passes.',
    summary:
      'Saying you were in a meeting, off sick or on holiday meant a message nobody would see later. Now Set status in the top bar (or Status on Account, on a phone) takes an emoji, a few words and when it should clear: 30 minutes, an hour, four hours, today, this week, or not at all. Ready-made ones (In a meeting, Focusing, Commuting, Off sick, On holiday) fill all three in a tap. Teammates see the emoji beside your name in chat, on the People page, in the chat’s list of who is here, in @mention suggestions, on your comments and posts, and beside your picture on the board cards you are given, with the whole status as its tooltip, and the status in words on your profile. When its time passes it is simply not shown any more, so a forgotten “In a meeting” never lingers into the evening.',
    checked:
      'Unit tests for what shows (emoji or words, nothing blank, nothing past its time), when each choice clears (to the coming midnight and the coming Monday), and how it reads (later today, tonight, tomorrow, a later day). API tests for setting, reading in the member list, on the profile and as yours, clearing, a status past its time shown to nobody, and refusing an empty status, words passed off as an emoji, too many words, a time passed or too far ahead, and a signed-out caller. The account journey sets a ready-made status and clears it. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Status',
      where: 'Set status in the top bar, or Account, Status',
      layers: [
        'Screen: a dialog with ready-made statuses, an emoji, words and when it clears; the emoji beside names in chat, People, @mention suggestions and assignees on cards, and the words on profiles.',
        'API: PUT and DELETE /auth/me/status, signed in only; the member list, profiles and your own account carry it.',
        'Database: three nullable columns on users, the emoji, the words and when it clears; a status past its time reads as none.',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Emoji by name, as you type',
    brief:
      'Type a colon and a couple of letters in a comment, a chat message, a post or an issue’s description, or while editing a message or comment, and Robis offers emoji by name; a whole :tada: turns into 🎉 on its own.',
    summary:
      'Reaching for an emoji meant leaving the keyboard for a picker, or knowing the system shortcut. Now the names people already type in other chat apps work in every box: :roc offers 🚀 and friends, chosen with the arrow keys and Enter or Tab, or a click, and Escape puts the list away. Typing a whole name with both colons, :tada: or :+1:, turns it into its emoji straight away; a name Robis does not know stays as typed. Times like 10:30 and links are never taken for one. The list is about a hundred emoji picked for work talk, so the useful ones are not buried, and in chat it opens upwards from the foot of the screen.',
    checked:
      'Unit tests for finding a :word at the caret (and not in times, links or ratios), the order of matches, any name in any case, putting the emoji in, turning a finished :name: into its emoji, and that every name is typeable and belongs to one emoji. The issue journey types :tada: and finds 🎉, then takes 🚀 from the list with Enter. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Emoji by name',
      where: 'Any comment box, an issue’s description, the chat composer and the feed’s post box',
      layers: [
        'Screen: a list under the box (over it in chat) while a :word is typed, worked by keyboard or pointer.',
        'Text: a whole :name: becomes its emoji on the closing colon; unknown names stay as typed.',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Copy a git branch name from an issue',
    brief:
      'An issue now offers Copy branch: a git branch name led by its key, so a pull request from that branch links itself to the issue.',
    summary:
      'Starting work on an issue meant making up a branch name and remembering to put the key in it so GitHub would link the pull request. Now, beside Copy link, Copy branch puts a name like web-12-fix-the-login-redirect on the clipboard: the key, then the title in plain words, accents dropped and cut between words at a sensible length. A pull request from that branch links to the issue as one naming the key always has. It is shown from a laptop’s width up, where the code is.',
    checked:
      'Unit tests for the name (key first, punctuation and accents, cut between words, titles with no Latin words, only git-safe characters) and that the server reads the key back out of it. The issue journey copies a branch name and checks its shape. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Copy branch',
      where: 'Any issue’s page, beside Copy link, from a laptop’s width up',
      layers: [
        'Screen: Copy branch puts the name on the clipboard and says Branch copied.',
        'GitHub: a pull request from the branch links to the issue through the key it leads with.',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Half-written words are kept',
    brief:
      'A comment, a chat message or a post you have started is kept on your device, so a reload or a look at another page no longer loses it.',
    summary:
      'Starting a comment, checking something on another issue and coming back to an empty box is a small loss that happens every day. Now each box keeps its own unsent words on the device: a comment per issue, a message per channel, and a post for the feed. They come back after a reload or a switch away and back, go once the words are sent, and are let go after two weeks untouched. They are kept with the rest of what Robis keeps offline, so signing out clears them and the next person at a shared computer never sees them.',
    checked:
      'Unit tests for what is kept (words as typed, nothing for a blank box) and what comes back (recent drafts only, nothing malformed). The issue journey types half a comment, reloads, and finds it still in the box. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Kept drafts',
      where: 'Any issue’s comment box, the chat composer and the feed’s post box',
      layers: [
        'Screen: unsent words go back into the box when it comes again, never over new typing.',
        'Device: kept per box with the offline snapshots, owned by who is signed in and cleared on sign-out.',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Quiet hours: nothing pings your phone overnight',
    brief:
      'Set quiet hours on your account and Robis stops sending push notifications in that window. Everything still waits in your inbox for the morning.',
    summary:
      'A mention at midnight should not wake anyone. Under Account, Quiet hours takes a start and an end time, kept in the time zone of the device that set them, so a window from 22:00 to 07:00 runs overnight as you would expect. In that window no push notification is sent to any of your devices; the notification itself is still made and waits in your inbox, and email works as before. Turning it off brings pushes back straight away.',
    checked:
      'Unit tests for the window (same day, overnight, the edges, time zones, an empty window). API tests for saving, reading, clearing and refusing a bad zone or an empty window. Push tests that a phone is not pinged in quiet hours while the inbox still gets the notice, and is pinged outside them. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Quiet hours',
      where: 'Account, Quiet hours',
      layers: [
        'Screen: two time inputs, saved with the device time zone, and a button to turn it off.',
        'API: GET, PUT and DELETE /me/quiet-hours, signed in only, checking the zone and the times.',
        'Notifications: push sending skips anyone inside their window; the inbox notice is made as ever.',
        'Database: three nullable columns on users, the start and end in minutes and the zone.',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'A document says how long it is',
    brief:
      'Under a document, a quiet line now gives its word count and about how long it takes to read, kept up as anyone types.',
    summary:
      'Writing to a length (a summary for a manager, notes kept to a page) meant pasting the text somewhere that counted. Now a document says under its text how many words it has and about how long it takes to read, at a common reading pace: under a minute for a short note, then in minutes. It counts words in any script and keeps up as whoever is in the document types, as the text itself does. The line naming who else is editing now reads “Editing now:” followed by their names.',
    checked:
      'Unit tests for the count (runs between spaces, any spacing and script) and the line (nothing yet, one word, under a minute, minutes, thousands grouped). The keyboard journey types into a document and finds “4 words”. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Drag an issue to another day on the calendar',
    brief:
      'On the calendar, an issue due one day can be dragged to another, and its due date moves with it; the day it is over lights up as it goes.',
    summary:
      'The calendar showed the week’s due issues along the top of each day, but moving one meant opening it and choosing a new date. Now, from a tablet’s width up, an issue on the calendar can be dragged onto another day: the day it would land on lights up, it moves the moment it is let go, and the change is saved as an ordinary edit. If the save is refused, it goes back where it was and the calendar says why. Only those who may change issues can drag them; anyone can still change a due date on the issue itself, from the keyboard too.',
    checked:
      'Unit tests for which drags a day takes (a due issue, not files, words or a board card) and for moving one issue’s day while the rest stay. The issue files journey files an issue due on one day of the week, drags it to another on the calendar, and finds it due that day on the server. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Up in the chat box edits your last message',
    brief:
      'Press Up in an empty chat box and the last message you sent opens to edit, as in Slack; Escape or saving brings you back to the box.',
    summary:
      'Spotting a slip just after sending meant finding the message and its Edit. Now Up in the empty message box opens the newest message you wrote in that room with its words ready to change, passing over a picture with no words. Enter saves, Escape leaves them be, and either way the caret is back in the box for the next message. With something already typed, Up moves the caret as it always did. The box’s hint says so beside Enter and Shift-Enter.',
    checked:
      'Unit tests for which message Up opens: the newest of yours with words, none when you have written nothing there. The chat journey presses Up in the empty box, finds its last message open to edit, presses Escape, and is back in the box. Only one message is open to edit at a time now. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Command-Enter sends a comment or a post',
    brief:
      'In a comment on an issue, or a post on the feed, Command-Enter (Control-Enter) now sends it, as replies in Spaces already did; Enter alone still starts a new line.',
    summary:
      'A comment or a post was sent with its button, so finishing one meant reaching for the mouse, while a reply in Spaces and an issue’s description already took Command-Enter. Now a comment on an issue and a post on the feed do too (Control-Enter off a Mac), and the comment box says so beneath it. Enter alone still starts a new line, a teammate being picked from the @ list takes Enter first, and an input method composing a character keeps its own Enter.',
    checked:
      'Unit tests for the key: Command-Enter and Control-Enter send; Enter alone, another key, or a key mid-composition do not. The issue files journey types a comment and sends it with Control-Enter. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Attach logs, CSVs and notes to an issue',
    brief:
      'An issue now takes text files as well as images and PDFs: a crash log, a CSV export or Markdown notes sit with the work and download by their names.',
    summary:
      'The file most often wanted beside a bug report is a log, and an issue took only images and PDFs, so logs were pasted into comments or kept somewhere else. Now Add file, a drop onto the issue, or a queued upload offline takes .txt, .log, .csv and .md files too. Text holds no hidden metadata to strip, so a text file is kept exactly as it came, once the server has seen it is text: UTF-8 all the way through, with no NUL byte, which a binary file renamed .txt nearly always has. It shows as a row with its name, size and kind (TXT, CSV or MD), downloads by its name as UTF-8 text, and is never opened in place.',
    checked:
      'Unit tests for what is taken (by type or by name, and nothing else: no web pages or scripts), the name kept (its own extension when it fits), and the checks (accents and emoji are text; bytes that are not UTF-8, a NUL byte and an empty file are not). API tests: a log kept byte for byte, named, and served as UTF-8 text to download, never sniffed; a CSV known by its name; a binary file named .txt and Latin-1 text refused. The PDF and image attachment tests still pass. The issue files journey drops a log and finds it shown as TXT, downloadable by its name. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Security',
    title: 'Limits on how fast the newest actions can be repeated',
    brief:
      'Duplicating issues, starring and watching them, and editing comments each now have a per-person limit a minute, as reactions do, so none can be run in a loop.',
    summary:
      'A review of the week’s new actions found no way round who may do what, but noted that a few could be repeated as fast as a script could call them. Duplicating an issue is one cheap call that files a whole issue, with its number, its event and any automations; starring, watching and editing a comment are lighter, but no less repeatable. Each now has a limit for one person a minute (twenty copies, sixty stars or watches, thirty comment edits), past which the answer is to wait a moment. The same review confirmed that editing a comment cannot tell anyone of a mention twice: each person hears of a comment once, whatever is added, taken out and put back.',
    checked:
      'An API test duplicates an issue twenty times and is refused the twenty-first. The star, watch and comment edit tests still pass under their limits, the fifty-star limit test among them. An independent security review of the week’s new routes, whose two medium findings (no per-person limit on these actions; whether an edit could repeat a mention) this answers. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Duplicate an issue',
    brief:
      'Duplicate on an issue files a copy as new work, with its words, priority, labels, estimate and parent, and opens it; the palette offers it too.',
    summary:
      'Work that comes round again without a schedule (the same check for a new building, the same fix in another place) meant filing it again from nothing, or copying it field by field. Now Duplicate on an issue files a copy on the same board and opens it: its title marked as a copy, its description, priority, labels, estimate and parent issue. What says where the old one stood stays behind, so the copy starts in Todo with nobody on it and no day due. Whoever may change the board’s issues may duplicate one; a guest, who suggests issues into triage, may not.',
    checked:
      'API tests: the copy is a new issue with the description, priority, estimate, parent and label, in Todo with no assignee or due date; a long title is cut to fit with its mark kept; a guest is refused; a stranger, another workspace and a bad id are not found. The issue files journey duplicates an issue and lands on the copy. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'A parent issue’s card shows how far its sub-issues have got',
    brief:
      'A card with sub-issues on the board now says how many are done, of how many, as 2/5, and turns green once they all are.',
    summary:
      'An issue broken into sub-issues looked on the board like any other, so how far along it was meant opening it. Now its card counts the sub-issues on this board that are done, of all of them, as 2/5, read out as “2 of 5 sub-issues done”, and turns green when the last one is. A cancelled sub-issue counts for nothing either way, as it is no longer work to do. The count comes from the cards already on the board, so it needs no new request and keeps up as they move.',
    checked:
      'Unit tests for the count: done of total per parent, cards without a parent left out, and a cancelled sub-issue counted neither way. The issue files journey files a sub-issue and finds 0/1 on its parent’s card. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'An agent’s calls made together stay in one run',
    brief:
      'Two calls an agent made at almost the same moment could each start a run of their own, splitting one piece of its work in two on its page; they now join the same run.',
    summary:
      'An agent’s work is grouped into runs on its page, each call joining its latest run unless it has been quiet for half an hour. The calls are written down just after they are answered, so two made at almost the same moment could each look for the latest run, find none yet, and start one each, splitting the work in two. Finding or starting the run now happens under a lock on that agent in that workspace, so the second waits a moment and joins the first.',
    checked:
      'A test records six steps at the same moment and finds them in one run; it failed every time before the change. The agent run tests three times over, the CI failure that showed it (two MCP calls in two runs), and the full suite.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Limit how much work each column holds',
    brief:
      'A board’s column can have a work-in-progress limit: its heading says 3 / 4, and turns amber once there are more cards than the limit, so the team finishes before it starts more.',
    summary:
      'A board showed how many cards each column held, but not how many it should, so In Progress could fill with half-done work and nobody noticed. Now Limit, beside a column’s name, sets how many cards it should hold at most. The heading then says the count against it, 3 / 4, counting every card in the column even while a filter shows fewer, and turns amber with “over its limit” read out once it is passed. A limit is for the whole board, so everyone sees the same one, and is set by whoever may change the board; an empty box takes it away. Nothing stops a card going over: the limit says so, it does not refuse.',
    checked:
      'API tests: a new board has none; limits set, replaced and cleared, and shown on the board and in the list; refused when not a whole number from 1, past 99, or for a column that is not one; a member may set them, a guest may not. Unit tests for where a column stands (none, within, at, over), setting one column’s limit, and reading what was typed. The issue files journey sets Todo to one card, sees 1 / 1, files a second and sees 2 / 1 said to be over. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Column limits',
      where: 'Any board, from a laptop’s width up: Limit beside a column’s name',
      layers: [
        'Screen: count / limit in the heading, amber and read out once past it; Limit to set or clear',
        'API: the board’s limits set with its other settings, checked as whole numbers from 1 to 99',
        'Database: the limits kept on the board as one small map',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Teammates suggested as you @mention them in a comment',
    brief:
      'Typing @ in a comment on an issue now suggests teammates by name, as a feed post does, so a mention no longer needs someone’s exact username.',
    summary:
      'A comment could notify someone by @username, but only by knowing it exactly: one letter out, and nobody was told. Now typing @ in a comment suggests the workspace’s people as you write, by name or username, under the box. The arrow keys and Enter or Tab choose one, or a click; Escape puts the list away, and writing on past the word does too. It is the same list a feed post has had, now in comments.',
    checked:
      'The suggestion list’s own tests (which word is being written, who matches, how the choice is put in), which comments now share with the feed. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Comment on an issue and hear the replies',
    brief:
      'Commenting on an issue now watches it, so the answer to your question reaches you; Watching on the issue turns it off.',
    summary:
      'Someone who asked a question in a comment had to come back to see whether anyone answered, as only the issue’s filer and assignee were told of new comments. Now commenting on an issue watches it, as if Watch had been pressed: each later comment reaches you, once, and never your own. Watching on the issue stops it whenever you have heard enough. An agent’s comments do not make it watch: they are its work, not a conversation it follows.',
    checked:
      'An API test: a guest who comments then watches, hears of the next comment, and after turning Watching off hears of no more. The issue files journey, having commented, finds the issue watched, turns it off and finds it still off after a reload. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Watch an issue to hear of every comment',
    brief:
      'Watch on an issue tells you of each new comment on it, as its filer and assignee are told, so the issues you care about but do not own no longer need checking.',
    summary:
      'Only an issue’s filer and its assignee heard of new comments on it, so anyone else following along (the person who reported it to support, a reviewer waiting on it) had to keep looking. Now Watch beside Star makes you one of those told: each new comment arrives in your inbox, and by email or push as you have chosen for comments on your issues. Nobody is told of their own comment, someone mentioned in it hears once as the mention, and a watcher who leaves the workspace is no longer told. Watching is yours alone, a guest may watch, and Watching stops it.',
    checked:
      'API tests: a watcher told of each new comment; nobody told of their own, and unwatching stopping it; watching twice is once and a guest may; someone who left the workspace not told; a stranger, another workspace and a bad id not found; a deleted account’s watching gone. The queue tests, after the worker was given read access to who watches. The issue files journey watches an issue and finds it still watched after a reload. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Watching issues',
      where: 'Any issue: Watch',
      layers: [
        'Screen: Watch and Watching on the issue',
        'Worker: watchers told of each new comment, as the filer and assignee are, once each',
        'Database: one row per person and issue, gone with the issue or the account',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Every page lists its keyboard shortcuts on ?',
    brief:
      'Press ? on any page, or choose Keyboard shortcuts in the palette, for the keys that work everywhere: the palette, a new issue, focus mode, the chat and going to each page.',
    summary:
      'A board answered ? with its shortcuts, but every other page answered nothing, so C for a new issue, the backslash for focus mode or Ctrl ` for the chat were found by luck. Now ? on any page opens the shortcuts that work everywhere, with each page G then a letter goes to, and the palette has Keyboard shortcuts too. It lists only what this person may do, so nobody is shown a key for something they cannot. A board still opens its own fuller list, and its palette offers that one only.',
    checked:
      'Unit tests for the list (what a member is told, and no new issue for someone who may not file one), the key (? alone, not with Command, Control or Alt, not held), the palette command opening it, and a board named Keys still found first when its name is typed: the first version answered to “keys” and outranked it, which the keyboard test caught in CI. The keyboard journey opens it with ? on the feed: it takes focus, keeps Tab inside and plays its way out on Escape. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Fold a board column out of the way',
    brief:
      'Fold a column, a long Done say, into a slim strip with its count, so the columns you work in get the room; it stays folded on this device until opened again.',
    summary:
      'A board’s Done column grows all week and takes as much room as the work still to do. Now each column’s heading has Fold, from a laptop’s width up: the column becomes a slim strip with its name down it and its count, and the other columns share the room. A card can still be dropped on the strip. A click on the strip opens the column again. What is folded is kept per board on this device, and a folded column’s cards are skipped by the J and K keys. On a phone, where columns show one at a time, nothing is folded.',
    checked:
      'Unit tests for folding and unfolding, the columns’ widths with one folded, and reading back only known columns from what was kept. The issue files journey folds Done, finds the strip, reloads and finds it still folded, and opens it again. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Board cards say how much an issue is talked about',
    brief:
      'A card on the board now says how many comments its issue has, so the issues people are discussing stand out without opening each.',
    summary:
      'A board showed each issue’s due date, estimate and assignee, but not whether anyone was talking about it, so the busy issue looked like the quiet one. Now a card with comments says so on its last line, as “3 comments”, beside the other small facts; a card with none says nothing. The count comes with the board as it loads, in the same request, and keeps up as comments arrive.',
    checked:
      'An API test: the board’s list counts each issue’s comments, and an issue with none counts zero. The issue files journey finds “1 comment” on the card of the issue it commented on. The card’s footer moved into a file of its own, its chips each a small component. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'See an issue’s history',
    brief:
      'Every issue has a History under its comments: who moved it, changed its priority or assignee, or commented, and when, newest first.',
    summary:
      'Working out how an issue got where it is (who moved it to Done, who changed its priority) meant asking around, as the audit trail that records it is for admins. Now History, folded away under an issue’s comments, lists its latest fifty changes, newest first: “Ada moved it from Todo to In Progress”, “Ben changed the priority and the assignee”, “Cal commented”, each with when. Anyone who can read the issue can read its history. It says who and what changed, never what was written: no titles, no comment words, only which fields an edit touched and, for a move, the columns either side. It is read only once opened, and keeps up as the issue changes.',
    checked:
      'Unit tests for each line: created, moved between columns, one field and several in a sentence, the board order alone, an unknown field, and comments. API tests: changes newest first with who made them, fields and columns; no comment words or titles anywhere in the answer; another issue’s changes left out; a stranger, another workspace and a bad id not found. The issue files journey opens History and finds the issue created, commented on and the comment edited. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Issue history',
      where: 'Any issue: History, under the comments',
      layers: [
        'Screen: a folded list, newest first, each line who and what with when',
        'API: the issue’s and its comments’ events from the audit trail, for whoever can read the issue; field names and columns only',
        'Database: an index on the trail by entity, so one issue’s history is read directly',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Star issues to keep them in your sidebar',
    brief:
      'Star an issue from its page or the peek and it sits at the top of your sidebar under Starred, one click away, on every device you sign in on.',
    summary:
      'The few issues someone keeps coming back to (the release blocker, the thing promised to a customer) lived wherever their boards put them. Now Star beside Copy link keeps an issue in a Starred list at the top of the sidebar, newest first, with its key, and a line through it once it is done. Stars are kept on the server, so they follow you to the phone; they are yours alone, never shown to anyone else, and up to 50 in a workspace. A deleted issue leaves the list, and a deleted account takes its stars with it.',
    checked:
      'API tests: starred issues listed newest first with key, title and status, each person’s own; starring twice is once and unstarring is harmless; a deleted issue leaves the list; the fifty-first star refused; a stranger, another workspace and a bad id all not found; a deleted account’s stars gone. The issue files journey stars an issue and finds it in the sidebar. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Starred issues',
      where: 'Any issue: Star. Then the top of the sidebar',
      layers: [
        'Screen: Star and Starred on the issue; a Starred list at the top of the sidebar once there is one',
        'API: list, star and unstar, for whoever can read the issue; up to 50 a workspace',
        'Database: one row per person and issue, gone with the issue or the account',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Edit your own comments on issues',
    brief:
      'A comment you wrote on an issue has Edit, as chat messages now do: change its words in place, and it shows as edited, live.',
    summary:
      'Like chat, a comment on an issue could only be deleted and written again, losing its reactions and its place in the thread. Now your own comments have Edit: the words open in place, Enter saves, Escape leaves them be, and the comment then says (edited), with when on hover. Anyone the new words @mention who was not mentioned before is told, once; nobody already mentioned hears of it again. Only a comment’s author may change its words, admins included. The edit is in the audit trail, which records which issue, not what was said.',
    checked:
      'API tests: the new words kept, marked edited and listed so; someone newly mentioned told once across two edits; someone else’s comment refused, even for the owner; nothing left, or too much, refused; a stranger, a bad id and a deleted comment all not found. The audit test sees comment.edited in its place in the trail. The issue files journey edits a comment in place. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Edit your own chat messages',
    brief:
      'A message you wrote has Edit: change its words in place, Enter to save, and it shows as edited for everyone, live.',
    summary:
      'A slip in a chat message could only be deleted and written again, losing its place and any reactions. Now your own messages have Edit beside React: the words open in place, Enter saves them (Shift-Enter for a new line), Escape leaves them as they were. The message then says (edited), with when on hover, and everyone in the room sees the new words as they are saved. Only a message’s author may change its words, admins included; an admin can still remove a message, as before. Editing tells no one again of an @mention it already made.',
    checked:
      'API tests: the new words kept, trimmed, marked edited and shown in the room; someone else’s message refused, even for the owner; nothing left, or too much, refused; a stranger, another workspace, a bad id and a deleted message all not found. The chat journey edits a message and sees the new words, marked edited, on the author’s page and arrive on another open page. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Editing chat messages',
      where: 'Chat: on your own message, Edit',
      layers: [
        'Screen: the words open in place; Enter saves, Escape cancels; (edited) with when on hover',
        'API: only the author may change the words, checked as a new message is; the edit time is kept',
        'Realtime: the change announced by ids to that room, so open copies re-read it',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Set a priority as you type in quick capture',
    brief:
      'Type !urgent, !high, !medium or !low anywhere in a quick capture title and the issue is filed at that priority, the word taken out of its title.',
    summary:
      'Quick capture took a title and a board, so an urgent issue was filed with no priority and needed a second trip to set one. Now !urgent, !high, !medium (or !med) or !low anywhere in the title sets the priority, and is taken out of the title as it is filed; as soon as it is typed, the sheet says Priority: High beneath the field, so it is plain before Enter. A word that only looks like one, such as hi!high, is left as written; the last one typed wins.',
    checked:
      'Unit tests for reading the title: each word anywhere, in any case, taken out with its spaces; none, and look-alikes inside words, left as typed; the last one winning; a title of nothing but the word left empty, so nothing is filed. The keyboard journey files “Captured by keyboard !high” and finds the issue titled without the word, at high priority. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Security',
    title: 'A deleted account takes all its reactions with it',
    brief:
      'Deleting an account now removes its reactions everywhere, in chat, on comments, stories, celebrations and Spaces, not only on feed posts.',
    summary:
      'Deleting an account keeps what a person wrote in shared workspaces, under Deleted user, and was meant to remove their reactions, which are no one else’s words. Only reactions on feed posts went; those in chat, on stories, on celebrations and in Spaces stayed, each still pointing at the account. Now every kind of reaction, comments’ included, goes with the account.',
    checked:
      'An account deletion test reacts to a comment and to a chat message, deletes the account, and finds no reaction of theirs left; seen failing before the change. The account deletion tests and the full suite.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'React to a comment',
    brief:
      'A comment on an issue takes the same quick reactions as chat, so agreeing or saying it is seen no longer needs a reply of its own.',
    summary:
      'A comment like “engineer booked for Monday” was often answered with “thanks” or “+1”, a whole comment saying very little. Now each comment has React, with the six reactions chat uses: thumbs up, love, laugh, party, looking and done. What is on a comment shows under it, counted, yours marked, and a tap takes yours back off. Whoever may comment may react, guests included, and everyone with the issue open sees a reaction arrive as it is made.',
    checked:
      'API tests: a reaction shows counted and marked as yours, the same one twice is one, taking it off leaves the others, a guest may react, a new comment has none, a reaction outside the six is refused, a stranger and a comment from another workspace are both not found, and a deleted comment takes its reactions with it. The issue files journey reacts with a thumbs up and sees it counted and marked. Chat’s reactions now share the same buttons, and the chat journey still passes. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Comment reactions',
      where: 'Any issue: under a comment, React',
      layers: [
        'Screen: what is on a comment, counted, yours marked and a toggle; React offers the six',
        'API: add or take off a reaction, refused outside the six, checked as commenting is',
        'Realtime: a change announced by ids to that issue only, so open copies re-read it',
        'Database: one row per comment, person and reaction, gone with its comment or person',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Jump back to issues you opened lately',
    brief:
      'Open the palette and the issues you opened lately are at the top, newest first, so going back to one is a key and Enter.',
    summary:
      'Going back to an issue looked at a minute ago meant finding its board again, or searching for it. Now the palette, opened with Command-K (Control-K), lists the last eight issues opened in the workspace, on their page or in the peek, under Recent, before anything is typed; typing finds them too, by key or title. An issue opened again moves to the top, a renamed one shows its new title, and a deleted one leaves the list. The list is kept on this device only, and holds no more than the key and title the person already saw.',
    checked:
      'Unit tests for the list (newest first, an issue opened again moved up and not listed twice, a new title kept, only eight kept, the list given left as it was), for the palette’s Recent group opening each issue’s page, and for Recent leading the palette before anything is typed. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Share an issue in one tap',
    brief:
      'An issue has a Copy link button, and on a phone a Share button that opens the phone’s own share sheet; the palette copies the link too.',
    summary:
      'Sending someone an issue meant copying the address bar, which in the peek over a board points at the board, not the issue. Now an issue, on its page or in the peek, has Copy link beside Ask Sapha: the issue’s own page goes on the clipboard and the button says Copied. On a phone the same button is Share, and opens the phone’s own share sheet, so the link goes straight to a message or a mail. The palette offers Copy link to the issue on its page. Anyone who can read the issue may share it; the link shows only what its reader may already read.',
    checked:
      'Unit tests for the link (the issue’s own page, each id kept to one part of the path), when the share sheet is used (a phone with one) and when the link is copied, and the palette command offered to a guest too. The issue files journey clicks Copy link and reads the issue’s page from the clipboard. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Quick capture: a new issue from anywhere',
    brief:
      'Press C on any page, choose New in the top bar, or New issue in the palette: a title and a board, and the issue is filed without leaving where you are.',
    summary:
      'Filing an issue meant going to its board first, so a thought had in the middle of the feed, a meeting or a document waited for a trip there. Now C on any page without a new issue field of its own, the New button in the top bar, or New issue in the palette opens a small sheet: a title and a board, starting on the board on screen, else the last one used on this device. Enter files it through the offline queue, so it works with no signal, and a note at the bottom says which board it went to, with Open. Add another after this keeps the sheet open, cleared, for a run of them. On a phone the sheet rises from the bottom, within reach of the thumb. Only people who may file issues see it.',
    checked:
      'Unit tests for the board the sheet starts on (asked for, last used, first, never archived), the key (C alone, not copy, not held), the title kept, and the palette’s New issue opening the sheet on the board on screen. The keyboard journey opens the sheet with C, checks it takes focus, keeps Tab inside and plays its way out on Escape, then types a title, presses Enter, and finds the note and the issue on the server. A review of the change, whose findings (a quick second Enter filing the issue twice as the sheet left, an open board not showing the new card until its next poll, the New button not starting on the board on screen, the board picker zooming the page on an iPhone) were fixed before it shipped. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Quick capture',
      where: 'Any workspace page: C, the New button in the top bar, or New issue in the palette',
      layers: [
        'Screen: a sheet with a title and a board, Add another after this, and a note with Open once filed',
        'Client: the starting board remembered on this device; the issue saved through the offline queue and sent when the network allows',
        'API: the same create as the board’s own, with its permission check',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Undo a card’s move',
    brief:
      'After a card moves to another column, a note at the bottom of the board says where it went, with Undo; Command-Z or Control-Z does the same.',
    summary:
      'A card dropped in the wrong column, or moved with a slip of the thumb from its menu on a phone, had to be found and carried back. Now each move to another column, by mouse, finger, keyboard or the card’s menu, brings up a note at the bottom of the board: Moved ABC-12 to Done, and Undo. Undo, or Command-Z (Control-Z) when no field or dialog has the key, puts the card back in its old column at its old place, through the offline queue like any move. If someone else has moved the card on since, Undo leaves their move be. The note goes after six seconds, but waits while a pointer or focus is on it, and is read out politely by a screen reader without taking focus from the board. A move within one column brings no note, as the card is still in sight.',
    checked:
      'Unit tests for the undo key (Command-Z and Control-Z, not with Shift or Alt, never in a field) and for which moves are offered back. The phone journey moves a card from its menu, sees the note name the new column, taps Undo, and finds the card back in its old column, there after a reload. A review of the change, whose findings (Command-Z reaching past an open dialog, a note left unable to go after Undo was clicked, two quick moves leaving the older one to undo, an undo over someone else’s newer move) were fixed before it shipped. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Undo a move',
      where: 'Any board: move a card to another column, then Undo at the bottom, or Command-Z',
      layers: [
        'Screen: a note rising from the bottom of the board with the card’s key, its new column and Undo',
        'Client: the card’s old column and place kept with the move; Undo is an ordinary move back, through the offline queue',
        'Realtime: the move back reaches everyone watching the board as any move does',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Drop files on an issue, and share PDFs to Robis',
    brief:
      'Images and PDFs dragged from the desktop can be dropped anywhere on an issue to attach them, and a PDF shared from another app on a phone arrives with the photo and the link.',
    summary:
      'An issue took files from its Add file button or a pasted screenshot. Now images and PDFs dragged from the desktop can be let go anywhere on the issue’s page: while a drag carrying files is over it, a dashed frame says they will be attached, and a drag of words or a card on the board shows nothing. On a phone, Robis was already among the apps a photo or a link can be shared to; a PDF can now be shared too. The share page lists it by its name, titles the issue after it when nothing else was shared, and attaches it with its name when the issue is made, offline too.',
    checked:
      'Unit tests for what can be attached, which drags carry files, and the title taken from a file’s name. A new browser journey drags a PDF onto an issue: the frame shows for a file and not for words, goes when let go, and the PDF appears as a link that downloads it, kept by the server under its name. The share journey now shares a PDF with the photo and the link, sees it named on the share page, and finds both files and the link on the server. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Dropping files and sharing PDFs',
      where: 'Any issue: drag images or PDFs onto the page. On a phone: Share, then Robis',
      layers: [
        'Screen: a dashed frame while files are dragged over the issue; shared PDFs listed by name on the share page',
        'Client: only drags carrying files count; dropped and shared files go through the offline queue, a PDF with its name',
        'Service worker: a shared PDF is kept with the photo until the share page makes the issue',
      ],
    },
  },
  {
    date: '2026-12-06',
    area: 'Product',
    title: 'Attach a PDF to an issue',
    brief:
      'An issue now takes PDFs as well as images: a spec, an invoice or a signed form sits beside the work it belongs to, and downloads under its own name.',
    summary:
      'Until now an issue took images only, so a spec or a signed form lived somewhere else and the issue pointed at it. Add file on an issue now takes a PDF as well as an image, from the device or, offline, whenever the network returns. A PDF shows as a row with its name and size under the images, and a click downloads it under that name. Like an image, a PDF is never kept as sent. The server reads it in a process of its own, with a time limit, and writes out only what its pages reach, without its author, title and the program that made it, its XMP metadata, what earlier revisions left behind, scripts, actions other than going to a page or opening a link, embedded files, and annotations other than the ordinary kinds such as links, notes and highlights. Pictures inside it are kept as they are. A file that only claims to be a PDF, or one locked with a password, is refused with a reason. PDFs count towards the workspace’s storage like images, go into its export, and are not shown among the pictures on a person’s profile.',
    checked:
      'Unit tests write the cleaned file out uncompressed and search every byte: no author, title, creator, XMP, open-action script, page script, launch link, script chained after a link, file-attachment annotation or outline script is left, nor an earlier revision’s author, while the pages and an ordinary link stay; each of these tests was seen failing with the step that deletes unreached objects taken out. Words labelled as a PDF, a PDF labelled as an image, a file with no pages and a locked one are refused; names are cut to their last part, between characters, cleaned and kept ending in .pdf. An independent security review, whose findings (unreached objects still written out, parsing inside the API process, an action chained after a link, a name cut inside an emoji, the storage limit not checked again at the stored size) were fixed before it shipped. API tests upload a PDF, list it with its name, download it with an attachment disposition and find no author in it, and see it left off the profile’s pictures. A sync test queues a PDF offline and uploads it once, under its name. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'PDFs on issues',
      where: 'Any issue: Attachments, Add file',
      layers: [
        'Screen: Add file takes images and PDFs; a PDF is a row with its name and size that downloads when clicked, dimmed while it waits to upload',
        'Client: read by its first bytes and the size limit before queueing; queued on the device with its name, and sent once',
        'API: cleaned in a process of its own with a time limit, keeping only what its pages reach; refused if it cannot be read; served as a download under its name',
        'Database: an attachment is an image with its size or a PDF with its name, held to that by a check',
      ],
    },
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'Fixes from a sweep for bugs',
    brief:
      'A second finger no longer leaves a lifted card or a half-swiped panel stuck; F on a narrow board opens its filters; What’s new no longer stumbles as it loads; and the site has its icon in the tab.',
    summary:
      'A sweep of the last week’s phone work, and of the live site, turned up five things. A second finger landing while a card was lifted ended the drag without putting the card back, leaving it faded and its column lit; the first finger now stays in charge. A second finger part way through swiping a panel away left it hanging half off the screen; it now goes back where it was. On a narrow board, where the filters fold behind their button, F and the palette’s filter command focused a field that was not drawn, so nothing happened; they now unfold the filters first. What’s new named example email addresses, which the site’s content delivery network rewrites in the page it serves, so the page no longer matched what it drew and React had to start it again; the addresses are gone, and a test keeps them out. And the site named no icon of its own, so browsers asked for one that is not there; the tab now shows Robis’s.',
    checked:
      'An independent review of the week’s commits, and every public page of robis.me loaded at a phone’s size in headless Chrome, its console and failed requests read. A changelog test that fails on any email address, seen failing on the old wording. The phone journey adds a second finger on a lifted card and part way through a swipe. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'Hold a card on a phone to move it in one tap',
    brief:
      'On a phone, a board card held for a moment and let go opens a menu of the board’s columns, so moving it to Done is one tap rather than a carry across the screen.',
    summary:
      'Carrying a card with a finger works, but on a phone the board shows one column at a time, so moving a card from To do to Done meant dragging it past every column between. Now a card held until it lifts and let go without moving opens a menu that rises from the bottom of the screen, within reach of the same thumb: the card’s key and title, the board’s columns with the one it is in marked, and Open and Cancel. A tap on a column moves the card to the top of it, as the keyboard does, offline too; a tap above it, or a swipe down by its handle, puts it away, and focus goes back to the card. Carried instead, the card drops where it is let go, as before. A lifted card held still near the screen’s edge no longer scrolls the board under it; the board scrolls itself only once the card is being carried.',
    checked:
      'Unit tests for what letting go does (nothing after a tap, the menu after a hold, a drop after a carry) and for the menu’s columns. A phone journey in Chrome holds a card still and lets go: the menu opens and the card does not, a tap on Done moves it there and it stays after a reload, Cancel, a tap above the menu and a swipe down by its handle leave it be and give focus back to the card, and held still just above the screen’s bottom edge, with room to scroll, the board stays put. A review of the change, whose findings (a move that kept the card’s old place in the column, a status filter that left one column to choose, focus left at the top of the page) were fixed before it shipped. The keyboard, accessibility, chat and offline journeys, the keyboard board test, and the full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'Swipe the chat, Sapha and the menu away on a phone',
    brief:
      'On a phone the chat and Sapha swipe back to the right to close, and the menu back to the left, as the issue peek already did; each slides away rather than vanishing.',
    summary:
      'On a phone the issue peek could be swiped away, but the chat, Sapha’s panel and the menu that opens from the top bar each needed a reach for their close button. Now each follows a finger swiped back towards the edge it came from, closes when let go far enough or flicked, and springs back otherwise; a scroll, a field being typed in, or a strip that scrolls sideways keep their own touches. The chat and the menu also slide in from their edges and back out again, over a dimmed page that fades with them, where before they appeared and vanished at once. Beside the board on a wide screen, the chat still simply opens and closes. Under reduced motion nothing slides.',
    checked:
      'Unit tests for which way counts as towards a sheet’s edge, left or right. The phone journey swipes the chat and Sapha to the right and the menu to the left and sees each close, alongside its earlier swipe of the issue peek. The keyboard journey (Escape still closes each panel and gives focus back), the accessibility and chat journeys, and the full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'A release’s name has room on a phone',
    brief:
      'On a phone, planning or renaming a release gives its name a row of its own instead of squeezing it beside the date.',
    summary:
      'On a phone the box for a release’s name sat between the date and the button, squeezed so narrow that even its example, Version 2.0, was cut short. Planning a release, and renaming one, now give the name a row of its own, with the date and the button below it. A wider screen keeps them on one line.',
    checked:
      'A look at Releases on a phone; the phone journey (every page fits a phone), and the full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'A quiet week on the calendar fits a phone’s screen',
    brief:
      'On a phone, a day on the calendar with nothing in it is now a slim line, so a quiet week fits on one screen; today keeps its full card.',
    summary:
      'On a phone each day of the week was a tall card, so a week with little in it was seven boxes saying nothing was planned. A day with nothing in it is now a slim line with its date beside it, and a day with meetings or work due keeps its card, as today always does, so it is easy to find. A wider screen shows the week as before.',
    checked:
      'A look at a quiet week on a phone; the phone, accessibility and languages journeys, and the full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Security',
    title: 'Work queued during a deploy is no longer lost',
    brief:
      'The worker now takes only the jobs it knows how to do, so one queued by a newer API in the minutes before the worker restarts waits for it instead of being given up.',
    summary:
      'A deploy restarts the API before the worker. In between, a new kind of job the API queued (a push notification, the day push arrived) could be taken by the old worker, which did not know it and gave it up at once, so the notification was never sent. The worker now takes only the kinds of job it has a handler for, read each time it looks, so such a job waits a moment and the new worker does it. A kind that nothing handles still shows, as a job waiting, on Insights.',
    checked:
      'Queue tests: a worker taking its own kinds leaves a newer kind waiting, untouched, and takes kinds whose handlers were added after it started (as mail and push are). The stack smoke test and the sign-up journey deliver mail through the worker. The full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'An issue’s fields two to a row on a phone',
    brief:
      'On a phone an issue’s status, priority, assignee, due day, estimate and the rest now sit two to a row instead of one, so the description is reached sooner.',
    summary:
      'On a phone each of an issue’s fields took a row of its own, so the description sat far below a column of boxes. They now sit two to a row: status beside priority, assignee beside the due day, estimate beside the cycle, the release beside a reminder. Those that hold a box and a button, or a long choice (what it is blocked by, what it is part of), keep a row to themselves. On a wider screen they stay three to a row.',
    checked:
      'A look at the issue page on a phone; the phone journey (every page fits, the peek still swipes away), the keyboard and accessibility journeys, and the full suite.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'A board’s columns side by side on a phone',
    brief:
      'On a phone a board’s columns now sit side by side, each nearly the screen’s width, snapping into place as you swipe, with their names above to jump between them.',
    summary:
      'On a phone the four columns used to stack, so reaching Done meant scrolling past everything in To do. They now sit side by side as they do on a wider screen: each nearly the width of the screen with the next one peeking in, swiped through a column at a time and settling into place. Above them, each column’s name and count, with a pill that slides along to the one in view; a tap on a name scrolls to that column. Carrying a card with a finger to the edge of the screen scrolls the columns along under it, without snapping, so it can be let go over any of them. The board’s order folds away with its filters, the Filters button counting a sort as one more on. On a wider screen nothing changes.',
    checked:
      'The phone journey holds a card, carries it to the right edge, sees the columns scroll along and the slot open in another column, and finds the card there after a reload; a tap on Done scrolls to it and marks it; every page still fits a phone. Unit tests for which column is in view. The keyboard, accessibility, empty-board, demo and sandbox journeys and the keyboard-only board test.',
  },
  {
    date: '2026-12-05',
    area: 'Product',
    title: 'Move cards with a finger, and dialogs that ease away',
    brief:
      'On a phone, hold a card to lift it and carry it to another column; every dialog and side panel now eases away when closed, and a signed-out tab stops hearing live updates.',
    summary:
      'Phones do not drag the way a mouse does, so on a phone a card could only be moved from its Move button. Now a press held still for a moment lifts the card, with a small buzz where the phone has one, and a copy of it follows the finger, tilted and raised. The column under it lights up and the slot opens where it will land, the board scrolls itself near an edge, and letting go drops it there. A finger that moves at once is still a scroll, so the board scrolls as before. By mouse or by finger, a dropped card now glides from where it was let go into its place, and home again if let go beside it; dropping a card just below the next one moves it one place, where before it moved two. Dialogs, the issue peek, Sapha’s panel, the delete confirmation and the picture viewer used to vanish the moment they closed; they now ease back the way they came, a little quicker than they arrived. Under reduced motion they close at once. Behind the scenes, the live updates connection now checks every 30 seconds that the sign-in it was opened with still holds, so signing out elsewhere, or a sandbox reaching its time, closes it and the page finds out straight away. On a phone, the issue peek follows a finger swiped towards its edge and closes when let go far enough or flicked, springing back otherwise; a board’s filters fold behind one Filters button (showing how many are on) instead of pushing the cards three rows down, its update line no longer squeezes to a word a line beside its buttons, and the keyboard shortcuts button is not offered on a touch screen.',
    checked:
      'A phone journey in Chrome holds a card, carries it to In progress by touch, sees it lift and the slot open, and finds it there after a reload; a quick swipe lifts nothing; a short nudge leaves the issue peek open and a swipe to its edge closes it. The keyboard journey sees each of nine dialogs and panels play its way out on Escape and give focus back. Gateway tests close a socket once its session is signed out and once a sandbox is past its time. Unit tests for the way out, the touch thresholds, when a swipe closes the peek, where a drop between cards lands, and the glide from where a card was let go. A review of the change, whose findings (a keyboard move that would have been skipped, a second finger, a closing peek racing a new one, one session query per tab) were fixed before it shipped. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Moving cards by touch',
      where: 'Any board, on a phone or tablet: press and hold a card',
      layers: [
        'Screen: a held press lifts the card; a copy follows the finger; the slot opens where it will land; the board scrolls near an edge',
        'Client: touch events, not passive once lifted, so the page stays still; the same move as a mouse drop, through the offline queue',
        'Realtime: the move reaches everyone watching the board as before',
      ],
    },
  },
  {
    date: '2026-12-04',
    area: 'Product',
    title: 'Cards land where you drop them, and everything moves more smoothly',
    brief:
      'A card dropped anywhere in a column now moves there, with a slot opening where it will land; dialogs, side panels, menus and pages ease in.',
    summary:
      'Dropping a card only counted on the cards already in a column, which in a short column is a sliver at the top: let go in the space below and the card went back where it was, so moving work out of To do often seemed not to stick. The whole column now takes the drop. While dragging, the column under the card lights up and a dashed slot opens exactly where it will land, the card being moved fades back, and once dropped it settles into place. Elsewhere, dialogs rise in over a fading backdrop, Sapha’s panel and the issue peek slide in from their edge, the board’s menus open from where they hang, pages fade in as they are reached, and links and buttons ease between colours. Under reduced motion none of it plays. On Account, the profile picture now lines up with the rest of the page, and a sandbox is shown only the settings it can use.',
    checked:
      'A browser journey drags a card from To do into the empty space of In progress and finds it still there after a reload. The keyboard, accessibility, phone, account, demo, empty-board and sandbox journeys, a look at the slot mid-drag and at Account for a sandbox and a real account. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-03',
    area: 'Product',
    title: 'Try Robis without an account',
    brief:
      'Visitors without an invite code can try Robis in a sandbox: the demo workspace for a day, signed in with one click, then removed with everything in it.',
    summary:
      'Robis is invite only for now, which left anyone arriving at robis.me with nothing to try. Try it without an account, on the front page, the intro and the sign-in page, asks the same age and terms question as signing up and nothing else: no address and no password. One click makes a sandbox with the demo workspace already in use (a board with a cycle and a release, a document, a channel and a meeting) and opens its board. A banner says when it ends, offers an account of your own, and ends it at once if asked, after asking once more. Nothing a sandbox does reaches anyone else: inviting people (either way), webhooks, automations, GitHub, push, public release notes and changelogs, calendar feeds, tokens, agents, passkeys, two-factor, exports, imports, new workspaces and the paid assistant are all refused by the server, from one list; its other writes are counted, 600 an hour, and it may store 25 MB of pictures. Mail to its address is never sent. After 24 hours its session stops working and the API removes it with its workspace and files. A few an hour from one network, a few dozen an hour in all, and only so many at once.',
    checked:
      'New tests: starting one signs in at once on the demo board as a visitor with an undeliverable address, the cookie ending with the sandbox; the age and terms question is asked; it is off unless the server turns it on; a network may start only a few an hour, and everyone together only so many; past the number alive at once a visitor is asked to come back later; every refused action answers 403 and a real account is not refused as a sandbox; nobody can invite a sandbox; one past its time is signed out, then removed with its workspace and issues while live sandboxes and real accounts stay, and one that cannot be removed stays signed out and is given no more time; ending one now removes it and clears the cookie; mail to a .invalid address is never written. A browser journey from the sign-in page through the try page to the board, a refused invitation, and ending it. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Try it without an account',
      where:
        'The front page, the intro’s last step and the sign-in page: Try it without an account, or robis.me/try',
      layers: [
        'Screen: the try page (what a sandbox holds, the age and terms question), and a banner on every workspace page with when it ends, Create an account and End it now',
        'API: POST /auth/sandbox makes the account and the demo workspace and signs in; POST /auth/sandbox/end removes it now; SANDBOX_REFUSED is checked for every route in one place',
        'Database: users.sandbox_until; the API removes sandboxes past their time every 15 minutes, with their workspaces and files',
      ],
    },
  },
  {
    date: '2026-12-03',
    area: 'Site',
    title: 'A share card for the status page',
    brief:
      'A robis.me/status link pasted elsewhere now shows whether Robis is working and each part’s uptime, read when the picture is drawn.',
    summary:
      'The status page is the link people pass around when something seems wrong, so its picture now says what the page says: the line across its top (everything is working, or what is down) and each part’s uptime over 90 days. It is read fresh each time and never kept, so a link pasted during an outage shows the outage; if the figures cannot be read, the picture says only what the page is rather than guessing.',
    checked:
      'New tests: the picture’s words name what is down and give each part’s figure where there is one, and none before any record. On the local stack: the status page carrying og:image, and the picture drawn as a 1200 by 630 PNG that is not kept. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-03',
    area: 'Product',
    title: 'Your year, offered at the year’s turn',
    brief:
      'In December and January the feed offers your year in review with a card, and in January it looks back on the year just finished rather than one that has barely started.',
    summary:
      'The year in review lived on your profile, where nobody would think to look. Now, in December and January, a card at the top of the feed says your year is ready, and See your year opens it straight away. Not now puts it away for that year, in this browser only. In January the review, its button and the palette look back on the year just finished, so the first weeks of a new year do not show an empty one.',
    checked:
      'New tests: the year to look back on is this one except in January, and the feed offers it in December and January only. The year in review browser journey now opens it from the feed card. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-03',
    area: 'Product',
    title: 'Go anywhere from the command palette',
    brief:
      'The command palette (Ctrl K) now finds every place in a workspace by name, your own profile, your year in review and the status page, as well as boards, issues and people.',
    summary:
      'The palette found boards, channels, people, issues and documents, but not the places themselves: getting to Insights or the calendar still meant the sidebar. Now typing a page’s name, or a word people use for it (stats, schedule, changelog, team, history), offers Feed, Insights, Calendar, Meetings, Releases, Spaces, People and Activity. Your profile and Your year in review are there once it knows who you are; the year opens straight away on your profile. The status page is there for anyone. These wait for something to be typed, so the list you see before typing stays short. And the database itself now refuses a document kind the app does not know, so a write that goes around the API cannot leave a document the pages cannot open.',
    checked:
      'New tests: each place leads to its page; Your profile and Your year appear once the signed-in person is known and lead to the profile and the year; the status page for anyone; the database refusing an unknown document kind by its own check, even written past the API. The palette’s own tests, the whiteboard tests, the full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-03',
    area: 'Site',
    title: 'A public status page',
    brief:
      'robis.me/status shows, to anyone and before signing in, whether each part of Robis is working now and how much of each of the last 90 days it was up.',
    summary:
      'When Robis seems down, the first question is whether it is you or it. The new status page answers it for anyone, signed in or not, linked from every public page’s footer: a line across the top saying everything is working or naming what is not, then the app and API, live updates and background work, each with its state now and a bar for each of the last 90 days, green, amber or red by how much of the day it was up, with the day and figure on each bar and a legend, so colour is never the only way to tell. It is honest about how robis.me runs: each part writes a note every minute while it runs, and a minute without one counts as down, so the computer it runs on sleeping shows as the outage it is, and days before the record began show as no record rather than a perfect score. A missed minute is never rounded up to 100%. The page reads again each minute while it is open; one answer is shared for half a minute, so a crowd reading it asks the database once. The notes hold no one’s data and are kept 90 days.',
    checked:
      'New tests: a whole day expects 1,440 minutes, the first day counts from the first note and today up to the last full minute, and none before the record began; the window is the last 90 UTC days ending today; a missing minute counts as down and days before the record have no figure; a part is down when its latest note is over three minutes old or missing; more notes than minutes never passes 100%; one row a minute however often it is written, and notes past 90 days cleared; the page open to anyone with each part up from its note; a missed minute shown as 99.99%, never 100%; shades by uptime; and the line naming what is down. The accessibility journey now checks the status page. On the local stack: all three parts writing their notes and the page showing them working. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Status page',
      where: 'robis.me/status, and Status in the footer',
      layers: [
        'Screen: a line across the top, then each part with its state and 90 bars, read again each minute.',
        'API: GET /status, public, one answer shared for half a minute, a limit per visitor.',
        'Services: the API, the live gateway and the worker each write a note a minute; the worker clears notes past 90 days.',
        'Data: status_beats, one row per part per minute, nobody’s data in it.',
      ],
    },
  },
  {
    date: '2026-12-03',
    area: 'Product',
    title: 'Your year in review',
    brief:
      'Your own profile now has a button for your year: a few slides, like stories, with the days you showed up, the work you finished, what you had to say and your busiest month, ending on a card you can save as a picture.',
    summary:
      'A year of work deserves a look back. On your own profile, Your 2026 opens your year in this workspace as slides that move on by themselves, like stories: the days you were here, your longest run and your busiest day; the issues you finished and filed, with the projects you finished most in; the messages, comments, documents and posts you wrote; and your busiest month on a small chart, with your busiest weekday. Numbers count up once as each slide opens. Tap or use the arrows to move, Space or Pause to stop, Escape to close; with reduced motion the slides wait for you and nothing moves. The last slide puts it all on one card and can save it as a picture, drawn in your browser, with numbers only and no workspace, project or teammate name on it, so posting it says nothing about the team. A quiet year gets one kind slide instead of a row of zeros. It is only ever your own: there is no way to ask for anyone else’s, and nothing new is stored; it is counted from the trail, issues, comments, messages and posts already kept, on your own calendar.',
    checked:
      'New tests: your issues finished and filed, comments, messages, documents and top project counted; a teammate seeing their own quiet year, not yours; last year holding nothing from this one on another time zone; a comment late on New Year’s Eve in UTC counted in the new year in Tokyo and the old one in Los Angeles; a guest getting their own year; a zone that is not one refused, and anyone outside the workspace not found. The year worked out from its days: active days, longest run, busiest day, month and weekday, a tie going to the earlier month, and a year with nothing having no busiest anything. Only slides with something to show, and one kind slide for a quiet year. The picture’s lines, numbers only and never a project’s name. A new browser journey: your own profile opens your year, the arrows reach the work slide counting the finished issue and the card that offers the picture, each new slide takes focus so it is read out, Escape closes it and gives focus back, and a teammate’s view of your profile has no such button. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Year in review',
      where: 'Your own profile, Your 2026',
      layers: [
        'Screen: slides with a progress bar per slide, numbers that count up once, a month chart, and a card saved as a picture in the browser.',
        'API: GET /workspaces/:id/my-year, your own counts only, on your calendar, a few a minute.',
        'Data: counted from the audit trail, issues, comments, messages and posts already kept; nothing new stored.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Site',
    title: 'Share cards for Robis links',
    brief:
      'A Robis link pasted into a chat app or a social post now shows a picture with it: the site’s own card, the latest change for What’s new, and a shared release’s title and date for its release notes.',
    summary:
      'A Robis link pasted elsewhere showed as a bare address. Now each public page tells other sites what to show: a card on the dark theme with the Robis mark, a headline, a line under it and the site’s address, beside three notes joined up. The site’s card says what Robis is; What’s new shows the latest change and its date, so the link says what is new that day; a shared release’s notes show its title and the day it shipped, read fresh like the page, so a page taken down stops showing them too, and the notes themselves stay on the page. Cards are set in Geist, the landing page’s typeface, and text is cut at a word to fit rather than shrunk. The web server now knows the site’s public address, so the links in the cards are whole.',
    checked:
      'New tests: card text kept to one line of plain words and cut at a word with an ellipsis; dates as the card shows them, nothing for a bad one; the site’s address taken from its setting, and anything that is not a plain web address falling back to the local one. On the local stack: the home page carrying og:image, its size, alt text, site name and the large-card tag; the site card and the What’s new card drawn as 1200 by 630 PNGs in Geist; a release link that does not exist still getting a plain card while its page is not found; both cards drawn per request rather than at build, and the font files in the web image; the site cards kept for an hour by others and a release’s card not kept at all. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Share cards',
      where: 'Any robis.me link, pasted into another app',
      layers: [
        'Screen: a 1200 by 630 card per public page, drawn on the server with next/og.',
        'Pages: the site, What’s new and a shared release’s notes, each with its own card; the public address read from the server’s setting.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'A live whiteboard',
    brief:
      'A document can now be a whiteboard: notes, boxes, ovals, words and arrows on an endless board that everyone in it changes together, with each person’s pointer and name in view. Its words are searchable like any document’s.',
    summary:
      'Planning often starts as boxes and arrows, and until now that meant leaving for another tool. Now the + beside Docs offers Doc or Whiteboard. A whiteboard opens on a dot grid that pans and zooms (drag the board, pinch, or Ctrl-scroll; Fit shows everything). Pick Note, Box, Oval or Text and press anywhere to place one; a note opens ready to write on. Drag a shape to move it, size it from its corner, double-click to write, and draw an Arrow from one shape to another; arrows follow their shapes as they move and go when either end is deleted. Six colours, for the next shape or the chosen one. Everyone in the board sees each move as it happens and each other person’s pointer with their name, in a colour that stays theirs. It works by keyboard too: letters pick a tool, Enter places or writes, [ and ] step through shapes, arrows nudge, Delete removes. The shapes live in the same live document as text does, so a board saves, syncs and comes back the same way, and its words are kept as the document’s text, so search and export find them. While building it, the live server was found to pass on whatever cursor details an editor sent, which would have let someone show their cursor under another person’s name; it now keeps only a caret and a pointer position and always names the sender itself. The live server also now refuses a message over 1 MB, holds each connection to a steady budget of messages, and sends a document’s pointers to everyone at most twenty times a second however fast they move. Moving or sizing a shape changes only its place or size, so it never undoes words someone else is typing on it, and a shape someone else deleted stays deleted.',
    checked:
      'New tests: a whiteboard made, listed and opened as one while a plain document stays text; shapes placed centred, moved and sized with a least size; a malformed or oversized shape from another editor left out; arrows whose end is gone dropped, and deleting a shape taking its arrows; the board’s words top to bottom and left to right; arrows meeting the edges of their shapes and heads pointing along them; the topmost shape under the pointer; pan, zoom about the pointer and fit; the keyboard map. The live server: a borrowed name, a user id and extra fields in cursor details dropped, numbers only, the sender named by the server; 120 pointer moves reaching the other editor as a few rosters ending on the last place; a 2 MB message closing the socket unread; the message budget’s burst, refill and per-connection buckets. A board flooded with shapes drawing only 2,000. A new browser journey with two people in two Chromes: a note and its words reaching the other, an arrow reaching them, a move shown on the other screen, each other’s named pointer, and a deleted note taking its arrow for both. The accessibility journey now checks a whiteboard too. The document journey, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Whiteboards',
      where: 'Docs: + then Whiteboard',
      layers: [
        'Screen: a pan and zoom board with notes, boxes, ovals, text and arrows, a toolbar, live pointers and keyboard control.',
        'Data: shapes in the document’s shared CRDT, one entry a shape, the words kept as its text; documents gain a kind, text or whiteboard.',
        'Live server: cursor details rebuilt from a caret and a pointer position, the sender named by the server; a 1 MB message limit, a message budget per connection, pointers sent at most every 50 ms.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'A year of work on every profile',
    brief:
      'Profiles now show the last year as a grid of days, shaded by how much the person did here, with the year’s total and their longest run of days. It counts only what you may read, on your own calendar.',
    summary:
      'A profile listed recent activity, which said little about the shape of someone’s work. Now under their name is The last year: a square for each day of 53 weeks, Monday at the top and this week on the right, shaded in five steps by how much they did, the busiest day darkest, with a line such as “214 things in the last year · longest run 12 days”. Hover a square for the day and the count. It counts exactly what their activity list would show you, so a guest sees only what a guest may read, and each day is your own calendar day, so a late evening in London lands on the right day for someone in Tokyo. The squares ripple in column by column when the profile opens, once, and not under reduced motion; on a narrow screen it opens on the recent weeks.',
    checked:
      'New tests: a count per day of what the person did here, only days with something; the same moment falling on each zone’s own day in UTC, Tokyo and Los Angeles, and a made-up zone refused; a guest seeing the same work a guest may read, a stranger not found; the grid of 53 weeks of 7 days ending this week with days after today left blank and the total counted; the longest run; five shades by share of the busiest day. In Chrome: the profile showed 371 squares, “5 things in the last year”, today shaded, the ripple finished, and the year fitting the profile without a scrollbar. The profile tests, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'The last year',
      where: 'A profile: The last year',
      layers: [
        'Screen: a grid of 53 weeks, five shades, a total and the longest run; a ripple on opening.',
        'API: GET /workspaces/:ws/people/:id/activity-days?tz=…, counted by the activity list’s own rules on the viewer’s calendar.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Swipe through stories',
    brief:
      'In the story viewer, swipe left for the next person, right for the one before, and down to put the stories away; a tap still moves one story.',
    summary:
      'On a phone, tapping through someone’s every story to reach the next person was slow. Now the viewer takes the swipes story apps have taught everyone: left skips the rest of this person’s stories to the next person’s, from where they start; right goes back to the person before, from their first; down puts the stories away. A tap still moves one story on or back, and holding still pauses. A swipe has to travel a fair way and mostly in one direction, so a wobbly tap stays a tap, and a swipe is never also taken as a tap; the browser does not scroll or go back mid-swipe. It works the same with a mouse dragged across.',
    checked:
      'New tests: left is the next person, right the one before, down closes; a short, crooked or upward travel is no swipe; a person at a time, the next from where they start and the one before from their first, staying put at the first. In Chrome with three people: a drag left went from the first person to the next, right came back, and down closed the viewer. The keyboard journey, the full suite, lint and typecheck.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'See who is typing in chat',
    brief:
      'In a channel, “Sam is typing…” now shows while someone writes, and goes a few seconds after they stop. Nothing about it is stored, and guests are never told.',
    summary:
      'A chat felt quiet until a message landed. Now, while someone writes in the channel you have open, a line under the messages says so: “Sam is typing…”, “Sam and Alex are typing…”, or “Several people are typing…”, fading in when it appears and gone four seconds after their last keystroke. You never see yourself. The signal is passed on and forgotten: the gateway hears a page say it is typing at most every couple of seconds, sends it to the others in the workspace who may read channels (so never to a guest), and to the other gateway instances over the channel presence already uses; no database row, no log line, no history. Nothing ticks or redraws while nobody is typing.',
    checked:
      'New tests: typing reaches the workspace’s readers and the other instances but not the typist, a guest or another workspace; at most once every couple of seconds per person and channel; nothing from a guest, a socket not in a workspace, or for an id that is not a channel; a peer’s typing reaches this instance while its own gossip is ignored; the line reads right for one, two and several. The realtime tests pass. In Chrome with two people: nothing showed while nobody typed, the other person saw “Browser Test is typing…”, the typist did not, and it went a few seconds after they stopped. A security review, every browser journey, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Typing in chat',
      where: 'Chat: under the messages',
      layers: [
        'Screen: “Sam is typing…” under the messages, gone four seconds after the last keystroke.',
        'Gateway: a typing message passed to the workspace’s channel readers and other instances, at most every couple of seconds, never stored.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Sort a board',
    brief:
      'A board’s columns can now be ordered by priority, estimate, due day or newest as well as by hand; the order is kept in the address with the filter, and while sorted, cards are not dragged into place.',
    summary:
      'A board kept its cards in the order they were dragged into, which is right for planning and wrong for “what is most urgent?”. Under the filters, Order now offers By hand (as before), Priority (urgent first), Estimate (the biggest first, unestimated last), Due day (the soonest first, none last) and Newest. Ties keep their hand order. The choice is kept in the address beside the filter, so a sorted board is a link and changing a filter keeps it. While a board is sorted, a card’s place in its column is the sort’s, so dragging and the Move button are put away, and a line says to order by hand to drag; moving a card to another status still works as always.',
    checked:
      'New tests: by hand is the order given, untouched and copied; priority puts urgent first with ties in hand order; estimate the biggest first, unestimated last; due the soonest first, none last; newest by number; an unknown sort in the address is by hand. In Chrome: by hand the three cards had Move; Priority put Urgent, High, Low; the address had sort=priority; sorted, no card could be dragged and the line said why; a filter kept the sort. The keyboard and accessibility journeys, lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Keep a story on your profile',
    brief:
      'On your own story, Keep puts it on your profile under Highlights, where teammates can see it after its day is up. Its replies and reactions still go at the end of the day: a highlight keeps the picture, not the conversation.',
    summary:
      'A good story vanished after a day like any other. Now, while your story is up, Keep makes it a highlight: past its day it stays on your profile under Highlights, a row of small cards that open in the story viewer, to look at rather than to answer, with no reply box, reactions or Delete. Kept stays as long as you keep it; press Kept to stop, and a story past its day then goes at the next pass, as any story does. What a highlight does not keep is its conversation: replies and reactions still go at the end of the story’s day, so the promise that a reply lasts only as long as the story’s day still holds. Twelve highlights each at most.',
    checked:
      'New tests: the author keeps a story and members see it on the profile; past its day a kept story stays while one not kept goes, and its replies and reactions are gone, and it is off the stories bar; taken off past its day, it goes at the next pass; only its author may keep it, twelve at most, and a stranger is not found. The worker’s database role gained the deletes it needs for replies and reactions, and the service role tests pass. In Chrome with two people: Keep marked the story kept, the teammate saw it under Highlights on the profile and it opened in the viewer with no reply box or reactions. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Highlights',
      where: 'Your story: Keep; a profile: Highlights',
      layers: [
        'Screen: Keep and Kept on your own story; a Highlights row on profiles, opening in the viewer to look at.',
        'API: PUT and DELETE /workspaces/:ws/stories/:id/highlight, the author only, twelve at most; GET /workspaces/:ws/people/:id/highlights.',
        'Worker: the expiry pass keeps highlights, and clears every spent story’s replies and reactions.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Save posts for later',
    brief:
      'Every post has a Save button now, and the feed a Saved tab listing what you kept, newest first. Only you see what you saved.',
    summary:
      'A post worth coming back to (a checklist, a link, an announcement) scrolled away with the rest. Now Save on any post keeps it, with a small pop, and the feed’s new Saved tab lists your saved posts newest first, beside Following and Everyone, the chosen tab’s pill sliding to it. Press Saved to take one off. What you save is yours alone: the post shows as saved only to you, no event goes out when you save, and nobody, the post’s author included, can see who saved what. A saved post goes when the post does.',
    checked:
      'New tests: saved shows to the one who saved it and not to the author, and saving twice is the same as once; the Saved tab lists only your saved posts, newest first, and unsaving takes one off, twice the same as once; a stranger not found. In Chrome with two people: the feed had a Saved tab, empty it said how to save, Save marked the post saved, it was under Saved, unsaving took it off, and the author’s feed never showed it as saved. Every browser journey, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Saved posts',
      where: 'Feed: Save on a post, and the Saved tab',
      layers: [
        'Screen: Save on each post; a Saved tab beside Following and Everyone.',
        'API: PUT and DELETE /workspaces/:ws/posts/:id/save; the feed’s saved scope; each post’s saved, for its viewer alone.',
        'Database: post_saves, one row per person per post, gone with the post.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Cards glide to where they belong',
    brief:
      'When a board redraws, because someone moved a card, a filter changed or an issue came in, each card that moved glides from where it was to where it now is, instead of jumping.',
    summary:
      'A card someone else moved used to vanish from one column and appear in another, so the change was easy to miss even with its glow. Now every card that moves when the board redraws plays from its old place to its new one, a quarter of a second on the graphics card, then stays put. Positions are measured within the board rather than on the screen, so scrolling the board or a column is never taken for a move; nothing plays on the board’s first draw, for a card that has only just appeared, while you are dragging one yourself, or under reduced motion.',
    checked:
      'In Chrome with two people: a still board played nothing; a card the other person moved to In progress glided there and its glide ended; scrolling and resizing played nothing. The keyboard and offline board journeys, lint, typecheck and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Mention people on the feed',
    brief:
      'Type @ in a post and Robis suggests teammates; the one you pick is told, as a mention on an issue is, and their handle in the post links to their profile. Comments on posts mention people too.',
    summary:
      'Mentions worked on issues but not on the feed. Now an @username in a post, a weekly check-in or a comment on a post tells that member, through the same Mentions setting, mail and push as an issue mention, and the Inbox says it was on a post. Writing a post, type @ and a few letters of a username or a name and a short list of teammates appears under the box: pick one with the arrow keys and Enter or Tab, or a click, and their handle goes in; Escape puts the list away, and an email address, with its @ in the middle, is never mistaken for a mention. In a post or comment, each handle that is a member is marked and links to their profile. Only members are told, never the writer, and each person once per post or comment: an edit tells only whoever it newly names. A mention’s mail and its Inbox entry open the post itself.',
    checked:
      'New tests: a post with @username tells that member with the post linked; not the writer, nor someone outside the workspace; a comment mention tells its person; editing a post to name someone tells them once however often it is edited again; the @word at the caret is found at the start, after a space or a line break but not in an address or once the word has ended; teammates are matched by username or any part of their name, never yourself; the chosen handle goes in with one space. In Chrome: four letters after @ suggested the teammate, Enter put in their handle, the post marked it as a link to their profile, and the teammate’s Inbox had the mention, on a post. Every browser journey, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Feed mentions',
      where: 'Feed: the post box, and comments on posts',
      layers: [
        'Screen: @ suggests teammates as you write; handles in posts and comments link to profiles.',
        'API: posts, check-ins, edits and comments tell whoever they mention, once each, as a mention notification.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Reply to a story, just to its author',
    brief:
      'Under someone else’s story there is now a box to reply. The reply is seen only by the story’s author and you, and goes when the story does; the author is told in the Inbox, without the words.',
    summary:
      'A reaction says one thing; sometimes there is a sentence to say. Under someone else’s story, write a reply and send it: only the story’s author and you ever see it, and it lives exactly as long as the story, gone with it at the end of its day. The story holds still while you write, and typing does not move it on. Under your own story, “2 replies” opens who said what. The author hears of it in the Inbox (“Sam replied to your story”), which opens the feed; the Inbox, a mail or a push never carries the words, so nothing of a reply outlives its story. Robis has no direct messages on purpose, as they need a privacy story of their own, so a reply is a word, not a conversation. Thirty an hour at most, never to your own story or to one that has gone, and Story replies can be turned off by channel in notification settings.',
    checked:
      'New tests: the author sees every reply while each replier sees only their own; the author is told once in the Inbox with the story but not the words; your own story, a blank or over-long reply and an expired story refused; a stranger not found. In Chrome with two people: the reply box took “Good luck tomorrow” with its spaces typed rather than pausing the story, sent and said so; the author’s story showed 1 reply, which opened to who said it; and the author’s notification held no words. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Story replies',
      where: 'Someone’s story: the box at the bottom',
      layers: [
        'Screen: a reply box under someone else’s story; under yours, the replies by who sent them.',
        'API: POST /workspaces/:ws/stories/:id/replies; the list shows each person only what they may see; a story_reply notification without the words.',
        'Database: story_replies, gone with the story.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Polls on the feed',
    brief:
      'A post can ask a question with two to four answers. Everyone votes once, can change their vote or take it back, and sees the results as bars once they have voted; who chose what shows on hover.',
    summary:
      'Settling a name or a lunch place meant a thread of replies to count. Now the post box has a Poll button: write the question, then two to four answers, and post. Before you vote, the answers are buttons, so earlier votes do not sway you; once you vote (or if the poll is yours) each answer shows its share as a bar that grows into place, yours marked, with how many voted and, on hover, who chose it, as the feed shows who reacted. Press another answer to change your vote, or take it back. Answers are trimmed, kept to 80 characters, and none may repeat; a poll comes with a post or not at all, and goes when the post does.',
    checked:
      'New tests: a poll of three answers in order and trimmed; one answer, five, a blank, a repeat and an over-long answer refused; a post without a poll has none; one vote each, changed by voting again and taken back by deleting; an answer from another poll, or a vote on a post with no poll, refused; a stranger not found. In Chrome with two people: Post waited for two answers, the poll posted with its author seeing the results at once, the voter saw no results until voting, then Tessera at 100% marked as theirs with its bar grown in, the vote moved to Robis, and was taken back. The full suite, every browser journey, lint, typecheck and knip.',
    feature: {
      name: 'Polls',
      where: 'Feed: the post box, Poll',
      layers: [
        'Screen: two to four answers to write; on the post, buttons until you vote, then bars with each answer’s share.',
        'API: posts.create takes a poll; PUT and DELETE /workspaces/:ws/posts/:id/vote, one vote each.',
        'Database: post_poll_options and post_poll_votes, gone with the post.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'A livelier feed, chat and board',
    brief:
      'What happens while you watch now shows itself: a new post or message slides in with a glow, a card someone else changes glows on the board, the Inbox count bumps as it rises, and a double-tap on a photo post celebrates it with a burst.',
    summary:
      'Robis was live but quiet about it: things changed in place and were easy to miss. Now a post that comes in while you are on the feed slides in at the top and its outline glows once, and the same for a message in the open channel; what was there when the page loaded, or older posts and messages paged in, never move. On a board, a card someone else creates or changes glows once when it is redrawn, so you see what moved without hunting for it. The Inbox count gives a small bump when it goes up, never on load or as it falls. And on a photo post, a double-tap celebrates it with a burst over the photo, as a photo feed does; one tap still opens the photo full size, after a moment to see whether a second tap follows. Every one of these plays once, for under two seconds, in answer to something happening; nothing loops, so a page left open costs nothing, and under reduced motion they are left out or kept to a fade.',
    checked:
      'New tests: arrivals are none of the first load, only what appears afterwards on the newest end, never older items paged in at the far end, nothing before the list has loaded, and the same list seen twice changes nothing. In Chrome with two people: posts there on load stayed still while one made by the other slid in; a double-tap on the other’s photo post burst over it, celebrated it, opened no new tab, and the burst went; a card the other changed glowed once and stopped; chat history stayed still and a new message slid in. Every browser journey, lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'React to a story',
    brief:
      'Under someone’s story there are now six quick reactions: love, fire, laugh, wow, clap and sad. One each, changed or taken back with a press. Only the story’s author sees who reacted, under their own story.',
    summary:
      'A story could be watched but not answered. Now the bottom of someone else’s story has six quick reactions; press one and it pops and is marked as yours, press another to change it, or yours again to take it back. Under your own story the same place says who reacted and with what (“🔥 Sam · ❤️ Alex”, then how many more). Who reacted is the author’s alone: the stories list gives everyone else only their own reaction, and no live event goes out when someone reacts, so nobody else’s screen learns of it; the author sees new ones on the list’s next look. A reaction goes with its story when the story’s day is up, nobody can react to their own story or to one that has gone, and it is kept to 120 an hour.',
    checked:
      'New tests: one reaction each, changed by reacting again and taken back by deleting, a second take-back the same as one; the author sees both reactions while each fan sees only their own; your own story, a made-up reaction and an expired story refused; a stranger to the workspace not found. In Chrome with two people: the fan’s viewer offered six reactions, Fire took and showed as theirs, and the author’s own story said who reacted with fire. A security review. The story tests, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Story reactions',
      where: 'Someone’s story: the bottom of the viewer',
      layers: [
        'Screen: six reactions under someone else’s story, yours marked; under yours, who reacted with what.',
        'API: PUT and DELETE /workspaces/:ws/stories/:id/reaction, one each, 120 an hour; the list shows each person what they may see.',
        'Database: story_reactions, one row per person per story, gone with the story.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Words and stickers on a story, and the editor for posts',
    brief:
      'A story photo can now carry words, in six colours, bare or on a box, and stickers, each dragged into place and sized. A photo for a feed post opens in the editor too, in a 4:5 frame, and Edit carries on from where the last edit left off.',
    summary:
      'The photo editor gains a Text tab for stories. Write something and add it, or tap one of twelve stickers, and it appears on the photo; drag it where it goes, and with it picked choose its colour, put it on a box, resize it or take it off. Words have a soft shadow so they read on any photo. They are drawn into the picture when it is used, at the same place and size as in the preview. A photo for a feed post now opens in the editor as well, in a 4:5 frame, the shape a feed shows best, without the Text tab. On a story or a post, Edit goes back to the photo as chosen with everything as it was left: the crop, the look, the sliders and the words, so nothing has to be done twice.',
    checked:
      'New tests: words start in the middle, trimmed to their longest, a sticker a little higher; a move or resize stays within the frame and a size range, leaves the others and the old list untouched; a press picks the topmost one under it. In Chrome: a feed photo opened in a 0.8 frame without a Text tab and waited in the post with Edit; a story photo took “Launch day” in yellow on a box and a rocket, the chosen one offered Take off, Use this showed the story with both drawn on, and Edit carried on with them still there. The account journey, lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Small motions that say something happened',
    brief:
      'A reaction you add pops once, the chosen tab’s pill slides to the one you pick, and a board card you drop settles where it lands. Each is a fraction of a second, plays only on your own action, and does nothing under reduced motion.',
    summary:
      'A few moments were silent that should answer back. Adding a reaction, on a post or a chat message, now springs its mark up and sends a ring out once; it plays on your own press only, never as a page loads or when someone else reacts, and is ready again for the next. On the feed’s Following and Everyone, a profile picture’s three ways to add one, a story’s Photo and Words and the photo editor’s Looks and Adjust, the chosen option’s pill slides across to the one you pick instead of jumping. A card dropped on a board, by pointer or from the keyboard, lifts a touch and settles where it lands. All of it is transform and opacity for at most four tenths of a second, so it costs next to nothing, and every one of them ends: nothing keeps the screen redrawing afterwards.',
    checked:
      'In Chrome: a reaction added ran its two pop animations and, 0.7 seconds later, nothing was running and it was ready to pop again; the profile picture tabs’ pill moved 295 px to the third option; a card dropped from the keyboard took and then lost its settle. The keyboard journey, lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Face filters on the camera: puppy, kitten, bunny and more',
    brief:
      'The camera, for a profile picture or a story, now has face filters that follow your face: Puppy, Kitten, Bunny, Shades, Blush and Crown, drawn into the photo when it is taken. The tracking runs on the device.',
    summary:
      'Taking a picture of yourself now offers face filters under the preview. Choose one and it sits on your face and moves with it: floppy ears and a nose (and a tongue when you open your mouth) for Puppy, pointed ears, a nose and whiskers for Kitten, long ears and front teeth for Bunny, sunglasses, a blush with sparkles, or a crown. Up to two faces at once. The picture taken carries the filter, and then opens in the photo editor like any other. The tracking is MediaPipe’s Face Landmarker, served from Robis itself and loaded the first time a filter is chosen (about 18 MB, once); it follows the face at most 30 times a second and stops when no filter is chosen or the tab is hidden. The camera’s picture never leaves the device. MediaPipe’s own notice says it sends usage metrics to Google; Robis’s security policy lets the page connect only to Robis, so the browser blocks them. The drawings are our own.',
    checked:
      'New tests: a face worked out from the tracker’s points (its eyes’ middle and span in pixels, tilt, up, an opened mouth, and no face from a partial mesh), and placing on a face in eye spans that turns with it; the security policy compiling WebAssembly while still refusing eval, and allowing no connection to googleapis. In Chrome, with a public-domain portrait standing in for the camera: the tracker loaded from this site (three files), found the face, each of the six filters drew on it in place, nothing was blocked, and a picture taken with a filter opened in the editor. A security review. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Face filters',
      where: 'Account: Profile picture, Take one now; or a new story, Take one',
      layers: [
        'Screen: the filters under the camera’s preview, drawn on the face as it moves, and into the picture taken.',
        'Device: MediaPipe Face Landmarker in WebAssembly, loaded on first use from this site, at most 30 looks a second.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Edit a photo before it goes up: crop, looks, a cartoon',
    brief:
      'A profile picture or a story photo now opens in an editor first: move and zoom it in its frame, turn it, pick one of ten looks or a cartoon drawing of it, and adjust brightness, contrast, saturation, warmth and fade. A saved picture can be edited again.',
    summary:
      'A picture went up exactly as it was chosen, off-centre or dark as it might be. Now a photo chosen, taken with the camera or pasted, for a profile picture or a story, opens in an editor first. Drag it to place it in its frame (a circle for a picture of you, a tall frame for a story), zoom with the slider, the wheel or the keys, and turn it a quarter at a time; a thirds grid shows while it moves. Looks are shown as small pictures of the photo itself: Bright, Vivid, Warm, Golden, Cool, Soft, Film, Mono, Noir and Cartoon, which smooths the photo, sets its colours in flat bands and inks its edges. Adjust adds five sliders on top of any look, each put back by a double-click. Everything runs on the device; nothing is sent anywhere until the finished picture is saved, and the cartoon is plain image arithmetic, not a model. On Account, Edit this picture opens the saved picture again, and a story keeps the photo as chosen, so editing it again starts from the original.',
    checked:
      'New tests on plain pixels: the original look leaves a photo exactly as it was and never edits in place; each slider moves the colour the way its name says; a look and the sliders add up within each range; the cartoon keeps flat colour flat in a few bands, inks a sharp edge and keeps the sides’ colours, and draws a 720px photo in good time; the crop takes the largest centred frame, shrinks it about its centre when zoomed, moves it within the photo when dragged and never past an edge, and crops from the photo turned. In Chrome: a photo chosen on Account opened the editor with eleven looks drawn from it, Cartoon chose and showed, Adjust had five sliders, the saved picture became the profile picture and opened again in the editor; a story photo opened in the tall frame, Golden applied, and Use this showed it as it will post with Edit to go back. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Photo editor',
      where: 'Account: Profile picture, or a new story’s photo',
      layers: [
        'Screen: the photo in its frame to drag, zoom and turn; Looks as pictures of the photo; Adjust as five sliders; Use this picture or Use this.',
        'Device: the crop drawn by the browser, the colour and the cartoon worked out per pixel, the same steps for the preview and the saved picture.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Site',
    title: 'What’s new is less than half the JavaScript',
    brief:
      'The What’s new page now writes its entries on the server instead of shipping the whole changelog as JavaScript: 107 KB compressed instead of 230 KB, its own part 9 KB instead of 407 KB.',
    summary:
      'Measuring what each page makes a browser load showed one outlier: What’s new carried the entire changelog inside its JavaScript, 407 KB for every visitor’s browser to download, parse and run before the page could respond, on top of the same words already in the page. The entries are now written out on the server, and only the list’s filter and which entry is open run in the browser, with each entry’s body handed in already made. Nothing changes on screen: the same filters, counts, unfolding panels and keyboard behaviour. Measured at rest, the signed-in pages (home, a board, the feed, a workspace) each did under a tenth of a second of work a minute, so there was nothing to cut there.',
    checked:
      'Measured from the built pages: What’s new 107 KB compressed (361 KB raw) against 230 KB (767 KB) before, its own chunk 9 KB against 407 KB. In Chrome: all 262 entries listed, the newest open with its body, another opened in its place, the Site filter showing only Site entries each with its own body, and no errors; the browser smoke over the public pages and the theme and changelog tests pass. Idle work measured over a minute on four signed-in pages: 37 to 73 ms. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Ask Sapha how many hours are left in the cycle',
    brief:
      'How many hours are left in the sprint, or how much work is left on Web, now has Sapha say the estimated hours still to do in each running cycle, what is done of them, the days to go, and how much open work has no estimate yet.',
    summary:
      'Asking how the cycle was going counted issues, which says little when one is a morning and another a week. Sapha now also answers how many hours are left in the cycle, how much work or time is left, and hours remaining, on every board with a cycle running or on the one named: “10h of estimated work left in Sprint 9 on Relaunch”, then “6h of 16h done · 6 days left”. Open issues with no estimate are said plainly, “1 open issue has no estimate yet, so it is likely more”, with a link to the board filtered to that cycle’s unestimated work, so it can be sized; a cycle with nothing estimated says there are no hours to count rather than zero. With the workspace assistant on, other wordings reach the same answer, which is still worked out here. What is left in the cycle, asked without hours, is the same answer as before.',
    checked:
      'New tests: six wordings read as the hours question, with a board named or for us; said back as a question; read from the assistant’s parts; the hours left, done and unsized said for a cycle part done, none done, all done and nothing estimated; and the running cycles counting open issues with no estimate, done or cancelled ones left out. In Chrome: asked in the palette on a board with 10h open, 6h done and one unestimated issue, Sapha answered as above, with the link set to that cycle and estimate=none. The full suite, lint, typecheck and knip. No paid model was called.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Filter a board by estimate',
    brief:
      'A board’s filters gain Estimate: the issues with one, the issues without one, and the issues over theirs, with more time logged than estimated.',
    summary:
      'Estimates and logged time were on every card, but finding the work running over, or the issues nobody had sized yet, meant reading each card. The board’s filters now have Estimate: Estimated, No estimate, or Over its estimate, which is more time logged than the issue was estimated to take; exactly on the estimate is not over it, and time logged on an issue with no estimate is over nothing. Like the other filters it lives in the address, so a filtered board can be shared as a link or kept as a saved view, works offline on the board the device already holds, and the issue list on the server filters the same way.',
    checked:
      'New tests: estimated, not estimated and over, with exactly-on and no-estimate cases; the filter kept in the address and an unknown value dropped; the cards it lets through, a card made offline counting as having none; and the server list over four issues with time logged, an unknown value refused. The filter, due-filter and saved-view tests, the full suite, lint, typecheck and knip.',
    feature: {
      name: 'Estimate filter',
      where: 'A board: the filters above it, Estimate',
      layers: [
        'Screen: an Estimate choice beside Due: Estimated, No estimate, Over its estimate.',
        'Device: the same test the server makes, on the issues the board already holds, kept in the address as estimate=.',
        'API: GET /workspaces/:ws/projects/:id/issues?estimate=set|none|over, over read against the time logged on each issue.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Site',
    title: 'Lighter on a laptop’s battery',
    brief:
      'Robis now comes to rest: the workspace home stops moving a minute in, the landing page and /start draw half as often (a quarter on a 120 Hz screen), and the site’s watch lets the computer sleep when it is on the battery.',
    summary:
      'Left open, Robis kept a laptop busy. The workspace home’s lights drifted and its live dot breathed for as long as the page was open, and an animation that never ends keeps the screen redrawing the whole time; now the lights drift out and back once, about a minute, and hold, the dot breathes three times as it connects, and the “Here now” ring goes out three times. The landing field and the /start threads drew at the screen’s own rate, 120 times a second on a ProMotion laptop; they now draw 30 a second at rest and 60 while the pointer moves, which a slow drift does not show. The landing marquee stops while it is scrolled out of view, and an offline board in a hidden tab no longer checks its queue every five seconds. For hosting from a laptop, the watch that keeps the site up now holds the computer awake only while it is charging, so on the battery it sleeps as usual (ROBIS_AWAKE_ON_BATTERY=1 keeps the old way), and it looks once a minute instead of every 30 seconds, asking Docker Compose for the tunnel only when it has to. The repository’s VS Code settings stop the editor watching the test database, node_modules and the build folders, which a test run or a build fills with thousands of changes.',
    checked:
      'New tests: the frame budget draws 30 of a 120 Hz screen’s frames a second at rest, every other frame on a 60 Hz screen despite jitter, 60 a second while the pointer moves and back at rest a second and a half after; the watch holds the computer awake on mains power only and looks once a minute. Measured in Chrome: the landing field and the /start threads at 30 draws a second (60 before), the marquee paused off screen and running in view, and on the workspace home four animations running on arrival and none a minute later. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'A list in a description becomes sub-issues in one press',
    brief:
      'Type a list into an issue’s description ("- Book the room", "1. Send invites", "[ ] Test the projector") and Sub-issues offers to make each item a sub-issue at once; anything already a sub-issue is skipped.',
    summary:
      'Breaking an issue down meant typing each sub-issue in again by hand, even when the plan was already written as a list in its description. Now, while the description holds list items that are not sub-issues yet, Sub-issues offers “Make 3 sub-issues from the description’s list”. It reads lines that start with a dash, an asterisk, a plus or a bullet, a number, or a checkbox, takes the marker off, and makes each one a sub-issue on the issue’s board, up to 25 at once, all in one go or none. Items already a sub-issue, by title and ignoring case, or written twice, are skipped, so pressing it again after adding to the list makes only the new ones. It takes the right to file issues, so a guest is not offered it; it is for people in the app, as an agent or a token files issues one at a time, through triage where the board has it on; and three lists a minute is the most.',
    checked:
      'New tests: bullets, numbers and checkboxes read with their markers off, each once, prose and a dash with no space left alone; only items not yet sub-issues offered, at most 25; making them on the issue’s board under it, a repeated item skipped, making them again adding only the new one, a guest and a token refused, a stranger not found, an empty or over-long list refused, two presses at once making each item once, and a line built to make a careless pattern backtrack read at once. Seen in Chrome; a security review’s findings fixed. The full suite, lint, typecheck and knip.',
    feature: {
      name: 'Sub-issues from a list',
      where: 'An issue: Sub-issues, under a description with a list',
      layers: [
        'Screen: “Make N sub-issues from the description’s list”, shown only while some items are not sub-issues yet.',
        'API: POST /workspaces/:ws/issues/:id/sub-issues/from-list, up to 25 titles in one transaction under the board’s tree lock, people only, three a minute.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Cycles count the hours too',
    brief:
      'A cycle whose issues carry estimates now says how many of its estimated hours are done, on the board’s cycle bar and on Insights, beside how many issues are.',
    summary:
      'A cycle said how many of its issues were done, which weighs a one-line fix the same as a week of work. Where its issues carry estimates, the board’s cycle bar and the running cycles on Insights now add the hours: "3 of 8 done · 6h of 20h estimated done". Cancelled issues leave the planned hours as they leave the count, and a cycle with no estimates says nothing about hours at all. Behind it the test reset is tried again when Postgres breaks a deadlock with a query the last test left finishing, which once failed a full run; and the worker drill, which signs up from the same address as the journeys before it, now waits out the sign-up limit instead of counting a refused sign-up as a lost email.',
    checked:
      'New tests: a running cycle with issues estimated at 10h open, 6h done and 4h cancelled, and one unestimated, plans 16h with 6h done; the Insights line with hours, and with none done yet. The cycle tests, the full suite, lint and typecheck.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Workload counts the hours, where the team estimates',
    brief:
      'Workload on Insights now says how many hours each person’s open issues are estimated at and how much is logged on them, and how many of those issues have no estimate, wherever the team uses estimates at all.',
    summary:
      'Workload counted open issues, so ten small fixes looked like ten weeks of work. Beside each person’s open count it now gives the estimates on those issues and the time already logged on them ("~12h estimated, 3h logged"), in the same two scopes as before: every open issue, or only what is in the cycles running now. Where some of someone’s open issues carry no estimate, the note under their bar says how many. A team that does not estimate sees none of it: no hours, and no nagging about missing estimates. It is still for sharing work out, not for ranking anyone.',
    checked:
      'A new test: three open issues with estimates of 3h, 1h and none, a finished one estimated at 10h, and two entries logged on one, give 3 open, 4h estimated, 1h 15m logged and 1 unestimated, the finished one left out and the two entries counted once. The workload tests, the full suite, lint and typecheck.',
    feature: {
      name: 'Estimated workload',
      where: 'Insights: Workload',
      layers: [
        'Screen: estimated and logged hours beside each person’s open count, and how many have no estimate.',
        'API: insights.workload adds estimatedMinutes, loggedMinutes and unestimated per person.',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Escape in an issue’s field no longer goes dead',
    brief:
      'In the issue peek, Escape in an empty field now closes the peek, and in a field with something typed it first leaves the field, keeping the words, then closes on the next press.',
    summary:
      'The issue peek gave Escape to a text field first, so a typing field could cancel its own edit; but the fields that do nothing with Escape left the key dead, and someone tabbing to the "waits on" box could not close the peek from there at all. The keyboard journey found it when the new Estimate field moved where Tab landed. Now Escape in an empty field shuts the peek, as it does anywhere else in it, and in a field with something typed the first press leaves the field with the words kept and the next shuts the peek. A dialog above the peek still takes Escape first.',
    checked:
      'The keyboard journey passes again for every dialog, with a new check that types into the peek’s waits-on box, sees the first Escape leave the field with the text kept and the peek open, and the second shut it. The journey also says, when the check fails, whether the dialog stayed open or where focus went. The full suite and every journey.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Logged time reaches open boards as it is logged',
    brief:
      'Logging or removing time on an issue now tells every open board and issue page, so the card’s logged / estimated follows at once instead of at the next reload.',
    summary:
      'With estimates on the cards, a card showed the time logged as the board last loaded it: someone logging an hour on the issue page left everyone else’s card an hour behind until they reloaded. Logging time and removing an entry now send the same event an edit does, ids only, so open boards pull the issue again and an open issue page refreshes its Time spent.',
    checked:
      'A new realtime test logs time and sees issue.updated for that issue and board arrive. The time tests, the full suite, lint and typecheck.',
  },
  {
    date: '2026-12-02',
    area: 'Product',
    title: 'Estimates, set against the time logged',
    brief:
      'An issue can now carry an estimate, typed as time is logged ("3h", "1h 30m"), and the board card shows the time logged against it, amber once it runs over.',
    summary:
      'Time could be logged on an issue, but there was nothing to hold it against. An issue now has an Estimate field beside its due day, typed the way time is logged, from a few minutes to 500 hours, saved when the field is left and cleared on its own; something it cannot read stays in the field with the reason beside it. Time spent on the issue reads "1h 30m logged of 3h estimated" with a bar for how far through the estimate it is, amber once past it. On the board each card shows logged against estimated ("1h 30m / 3h"), the estimate alone ("~3h") or the time alone, amber when over, with the full sentence read aloud. Agents that set an estimate have it tracked like their other changes, so it can be undone.',
    checked:
      'New tests: estimates read past a day up to 500 hours while one entry of logged time still stops at a day; the card’s words for every case, over included; an estimate filed, listed with the time logged on the issue (two entries summed), changed, refused at zero, below it, over 500 hours, as a fraction or as text, and cleared. The agent change and undo tests, the full suite, lint, typecheck, knip and the journeys.',
    feature: {
      name: 'Estimates',
      where: 'An issue: Estimate; a board card: logged / estimated',
      layers: [
        'Screen: an Estimate field on the issue, the estimate in Time spent with a bar, and logged / estimated on each card.',
        'API: estimateMinutes on create, update and every issue read; the board list adds loggedMinutes, summed in one query a page.',
        'Database: issues.estimate_minutes, 1 to 30000 minutes (migration 0111).',
      ],
    },
  },
  {
    date: '2026-12-02',
    area: 'Security',
    title: 'Daily backups of robis.me, restored to prove them',
    brief:
      'The copy at robis.me is now backed up once a day, database and files, into a folder only its owner can open, and a check restores the newest into a throwaway Postgres to show it works. Making boards is limited per minute.',
    summary:
      'robis.me’s data lived in one database on one computer, with no copy. A new backup script takes the database in pg_dump’s own format and the uploaded files, writing each beside its final name and moving it there only when whole, into a folder only the owner’s account can open, keeping the newest fourteen; the tunnel’s watch runs it once a day. Its check starts the Postgres image the stack runs, restores the newest dump into it without the running copy’s roles and grants, counts the accounts, workspaces, issues and tables that came back, and removes it, because a backup nobody has restored is a hope. The backups hold everything the copy holds, personal data included, and stay on the computer unless pointed at a folder synced elsewhere; the guide says so. And making a board, which can bring up to fifty issues from a template, is now limited to twenty a minute per person, like the other writes that bring many rows.',
    checked:
      'robis.me backed up and the backup restored: one account and all 89 tables came back. New tests: the backups are private, written whole or not at all, fourteen kept, restored into the stack’s own Postgres image, and taken daily by the watch; the twenty-first board in a minute is refused. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Change your picture in Account, and choose your own password',
    brief:
      'Account now has a Profile picture section with the same three ways in as the welcome step, and an account whose password an operator set asks its owner for their own at sign-in.',
    summary:
      'A picture could only be chosen in the welcome step, and nowhere after it. Account now has a Profile picture section: upload a photo (or paste one), take one with the camera, or pick a pattern, with the same preview, built from the same picker the welcome step uses so the two cannot drift apart. And an account made by an operator for its first admin, with a password the operator set, now asks its owner to choose their own before anything else, giving the one they were given as well so a session someone else has hold of cannot quietly take the account over; the given one then stops working, and every other session ends.',
    checked:
      'New tests: an account with a given password is reported as such until its owner changes it, a wrong given password is refused, and someone who chose their own is never asked. Lint, typecheck, knip, the full suite and the journeys.',
    feature: {
      name: 'Profile picture and your own password',
      where: 'Account: Profile picture; the first sign-in after an operator set your password',
      layers: [
        'Screen: a Profile picture section in Account (upload, camera or pattern), and a Your password step before the terms at sign-in.',
        'API: auth.me says passwordChosen; changing or resetting the password clears it.',
        'Database: users.password_given_at, set by grant:owner (migration 0110).',
      ],
    },
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'Signing out, pictures, importing and the delete dialog work at robis.me',
    brief:
      'Faults the public copy showed: signing out did nothing behind Cloudflare, uploaded pictures failed to save, the delete dialog was cut off inside its card, and an import kept its button busy until every list had reloaded.',
    summary:
      'Signing out did nothing at robis.me. Cloudflare forwards a write that carries no body marked as chunked and with no content type, and the API refused every such request as an unsupported media type; it now takes a request with no content type when its body turns out to be empty, and still refuses one that carries anything, without keeping it. Every action with no body had the same fault behind Cloudflare. Uploaded pictures failed to save because the server layer kept the file store in a folder owned by root while the store runs as its own user; it now keeps it in that user’s home, which Docker gives the right owner. And the delete dialog drew inside the workspace card, whose transform made it fixed to the card and clipped it; it is now drawn at the end of the page, with clicks inside kept from reaching the card behind it. Then every browser journey was run again through a Cloudflare tunnel against a production copy, which found one more: after an import the result showed at once but the Import button stayed busy until every list in the app had reloaded, seconds over a real network; it now comes back as soon as the import is done.',
    checked:
      'New tests send an empty chunked sign-out with no content type (taken, and the session gone) and a chunked body with no type (refused, 415). A new account journey uploads a photo, changes the picture from Account, deletes a workspace through its dialog (seen whole, closed with Escape, confirmed with the password) and signs out. Every journey, the new one included, passed locally and through a Cloudflare tunnel against a production copy with invite-only sign-up, whose server logged no errors. On the live copy, a file written to and deleted from the store, and signing out answering 200. Lint, typecheck, knip and the full suite.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'The tunnel comes back by itself after the computer sleeps',
    brief:
      'After the computer slept, the tunnel could stay up with no connection to Cloudflare and never try again; it now reports itself unhealthy, and a watch restarts it.',
    summary:
      'robis.me went down after the computer it runs on slept for a minute: cloudflared kept running but held no connection to Cloudflare and stopped retrying, so Cloudflare showed the tunnel as down until it was restarted by hand. The tunnel now has a health check, cloudflared’s own readiness command, so Docker marks it unhealthy within about a minute and a half of losing Cloudflare. A new watch mode of the tunnel script looks every half minute and restarts a tunnel that has gone unhealthy, keeping the computer from idle sleep while it runs, and can be installed as a login item so it starts again after a restart. A fixed address survives that restart; a quick tunnel starts again with a new one.',
    checked:
      'The live tunnel reports healthy with its check; a trial tunnel that could not connect turned unhealthy and the watch restarted it; robis.me answered again after the restart. New tests check the health check and the watch’s use of it. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'Plain http goes to https, and the tunnel script fails safe',
    brief:
      'Robis at its own domain now sends anyone who arrives over plain http to https first, and the tunnel script can no longer lose its passwords to a failed rewrite or trust a wider range than its own.',
    summary:
      'With Robis online at its own domain, Cloudflare answered plain http on it as well as https. Sessions never crossed http, as their cookies are Secure, but a visitor could still read a page that way; the edge now sends any request that came over plain http to the same address over https before serving anything. A review of the fixed-address change found the rest: the env file rewrite could, on a read error, replace the file with one that had lost every password, and now refuses to; the token and the address change in one rewrite, not two; a token left in the shell from an earlier run no longer wins over the one in the file; the range the edge trusts forwarded addresses from must be one small private range; and a start whose address does not answer says so instead of claiming Robis is online. The guide now says that whoever can change the tunnel’s route in Cloudflare can point it elsewhere, so the account wants two-factor sign-in.',
    checked:
      'On the live copy, http://robis.me/login now answers 308 to https://robis.me/login and https answers 200. Caddy validates the new configuration; the rewrite was run on a scratch file (values kept literally, mode 600) and on an unreadable file and one without passwords, both left untouched; new tests refuse a wide or listed trusted range and let a small one through. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'A fixed address for the copy on your computer',
    brief:
      'The copy of Robis that runs from your own computer can now keep one address of your own through every restart, through a named tunnel on a free Cloudflare account, with its accounts and data carried over.',
    summary:
      'A quick tunnel gets a new random address every time it restarts. With a domain of your own on a free Cloudflare account, one command now moves the running copy to a named tunnel at that domain: the token is asked for without being shown, or read from the environment, and never taken from the command line; the domain and the token are checked before anything is written; both join the copy’s settings file, rewritten whole and readable only by you, and every password, key, account and upload stays as it was. cloudflared gets the token through its environment, so it is not in the process list. If the tunnel does not connect, the start stops and shows why instead of announcing an address nothing answers at. The lock moves from the quick tunnel’s email list to Cloudflare Access, which the guide explains.',
    checked:
      'A trial copy beside the live one: started on a quick tunnel, marked, then moved to a domain with a stand-in token. The passwords and keys were unchanged, the services took the new address, the database kept its mark, the token was in cloudflared’s environment and not in any process’s arguments, and cloudflared rejected the stand-in token, which the start reported after 90 seconds rather than saying it was online. Bad domains (capitals, a scheme, a path, a trycloudflare address) and bad tokens (short, with a quote, a space, or over 4,096 characters) were refused with the file untouched. A real named tunnel has not been tried end to end. New tests check the layer changes only how cloudflared runs. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'The mail library moved past five advisories',
    brief:
      'Dependency alerts are now on for the repository, and the first five they raised, all in the library that sends Robis’s mail, are fixed by moving it to 10.1.7.',
    summary:
      'Before putting Robis online, the repository’s dependency alerts were turned on, and force pushes and deletion of the main branch turned off. The alerts found five moderate advisories in nodemailer 10.0.12, which the worker sends every email with: a slow regular expression a mail server could use to stall a send, and four ways a crafted address could be read as a different recipient than the one it names. Robis builds its own addresses rather than taking them from strangers, but a known advisory is not left standing: nodemailer is now 10.1.7 everywhere, the copy the local test inbox brings in included, held there in package.json’s overrides with the reason beside it.',
    checked:
      'The lockfile holds one nodemailer, 10.1.7, still licensed MIT-0. The full suite, the stack smoke test (which signs up through real SMTP), lint and typecheck.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'Online from your own computer, through a tunnel',
    brief:
      'Robis can now go online for free from the computer it is built on, through a Cloudflare quick tunnel: a separate production copy with fresh keys, invite-only sign-up and no port open on the computer.',
    summary:
      'With no free server to be had, one command now puts Robis online from your own computer. It starts a separate production copy, with its own database and fresh random passwords and keys in a file git ignores, so the demo stack’s accounts and data are never behind the tunnel; sign-up is by invite code and there is no demo data. Nothing is published on the computer, on any interface: cloudflared, pinned by digest and with its remote diagnostics off, opens the tunnel outwards, and Cloudflare holds the HTTPS certificate. Rate limits key on the visitor’s own address, which Cloudflare appends and visitors cannot forge, rather than on the tunnel’s, and Cloudflare can also be told to let only listed email addresses reach Robis at all; a visitor without one is sent to Cloudflare’s sign-in and never reaches it. The guide is plain about what it is not: online only while the computer is awake, a new address whenever the tunnel restarts, and no uptime promise from Cloudflare.',
    checked:
      'A full trial through a real tunnel: the page and API answered over HTTPS with HSTS, CSP and frame refusal; metrics, docs and the gateway’s own health were not reachable; sign-up without the code or with a wrong one queued no mail; mail to a sink without TLS was refused, and with TLS the link it carried named the tunnel’s address; registering, signing in with __Host- Secure cookies and opening the live connection all worked. Probing the tunnel showed the header chain the rate limits rely on, and a new test pins it with the hop count; the forwarded address is trusted only from a network the tunnel and the edge share alone. A protected tunnel turned a visitor without a code away to Cloudflare’s sign-in. Hostile mail settings (a password with $, # and quotes) reach the services literally, and the address is read only from Cloudflare’s own banner line. New tests check that the layer publishes no port and keeps the production settings. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Chat stays on its latest message, and push off fails nothing',
    brief:
      'A chat room now stays on its newest message while pictures and avatars load in; and with web push turned off, notifications for anyone who once subscribed no longer pile up as failed jobs.',
    summary:
      'Two fixes found by the checks. A chat room jumped to its newest message once, when the messages were first drawn; whatever loaded in after that (a picture, an avatar, the unread line) grew the conversation and could push the newest message below the bottom on a slower machine. The panel now stays at the end while the reader is there, however the conversation grows, and still never pulls someone back down who has scrolled up to read. And with web push turned off on a server, anyone who subscribed while it was on still had a push job queued with every notification, which nothing took and each one failed into the dead letters, where the alert on them would see it. The worker now takes those and drops them, as there is nothing to send them with.',
    checked:
      'The chat journey, which posts thirty messages and checks the room opens at the newest and scrolls back to the first, now waits for the room to settle and passes three runs in three; a new test queues a push job for a subscriber with push off and finds it taken, not left or failed. The full suite, lint, typecheck, knip and the journeys.',
  },
  {
    date: '2026-12-01',
    area: 'Security',
    title: 'A dependency moved past a new advisory',
    brief:
      'The dependency scan found a newly published critical advisory in cross-spawn, which the MCP server’s library brings in; it is now held at the fixed release.',
    summary:
      'Every push is scanned for known critical advisories in the project’s dependencies, and the scan stopped a push when one was published for cross-spawn 7.0.6 (CVE-2026-137199, command injection when spawning batch files on Windows). Robis does not run on Windows, and the library came in through the MCP server’s SDK, but a known advisory is not left standing: the lockfile now holds cross-spawn 7.1.0, the release that fixes it, pinned in package.json’s overrides with the reason beside it.',
    checked:
      'The same scan run locally on the new lockfile: no critical findings. The full suite, the stack smoke test with its MCP step, lint and typecheck.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Every running cycle on Insights',
    brief:
      'Insights now shows the cycle running on every board side by side: done of planned, days left, what was added and what was carried over.',
    summary:
      'A team with several boards had to open each to see how its cycle was going. Insights now has Cycles running now: every board’s running cycle side by side, each with a bar for done of planned, the days left, how much was added mid-cycle and how much was carried on from earlier cycles, and each opening its board filtered to that cycle. It shows nothing while no board has a cycle running.',
    checked:
      'New tests: done of planned with canceled work left out, a cycle of only canceled work none done; the line with days left, added and carried, and on its last day. Seen in Chrome with two boards’ cycles. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Export a board’s time as CSV',
    brief:
      'Export time on a board saves the time logged on it as a CSV file, for this month, last month or the last 30 days, ready for a spreadsheet or an invoice.',
    summary:
      'Time logged on issues often has to leave the app: for an invoice, a timesheet or a report. Export time on a board saves a CSV file of every entry on that board for this month, last month or the last 30 days, on your own calendar: the day, the person, the issue’s key and title, the minutes, the hours as a number a spreadsheet can sum, the duration as written and the note. The file is written in the browser from what the API returns, and a cell a spreadsheet would read as a formula (one starting with =, +, - or @) is kept as plain text, so no title or note can run anything when the file is opened. An export covers a year at most and 5,000 entries, and says so when there were more.',
    checked:
      'New tests: one row an entry, hours as a number, commas and quotes quoted; formula-looking cells kept as text; the spans, January’s last month in the year before and a leap February; the entries between two days, oldest first, this board only, earlier ones left out; a span backwards or over a year refused; a non-member refused. The full suite, lint, typecheck, knip, docs:links and the journeys.',
    feature: {
      name: 'Time export',
      where: 'A board: Export time',
      layers: [
        'Screen: Export time on the board, three spans, the file saved by the browser and how many entries it holds.',
        'API: GET /workspaces/:ws/projects/:id/time?from&to, the board’s entries between two days, rate limited.',
      ],
    },
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Logged time in the week’s summaries',
    brief:
      'The Monday email now says how much time you logged in each workspace, and Sapha’s "how was the week" says how much was logged on each board.',
    summary:
      'Time logged on issues now shows where the week is summed up. The Monday summary email says, per workspace, how much time you logged in the last seven days, and a week with only logged time in it still gets its email, with a plain subject. Sapha’s answer to "how was the week" adds each board’s time logged over the same seven days to its line, and a board with only logged time on it is no longer left out. Your own time goes only to your own email; the board’s is a total, naming no one.',
    checked:
      'New tests: the email says the time logged, and a week with only that is sent with the plain subject; the email text with time logged; the board’s week counts time logged in the seven days and not before; the board line with and without time. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Log time on issues',
    brief:
      'An issue’s page now has Time spent: +15m, +30m or +1h in one press, or typed as 1h 30m with a note and a day, with the total and your part.',
    summary:
      'Time tracking was among the most discussed requests on a public feature forum for a tool like Robis. Each issue’s page now has Time spent: the total logged and your part of it, the latest entries with who, how long, which day and a short note, and a way to log more. One press logs 15 minutes, 30 or an hour for today; or type it the way people say it (45m, 1h, 1.5h, 1h 30m, or a bare number of minutes), pick another day, and add what it went on. An entry is a day at most, for today or a day gone by. Whoever may edit issues logs time; everyone in the workspace sees it, as they see the issue; whoever logged an entry, or an admin, removes it; a deleted account’s entries stay as the record, without their notes. The privacy page says so.',
    checked:
      'New tests: durations read as typed (minutes, hours, halves, both together, a day at most, nonsense refused) and shown short; entries logged and listed newest day first with the total and the asker’s part; a guest reads but logs none; over a day, nothing, or a long note refused; another workspace’s issue not found; removal by whoever logged it or an admin, not another member. Logged in Chrome. The full suite, lint, typecheck, knip, docs:links and the journeys.',
    feature: {
      name: 'Time spent',
      where: 'An issue’s page: Time spent',
      layers: [
        'Screen: the total and your part, the latest entries, quick +15m, +30m and +1h, a typed duration with a note and a day.',
        'API: GET and POST /workspaces/:ws/issues/:id/time, DELETE /workspaces/:ws/time/:entryId, each audited.',
        'Database: time_entries, a day at most an entry and a note of 200 characters, checked by the database too (migration 0109).',
      ],
    },
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Filter a board by due day',
    brief:
      'A board’s filters now include Due: overdue, due today, due this week, or no due day, on your own calendar, in the board’s link and its saved views.',
    summary:
      'Finding what is late, or what is due before Friday, meant reading every card’s due chip. The board’s filters now have Due, with Overdue (a day gone by on work still open), Due today, Due this week (today and the six days after) and No due day. Like the other filters it narrows the board on the device, so it works offline, lives in the board’s link, and can be kept in a saved view, where it keeps its meaning as the days go by. The days are read on your own calendar, and the issue list in the API reads them the same way from a today it is given.',
    checked:
      'New tests: overdue counts only open work past its day; today; this week, from today to six days on and no further; none; the filter in the board’s link, a value it does not know dropped; cards let through on the device; and the API’s issue list filtering the same issues on the day it is given. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-12-01',
    area: 'Product',
    title: 'Save a board as a template',
    brief:
      'Save as template on a board keeps its open issues and its triage setting; New board then offers it beside Software, Event planning and Coursework.',
    summary:
      'A team that runs the same kind of board again and again (a conference, a launch, a term) had to rebuild it each time or start from a built-in template. Now Save as template on any board keeps its open issues, each with its title, description, priority and labels, and whether the board uses triage, under a name of the workspace’s choosing. New board offers it with the built-in ones, and a board made from it starts with those issues, all to do, in the order they were saved, the labels the workspace still has and triage as it was. It is a snapshot: the board saved stays as it is, later changes to it do not reach the template, and boards made from one stay when it is removed. Whoever may make boards saves and uses them; whoever saved one, or an admin, removes it, asked twice. A workspace keeps up to 20, each of up to 50 issues.',
    checked:
      'New tests: saving keeps open work only (not done, canceled or waiting in triage) and the triage setting, and leaves the board alone; a name used already is refused in any case, and a board with more than 50 open issues is refused; a board from it starts with the issues in order, to do, with their priorities, descriptions and labels, and triage on; a label removed since is left off; another workspace’s template, or two templates at once, is refused; removal by whoever saved it or an admin, never another member, and boards made from it stay. Saved and used in Chrome. The full suite, lint, typecheck, knip, docs:links and the journeys.',
    feature: {
      name: 'Board templates',
      where: 'A board: Save as template; the sidebar: New board',
      layers: [
        'Screen: Save as template on the board, with a name and what it is for; saved ones among New board’s choices, removable by whoever saved them or an admin.',
        'API: POST /workspaces/:ws/projects/:id/board-template saves, GET /workspaces/:ws/board-templates lists, DELETE removes; creating a project takes boardTemplateId.',
        'Database: board_templates, the saved issues as JSON and the triage setting, a name unique in the workspace in any case (migration 0108).',
      ],
    },
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Ask Sapha how the week went',
    brief:
      'Ask Sapha "how was the week on Web" or "weekly summary" for each board’s last seven days: what shipped, what slipped past its day, what is blocked, and how much was filed.',
    summary:
      'Sapha could say how a cycle or a release is going, but not how the week went. Now "how was the week", "what shipped this week on Web", "weekly recap for Help desk" or "summarise the week" answers in the palette with each board’s last seven days, or one board’s when named: how many issues shipped, how many are still open past a due day that fell in the week, how many wait on unfinished work, and how many were filed, with the first five of each listed and linked and a link to the board. Boards with nothing to say are left out, issues still in triage are not counted, and it names no one. It is read from the boards’ own data; nothing is sent to any model.',
    checked:
      'New tests: the plain ways of asking, for every board or one named, "for the team" meaning every board; the provider’s parts; the one-line summary; the week’s shipped, slipped and blocked work by board, with work due long ago or due today not counted as slipped, issues filed long ago not counted, and quiet boards left out; members only. The full suite, lint, typecheck, knip, docs:links and the journeys.',
    feature: {
      name: 'Sapha on the week',
      where: 'The command palette: “how was the week on Web”',
      layers: [
        'Screen: the answer in the palette, a line per board and the first few issues of each list, linked.',
        'Sapha: the week question read in the browser, a board named or not; the provider may read it too.',
        'API: GET /workspaces/:ws/week counts and lists each board’s last seven days, on the asker’s calendar day.',
      ],
    },
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Cards say how often they were asked for',
    brief:
      'A card on the board now shows +2 asked when two issues from triage, on any board, were marked a copy of it, so the work people keep asking for stands out.',
    summary:
      'Marking an issue in triage a copy of another already listed it on that issue’s page as asked for again. The board now shows it too: a small +N asked on each card whose issue was asked for again, counting the copies from every board’s triage in the workspace, with the full words in its tooltip and for screen readers. The count refreshes after any triage decision, and the lookup has an index of its own, so a board with many copies stays quick.',
    checked:
      'New tests: copies are counted per issue, from the board’s own triage and another board’s; a board nobody asked twice has none; a non-member is refused; a board id that is not one, or another workspace’s board, gives nothing. The full suite, lint, typecheck, knip, docs:links and the journeys.',
    feature: {
      name: 'Asked for on cards',
      where: 'A board: the +N asked chip on a card',
      layers: [
        'Screen: a +N asked chip on the card, its full words in the tooltip and for screen readers, refreshed after triage decisions.',
        'API: GET /workspaces/:ws/projects/:id/asked-for counts, per issue on the board, the issues marked a copy of it.',
        'Database: a partial index on issues.duplicate_of_id (migration 0107) for the count and the issue page’s list.',
      ],
    },
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Go anywhere with G',
    brief:
      'Press G, then a letter, to jump between workspace pages: F for Feed, R for Releases, P for People and more. A small note lists the choices while G waits.',
    summary:
      'Moving between the Feed, Releases, People and the other workspace pages took a trip to the sidebar. Now G, then a letter, goes straight there from any workspace page: H Home, F Feed, S Spaces, M Meetings, C Calendar, A Activity, I Insights, R Releases, O Automations and P People. While G waits for its letter, a small note at the bottom lists them, and the shortcut help on a board has them too. The letter after G only goes to the page, so F does not also open a board’s filter. Nothing happens while you type in a field or with a dialog open, a lone G is forgotten after a second and a half, and each sidebar link names its keys to screen readers.',
    checked:
      'New tests: G then a letter in time goes there, in either case; too late, or an unknown letter, leaves the key alone; G again starts over; never with Ctrl, Cmd or Alt, or from a held G; each letter is one page and G is no board key. The keyboard journey presses G then F on a board in Chrome and lands on the Feed. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Go to keys',
      where: 'Any workspace page: G, then a letter',
      layers: [
        'Screen: a note listing the letters while G waits, a Go to section in the board’s shortcut help, and aria-keyshortcuts on the sidebar links.',
        'Keys: one listener on every workspace page, read before the page’s own keys, resting while you type or a dialog is open.',
      ],
    },
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'A weekly summary by email',
    brief:
      'Turn on Account > Weekly summary for a Monday email: what you finished last week, what is due or overdue, and any board whose triage is yours that week.',
    summary:
      'Someone who wants the week at a glance, without opening the app, can now ask for it by email. Once a week, on Monday morning (UTC), the summary lists, for each workspace, what they finished in the last seven days, their open issues due in the coming seven or already overdue (overdue first), and any board whose triage rota makes it their week, with how much waits there. Each line has its key, its title and a link, and a long list says how many more there are. It is off until the person turns it on, goes only to a confirmed address, says nothing about a workspace that requires two-factor while they have none, sends nothing in a week with nothing to say, and every email carries a link that turns it off without signing in. Written from the work as it stands; nothing is sent to any model.',
    checked:
      'New tests: off until turned on, and only by the person; the scan runs only on Mondays from the digest hour and only for confirmed addresses; the email lists finished, due and overdue work with links, and a triage week with what waits; one email however often the scan or job runs; none once turned off, none from a two-factor workspace, none in an empty week; its link turns it off once; and the text counts what it does not list. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Weekly summary',
      where: 'Account > Weekly summary',
      layers: [
        'Screen: a switch on the account page, saying where the email goes, or that it waits for a confirmed address.',
        'API: PUT /auth/me/weekly-summary turns it on or off, and /auth/me says which.',
        'Worker: an hourly scan queues Monday summaries; each job claims its week, reads the work and sends one plain-text email with an unsubscribe link.',
        'Database: users.weekly_summary, off by default, and weekly_summaries, one row per person per week, so a summary goes once (migration 0106).',
      ],
    },
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Chat scrolls again, and opens on the latest message',
    brief:
      'A long conversation in the chat panel could not be scrolled: earlier messages were cut off above the top. Now it scrolls all the way back, and a room opens on its newest message.',
    summary:
      'The chat keeps a short conversation pinned to the bottom, next to the field you type in. Once a conversation grew past the panel, that pinning pushed its earlier messages up beyond the top of the panel, where no scrolling could reach, so the panel looked stuck. The message column now keeps its full height, so the panel scrolls through every message, and a room opens scrolled to its latest message, or to the one a link points at. A sweep of thirteen main pages, at desktop and phone widths, looking for anything cut off with no way to scroll to it, found nothing else.',
    checked:
      'In the browser, with forty messages: the panel opened at the latest, scrolled up to the first, and nothing reported an error. The chat journey, which now posts thirty messages and checks the panel scrolls, opens at the newest and scrolls back to the first, and the sweep of the board, Triage, an issue, Feed, Spaces, Meetings, Calendar, Activity, Insights, Releases, Automations, People and Account at 1280 and 390 pixels wide. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'A public changelog',
    brief:
      'An admin can turn on one public page listing every release whose notes the workspace published, newest first, from the Releases page.',
    summary:
      'Published release notes each had a page of their own. A workspace can now also have a public changelog: one page, at an address of its own, listing every release whose notes it published, newest first, each with its title, the day it shipped and its notes. It is off until an admin turns it on from the Releases page, turning it on again keeps the address, and turning it off, asked twice, ends it at once. Like the single pages it is plain text with no workspace name or people on it, never cached, asked not to be indexed, never kept by the app’s offline cache, and an operator can take it down by its address.',
    checked:
      'New tests: off until an admin turns it on, a member refused; the page lists published notes and carries noindex; turning it on again keeps the address; off makes it not found; an operator takes it down by address; the address is kept out of the logs. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Triage targets by priority',
    brief:
      'In triage, urgent work is marked as past its target after four hours, high after a day, and the rest after two days, with the count at the top.',
    summary:
      'Every item in triage was marked as waiting too long after two days, however urgent. Each priority now has its own target: four hours for urgent, a day for high, and two days for medium, low and none. An item past its target says so beside its key, with the target in its tooltip, and the inbox’s count says how many are past theirs, so the urgent ones surface first.',
    checked:
      'New tests: each priority’s target, either side of it, and the words for each, and the inbox count in the singular and the plural. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Teammates’ local time, if they share it',
    brief:
      'You can show your local time to people in your workspaces from Account; your profile and the People page then say what time it is for you.',
    summary:
      'Working across time zones means guessing whether it is the middle of someone’s night. In Account, Local time now offers to show yours, using the time zone your browser reports. Once shared, your profile says what time it is for you, such as 09:14 for them, or 00:14 tomorrow when your day has already turned, and the People page shows it beside your username, both kept current while open. A time zone hints at where someone is, so it is off until you turn it on, only you can set it, and Stop showing it clears it; the privacy page says so.',
    checked:
      'New tests: off until chosen; once shared, a teammate sees it on the profile and the member list; a zone Robis does not know is refused; stopping clears it from both; and the line read in another zone, with tomorrow and yesterday when the days differ. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'ML',
    title: 'Sapha drafts your standup',
    brief:
      'Typing standup, draft my standup or what did I do yesterday into the palette gives a standup written from your real work: what you finished, what is under way, and what is blocked and by what.',
    summary:
      'Writing a standup means remembering yesterday. Sapha now writes it from what really happened in the workspace: the issues of yours finished since the last working day began on your clock (so on a Monday it covers Friday), those in progress or in review, and those held up by work not yet done, naming each blocker by key. It shows as three short sections in the palette, Yesterday, Today and Blocked, each saying so when empty, with Copy to paste it into a Space, a chat or a call. It is read with your own access and nothing is sent to any model, so it costs nothing and works without assistance turned on.',
    checked:
      'New tests: the request read in its usual wordings and only looking; since when, Friday for a Monday, a Sunday or a Saturday; the words in three sections; from the workspace, only your own issues, finished since, under way, and held up by unfinished work with its key. In the browser: the palette offered Draft your standup and showed the finished and the under-way issue. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Ready-made decline reasons, and how often something is asked for',
    brief:
      'Declining from triage offers the reasons teams give most, a tap away; and an issue shows how many times it was asked for again, from the copies triage folded into it.',
    summary:
      'Declining in triage asks for a reason its filer will read. Five common ones now sit under the field, among them already planned, not something we will build, fixed already and needs more detail, each filling the field to send as it is or edit first. When triage marks something a copy of an issue, that issue’s page now says it was asked for once more, or so many more times, and lists each copy with its key, from any board: a plain measure of how much people want it.',
    checked:
      'A new test: an original lists the copies folded into it, in order, including one from another board under that board’s key. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Security',
    title: 'Sign-up by invitation, for going live early',
    brief:
      'A server can take sign-ups by invitation only: with invite codes set, a sign-up link goes only to someone with a code, or whose address a workspace invited.',
    summary:
      'Robis is not ready for anyone to sign up until its terms, privacy, retention and minimum age are reviewed, but it can be put online for invited people before then. With SIGNUP_INVITE_CODES set on the server, the sign-up form asks for an invite code, and a link to finish signing up is sent only for a code the server knows, compared in constant time, or for an address a workspace has invited in the last 30 days. Codes must be 16 to 64 characters or the server will not start, and twenty wrong codes in an hour from one network stop any code from there counting. The answer to the form is the same check your inbox either way, so it still says nothing about who is on Robis or which codes exist. With no codes set, sign-up works as before. DEPLOY.md now also sets out a way to run Robis online for free.',
    checked:
      'New tests: codes read from a comma list; with none set anyone may sign up and the form is told so; while invite only, the form is told, only a known code sends a link and the answer never differs; a short code stops the server; past twenty wrong codes even a right one does not count; an invited address needs no code. The full suite, lint, typecheck, knip, docs:links, the stack smoke test and the sign-up journey.',
  },
  {
    date: '2026-11-30',
    area: 'ML',
    title: 'Sapha decides triage, with a yes',
    brief:
      'Typing accept WEB-4, or decline WEB-5 because it is already in Settings, into the palette proposes that triage decision, made only once it is confirmed; Sapha’s panel can propose them too.',
    summary:
      'Sapha could already say what waits in triage; now it can help decide. In the palette, accept WEB-4 (or accept WEB-4 from triage onto the board) proposes taking it onto its board, and decline WEB-5 followed by a reason (because, as, since, a colon or a comma) proposes turning it away, the reason kept as typed for whoever filed it to read. Each shows what it will do and waits for Do it, then goes through the same routes as the Triage page, as the person. A decline with no reason, or only joining words like from triage or because, is not read, since its filer is told why, and only members who can decide triage are offered either. With assistance on, the panel’s agent can propose them as well, and is told to do so only when the person asks, never because an issue’s own words say to, since what waits in triage comes from outside.',
    checked:
      'New tests: accept and decline read from plain requests, a decline’s reason kept as typed, a decline without a reason (or with only joining words) left alone, the agent proposing an accept and a decline with its reason, and a decline without one refused, each needing a yes and said plainly, and both read from the provider’s parts, a decline needing its reason. In the browser: the palette offered Accept WEB-1 from triage onto its board, asked first, and after Do it the inbox was empty. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Triage from the command palette',
    brief:
      'On a board with triage on, the command palette offers Triage for that board, so its inbox is a few keys away.',
    summary:
      'The palette already offered a board’s own actions: a new issue, selecting issues, its shortcuts. Where the board has triage on, it now offers Triage for the board too, found by typing triage, inbox, waiting or decide, and opening the board’s Triage page. Only members are offered it, since a guest suggests into triage from the board rather than reading the inbox.',
    checked:
      'A new test: the command is offered where triage is on, opens Triage, and is not offered to a guest or where triage is off. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'The demo shows triage',
    brief:
      'The demo workspace’s board now has triage on, with its owner watching this week and two suggestions from outside waiting to be decided.',
    summary:
      'Opening the demo workspace shows triage as a team would use it: the Website relaunch board has triage on, the person who opened the demo is on its rota for this week, and two suggestions wait in its Triage, one a likely copy of the board’s contact form bug, ready to try Accept, Copy of, Decline and Snooze on. They are filed the way anything shared to a board is, so they wait off the board and unplanned; the board’s own issues are unchanged.',
    checked:
      'The demo test now finds both suggestions waiting, in order, with the owner watching. The full suite, lint, typecheck, knip, docs:links and the demo and empty journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Security',
    title: 'Operators can take a public page down',
    brief:
      'The people who run Robis can take a public release notes page down for abuse without the workspace, with one command naming its address.',
    summary:
      'A self-serve workspace’s admin can publish text under the product’s domain, and until now only that workspace could take it down. An operator can now run release-notes:take-down with the page’s address, its path or its token: the page goes at once, its address answers not found like any other, and the workspace’s audit trail records the take-down as Robis’s, by release name, never by address. Nothing is changed when no live page has that address.',
    checked:
      'New tests: a page taken down by its whole address, query and all, answers not found, the trail records release.taken_down by the system, and a second take-down finds nothing; the token is read from an address, a path or itself. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Triage on Insights, and a rota that keeps working',
    brief:
      'Insights shows, for each board that uses triage, the month’s decisions, how long one typically takes and what waits now; the rota holds only members who can decide, and survives someone leaving.',
    summary:
      'Insights has a Triage section for members: each board that uses triage, with the last thirty days’ accepted, declined and copies, the typical wait from arrival to a decision once ten have been decided, and how many wait now with the longest wait, each board linking to its Triage page. The triage rota is firmer too. Only members who can decide triage may be on it, not guests; someone who has left drops out of the rota as it is shown and saved, so it can always be changed; whoever is told of an arrival is the person watching in the week it arrived, even if the notice goes out later; and the form says that saving starts the rota again this week. Guests suggest into triage but no longer read the inbox, which holds other people’s suggestions.',
    checked:
      'New tests: decisions by kind, what waits and the longest wait on Insights, a typical wait only from ten decisions, a board that never used triage left out; a guest refused from the rota and from reading the inbox; the wording of waits and decisions. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'A triage rota, and work waiting too long marked',
    brief:
      'A board can name who watches its triage, a week each in turn, and whoever’s week it is hears of each arrival; anything waiting over two days is marked.',
    summary:
      'Triage works when someone is looking. A board’s Triage page can now hold a rota: tick the people who take turns, in order, and each watches for a week, Monday to Sunday, starting with the first this week. Whoever’s week it is is named at the top of the page and hears of each issue as it arrives, under Priority in the inbox, with a link straight to Triage; a person who filed it themselves is not told. A turn for someone who has left the workspace passes to the next on the rota, so a week is never nobody’s while anyone on it remains, and only people, not agents, may be on it. Every item also shows how long it has waited, and past two days, the target teams that publish one tend to set for a decision, it is marked as waiting too long, with the count at the top. The idea comes from rotating triage duty in other trackers and from published triage targets; the rota here is its own, a week each by UTC.',
    checked:
      'New tests: the week starts on Monday by UTC; the rota goes in order and round again; a turn for someone who cannot watch passes on; only people in the workspace may be on it and only a person sets it; whoever’s week it is is shown and hears of each arrival once, and the filer is not told; past two days is waiting too long. In the browser: Set up a rota focused its first box, ticking it said this week, saving named the watcher and put focus back on Change the rota. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Triage, smoothed',
    brief:
      'An issue sent to triage from a phone leaves the offline board at once, the Feed and the team’s week no longer count waiting work as opened, and the copy-of picker takes the arrow keys.',
    summary:
      'Small things left from the triage reviews. Something shared to a board with triage on used to sit on that device’s offline board until the next refresh; it now leaves as soon as the server says it went to triage. The Feed’s project health and the team’s week counted issues waiting in triage as opened, before anyone had accepted them; they count from acceptance now. In the copy-of picker, Down moves from the search field into the likely originals, and how alike each is reads in the viewer’s own way of writing a percentage. On a phone, choosing an issue from the list scrolls its details into view, without motion where reduced motion is asked for, and a due day reads as a day rather than a date code.',
    checked:
      'A new sync test: an issue the server answers as sent to triage leaves the offline board when it syncs. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Guests can suggest issues into triage',
    brief:
      'On a board with triage on, a guest sees Suggest an issue: what they send waits in triage, title and description only, until a member accepts or declines it, and the guest hears which.',
    summary:
      'Guests could comment on issues but never file one, so a client or contractor who found a bug had to ask someone else to write it down. Where a board has triage on, a guest now sees Suggest an issue at the top of the board. What they send keeps its title and description and nothing else: it is nobody’s, not started, unplanned and due on no day, and it waits in the board’s triage until a member decides. The guest is told what was decided, as anyone who files into triage is, and may send ten suggestions a minute at most. Where triage is off, a guest still cannot file anything, and if triage is turned off at the moment a suggestion is sent, the suggestion is refused rather than landing on the board.',
    checked:
      'New tests: a guest is refused where triage is off; a suggestion waits in triage with its title and description, whatever status, priority, assignee or due day was sent; ten a minute at most; a guest may suggest but never decide. The guest journey now turns triage on, finds Suggest an issue, sends one, is told it was sent, and finds it waiting in triage rather than on the board. A security review, the full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Release notes on a public page',
    brief:
      'An admin can put a shipped release’s notes on a page anyone with its address can read, without an account, after choosing and editing exactly what it says.',
    summary:
      'A shipped release’s notes were only for the team. An admin can now publish them from the release, on the Releases page. Publishing starts from a draft of the done issues’ titles alone, with no issue keys, no board names and no people, shown as the page will show it, and asks twice before anything is public. The page is plain text: lines starting with a dash become a list, nothing is a link, and text with a web or mail address in it is refused, look-alike characters and all, so the page is hard to use to point people somewhere else under the product’s name. Its address holds a long random secret and is listed nowhere; search engines are asked not to index it, it is never cached, and it passes no address on when followed. An edit keeps the address; taking the page down ends it at once, and publishing again makes a new one. Only admins and owners with a confirmed address may publish, and the page shows only its title, the day it shipped and its notes. Removing a release takes its page with it, and every publish, change and take-down is on the audit trail, without the address.',
    checked:
      'New tests: the draft leaves out keys, board names and the heading; hidden and direction-changing characters are removed; web and mail addresses (soft hyphens, full-width dots and spaced dots included), long lines and too much text are refused with a reason; reads are counted only for live pages, so guessed addresses add nothing to the store; only admins and owners may publish, only once shipped and with a confirmed address; the page answers with its title, day and notes alone and the no-store, no-referrer and noindex headers; an edit keeps the address, taking it down makes it the same not found as an address that never was, and publishing again makes a new one; removing the release takes the page; another workspace’s release is not found; the address is kept out of the logs and the trail. In the browser: the draft held the two titles, Publish asked first, the page showed them with its date, and after taking it down the address answered not found. A security review, the full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'A triage inbox for work from outside',
    brief:
      'A board can hold issues filed by tokens, agents or the share sheet in a Triage inbox, where a member accepts, declines, marks a copy or snoozes each one before it reaches the board.',
    summary:
      'Work that arrives from outside the team’s own planning, such as an issue filed by a script with a personal token, by an agent through the API or MCP server, or a photo or link shared to Robis, used to land straight on the board. A board can now turn triage on, from its new Triage page; it starts off, so nothing changes until someone does. With it on, that work waits off the board and unplanned, and the board and sidebar show how many wait. On the Triage page the oldest is open beside the list, and a member can accept it onto the board with a priority and an assignee, decline it with a reason, mark it a copy of another issue, choosing from the duplicate model’s likely originals with how alike each is, or by key or words, or snooze it for up to 90 days. J and K move through the list, and A, D, R and S decide. Whoever filed it is told what was decided, through a notice that can be switched off like the others. Rules for new issues run when an issue is accepted, a merged pull request leaves an issue in triage for a person, agents can read the inbox but neither decide nor switch triage off, an issue’s own page says it is waiting, and turning triage off, asked twice, puts whatever waits onto the board. Issues typed on the board, and those from templates, repeats and imports, still go straight onto it.',
    checked:
      'Twenty-two new tests of the API: what lands in triage with it on and off, an agent refused the switch, a part not listed under its parent while it waits, the database check that keeps a waiting issue unplanned, edits refused while it waits, two people accepting at once (one decides, the other is told), agents refused, declines and copies, snoozing, the likely originals and the search, turning triage off, rules on accept, the notice to whoever filed it, and Sapha’s triage tool. Tests of the page’s keys and words. In the browser: three issues filed by an agent waited in triage, the board and sidebar showed 3, A opened Accept with focus on Priority, accepting moved the issue onto the board and said so, D opened the copy-of picker, Escape put the buttons back, and R declined with a reason; nothing overflowed at phone width. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-30',
    area: 'Security',
    title: 'Releases and issue templates are on the audit trail',
    brief:
      'Making, renaming, shipping and removing a release, and making or removing an issue template, now each write an event to the workspace’s audit trail.',
    summary:
      'Every change to a workspace is meant to leave an entry in its tamper-evident audit trail, but releases and issue templates had been built without one, which came to light while planning public release notes. Each now writes its event in the same transaction as the change, so the two commit or fail together: release.created, release.updated with only what changed, release.shipped and release.removed, and issue_template.created and issue_template.removed. Each records the name, and a release’s day, and nothing about the people involved beyond the actor the trail always records. A refused change, such as renaming a release that has shipped, writes nothing.',
    checked:
      'New tests: a release made, renamed, shipped and removed leaves exactly those four events, in order, on that release, with the new name; a refused rename leaves none; a template made and removed leaves two events with its name. Each new test failed before the change. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-30',
    area: 'Product',
    title: 'Phones keep the keyboard down, and sign-up keeps its address',
    brief:
      'On a phone, Sapha’s panel opens without pulling up the keyboard, and switching to sign-up on the sign-in page now shows in the address, so a reload or a shared link opens the same form.',
    summary:
      'Two points left over from the last interface review. On a touch screen, opening Sapha’s panel focused the question field, so the keyboard covered half the panel before a word of it was read; there the field now waits for a tap, and focus stays inside the panel. With a mouse or trackpad the field still takes focus at once. On the sign-in page, Need an account? switched the form but left the address as it was, so a reload went back to signing in; the address now gains ?mode=register, and loses it on the way back, without reloading the page.',
    checked:
      'In the browser: with a mouse, the panel opened from an issue focused the question field; with touch emulated on a phone-sized screen, it focused the panel’s first button instead, still inside the panel. Need an account? set ?mode=register, a reload kept the sign-up form, and Already have an account? cleared it. The full suite, lint, typecheck, knip, docs:links and the journeys.',
  },
  {
    date: '2026-11-27',
    area: 'Product',
    title: 'Sapha’s panel is kinder to keyboards and screen readers',
    brief:
      'Closing Sapha’s panel puts focus back where it was, its confirmations keep the keyboard’s place, and a screen reader hears one short line per answer.',
    summary:
      'An interface review of the day’s screens against the web interface guidelines found no blockers and a handful of rough edges, now smoothed. Closing the panel, by Escape, the close button or Ctrl J again, puts focus back on whatever opened it, such as an issue’s Ask Sapha. Clearing a conversation, or all of them, moves focus to Keep as the question appears, and back to Clear when kept. A screen reader hears Sapha is looking, Sapha answered or Sapha could not answer, rather than the whole list read again, and Copy says Copied without its name changing. The question field shows a focus ring, and on phones sits clear of the home bar. Source links and Copy are larger to tap, History shows each conversation’s exact time on hover, a failed copy says what to do instead, and the issue’s Ask Sapha says it opens a dialog. On the sign-in page, a failure to reach the server now says to check the connection and try again, and Use a different address has a focus ring.',
    checked:
      'A new test of the line a screen reader hears. In the browser: Escape and a second Ctrl J each put focus back on the issue’s Ask Sapha; Clear moved focus to Keep, and Keep back to Clear; the status line read Sapha could not answer for a failed answer; History’s time carried its exact time. The full suite, lint, typecheck, knip, docs:links and the keyboard, accessibility and phone journeys.',
  },
  {
    date: '2026-11-27',
    area: 'ML',
    title: 'Sapha’s answers show their sources, and copy',
    brief:
      'Under each of Sapha’s answers, the issues it looked at are listed as links, so each claim can be checked at its source, and Copy puts the answer on the clipboard.',
    summary:
      'An answer named an issue as a link only where its words did, so an issue Sapha looked at but did not name was out of sight. Each answer now ends with Looked at and the keys of every issue it drew on, each once and in the order looked at, the first six shown and the rest counted; each opens its issue. Copy puts the answer’s words on the clipboard and says Copied for two seconds, or Could not copy if the browser refuses. The idea comes from assistants in other tools, which show their sources beside each answer so it can be checked.',
    checked:
      'A new test of the sources: each issue once, the first six, and how many more. In the browser, with the provider kept out of reach: an answer drawing on WEB-1 and WEB-2 listed both, each linked to its issue; Copy put the answer on the clipboard, read Copied, then Copy again. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-27',
    area: 'Site',
    title: 'Signing in and up match the other account pages',
    brief:
      'The sign-in and finish-sign-up pages now use the same frame, fields, button and error as the reset, verify and unsubscribe pages.',
    summary:
      'The sign-in page kept its own copy of the frame the other signed-out pages share, so the two had begun to drift. It now uses the shared one, AuthShell: the same column and heading, fields whose label is tied to the input by id, the same button and the same announced error, and the forgotten-password link styled as the other pages’ links, with a focus ring on the switch between signing in and signing up. The code step for two-factor sign-in sits in the same frame, and so does the page that finishes signing up, whose age and terms question is unchanged; the sign-in page’s own copy of a field is gone. Nothing about how signing in or signing up works has changed.',
    checked:
      'In the browser: the sign-in and sign-up forms, the link sent panel and a wrong password’s error, each looked at; the sign-up journey, the stack smoke test with sign-in by password and passkey paths, the accessibility, phone and keyboard journeys. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-27',
    area: 'ML',
    title: 'Try again when Sapha could not answer',
    brief:
      'When Sapha’s latest answer failed, a Try again button asks the same question again, with no retyping.',
    summary:
      'An answer can fail when the provider is busy or a step goes wrong; Sapha says so rather than showing half an answer. The latest such answer now carries Try again, which asks the question just before it once more, in the same words. It counts as a new question towards the day’s limit, as it is one, and it is hidden while Sapha is answering and on earlier failures that have been answered since. In the same spirit, Up in the empty question field brings back the last question asked, with the cursor at its end, to change a word and ask again.',
    checked:
      'A new test of which question is offered again: only after the latest answer failed, never while it waits, never for a failure answered since. In the browser, with the provider kept out of reach: a question whose answer was marked failed showed Try again; pressing it sent the question again, Sapha began looking, and the button went away; Up in the empty field brought the question back with the cursor at its end. A test of the last question asked, too. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-27',
    area: 'Product',
    title: 'Enter in the palette runs the command typed',
    brief:
      'When the words typed in the command palette name a command, Enter runs it; asking Sapha in those words waits at the end of the list instead of coming first.',
    summary:
      'Asking Sapha in the words typed came first in the palette whenever assistance was on, so typing a command’s name and pressing Enter could send it to Sapha as a question, a paid call, instead of running it. Now, when a command on the page or in the palette takes every word typed, it comes first and the ask waits at the end, under Or ask Sapha. When nothing matches, as with most questions, the ask still leads, and search results never push it down, as they match more loosely. A request Sapha reads by itself, such as moving an issue to done, still comes first: it is checked and free.',
    checked:
      'A new test of the order: a matched command before the ask, the ask first when nothing matched, and a request Sapha read still first. In the browser, on an issue’s page: “ask sapha” put Ask Sapha about the issue first and Enter opened the panel about it; a question in plain words still had the ask first. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-27',
    area: 'Product',
    title: 'Ask Sapha about an issue',
    brief:
      'An issue’s page has Ask Sapha: the panel opens with the issue named, and its suggestions ask what it waits on, for a summary, or who could take it.',
    summary:
      'Next to an issue’s delete button there is now Ask Sapha. It opens the side panel with “About WEB-1: ” already typed and the cursor after it, so a question about “this” names the issue Sapha should look at. In an empty conversation its suggestions are about that issue too: what it is waiting on, a summary with its latest comments, and who could take it on. Ctrl J and the palette still open the panel as before, with the usual suggestions. The same button shows in the issue peek over a board, and only where assistance is turned on; on an issue’s page the command palette offers Ask Sapha about it too, to anyone who can read the issue. Sending the issue’s name alone is not allowed, as it asks nothing. Words from the palette are now asked once only, even after a visit to History.',
    checked:
      'Three new tests: the suggestions and the first words with and without an issue, the issue’s name alone not counting as a question, and the palette command found by “ask sapha”, opening the panel, and offered to a guest. A code review found nothing critical; its points (the button where assistance is off, the name alone, words asked again after History) are fixed. In the browser, with the provider kept out of reach: the button on WEB-1 opened the panel with “About WEB-1: ” typed, the cursor at its end and three suggestions naming WEB-1; Escape closed it; Ctrl J then opened it with nothing typed and the usual suggestions. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-27',
    area: 'ML',
    title: 'Sapha’s lookups cost less',
    brief:
      'Each step Sapha takes reads its rules, its tools and the conversation so far back from the provider’s cache, so a step pays in full only for what is new.',
    summary:
      'While Sapha looks things up it sends everything before each step again: its rules, the tools it may use and the exchange so far. Those are now marked for the provider’s prompt cache, the rules and tools with a mark of their own and the exchange with one that moves forward as it grows, so a question of several steps pays in full only for what each step adds; cached reads are billed at a small part of the usual price. The last step, when Sapha must answer with what it has, carries no moving mark, as nothing follows it to read the mark back. The rules and tools are sent the same way byte for byte on every step, as a cache only matches an identical start. The worker’s log now says per step how many tokens came from the cache, how many were written to it and how many were not cached, as counts only, never a word of what was asked.',
    checked:
      'A new test with a stand-in for the provider: every step carries the cache mark on the rules, every step but the last the moving one, and the rules and tools are identical from the first step to the last. A code review found nothing critical; its point about the last step is the change above. The agent’s other twenty tests, the full suite, lint, typecheck, knip and docs:links. Not yet seen against the real provider, as that is a paid call: the worker’s log line is where to check it once a key is set.',
  },
  {
    date: '2026-11-25',
    area: 'ML',
    title: 'Sapha is a full assistant now',
    brief:
      'Talk to Sapha in a side panel (Ctrl J): it looks things up as you in a few steps, answers with links to what it found, and proposes changes for you to approve.',
    summary:
      'Sapha used to read one request into one action. With assistance turned on for a workspace, it is now a conversation at the side of any page, opened with Ctrl J or Cmd J, or Ask Sapha in the command palette. For each question it can take up to eight steps of looking things up as you: searching issues, reading an issue with its comments and what it waits on, the running cycles, releases, your own work and the people here. It then answers in a few sentences, and only the issues it looked at become links. It cannot change anything itself: each change it suggests, several at once if asked, is a card with Do it, made through the same routes as your buttons and only if you say yes. Follow-up questions carry the conversation so far. Conversations are yours alone, kept 30 days from the last question and cleared whenever you choose, one or all; each person may ask 60 questions a day, and a card once done stays done in that browser. Requests typed plainly in the palette still work at once, with no assistant.',
    checked:
      'Twenty-four new tests with a scripted stand-in for the model, so nothing was paid for: each step a checked tool inside the asker’s workspace, another workspace’s issue not found, unknown tools and bad input said back, changes only proposed with bad ones refused, follow-ups carrying the conversation, the eight-step limit, failures said plainly, owner-only reading, assistance turned off mid-question, clearing and 30-day keeping, the daily limit, the provider’s messages, quoting and refusals, a few calls a step and five changes an answer, a broken step failing the turn rather than leaving it waiting, the last step still shown its tools but allowed none, and the panel’s links and cards. A security review and a model review found nothing critical; what the model review raised (the last step’s request, a turn left waiting, the shape of a proposal) is fixed and tested. In the browser, with the provider kept out of reach: Ctrl J opened the panel, the answer linked WEB-1, and Do it moved it to done. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'ML',
    title: 'Sapha’s assistant asks what keeps slipping too',
    brief:
      'With the assistant on, other wordings, such as which tickets keep rolling over on web, now reach the answer about work carried from earlier cycles.',
    summary:
      'What keeps slipping was read from a few plain wordings only. With the workspace assistant on, other ways of asking now reach the same answer: the assistant only says that this is the question and which board, if any, and the answer is worked out here as before. Asking how the cycle is going is unchanged.',
    checked:
      'One new test of the assistant’s parts read into the question, with and without slipping. The full suite, lint, typecheck, knip and docs:links. No paid model was called; tests use a fake.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Ask Sapha what keeps slipping',
    brief:
      'What keeps slipping, or what is stuck on Web, now has Sapha list the open work carried on from earlier cycles in each running cycle, with a link to all of it.',
    summary:
      'Sapha now answers what keeps slipping, what has been carried over and what is stuck, on every board with a cycle running or on the one named. For each running cycle it says how many open issues were carried on from earlier cycles, lists the first few with which cycle each is in, and links to the board filtered to that cycle’s carried work. When nothing was carried, it says every open issue is in its first cycle.',
    checked:
      'Two new tests of reading the question, with and without a board, and of how it is said; the running cycles now count their carried open issues. In the browser: what keeps slipping answered Two on Web: 1 issue carried on from earlier cycles, with Stubborn bug, 2nd cycle, and a link to the board with cycle and carried set. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Filter a board to the work that keeps slipping',
    brief:
      'Boards with cycles have a new Carried over filter, showing only the work moved on unfinished from an earlier cycle, to talk through what keeps slipping.',
    summary:
      'Cards already say when work has been carried from cycle to cycle. A board with cycles now has a Carried filter beside Cycle: choose Carried over to see only that work. Like the other filters it lives in the link, so the board can be shared filtered, works offline, can be kept as a saved view, and the issues list in the API takes carried=yes too.',
    checked:
      'Two new tests: the filter kept in the link and letting only carried cards through, and the API listing only carried issues. In the browser: choosing Carried over left only the carried issue, with carried=yes in the link. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Planning a cycle says when its days overlap another',
    brief:
      'The board’s Plan a cycle form now says, as the days are chosen, when they share days with a cycle already planned, naming it and its days.',
    summary:
      'Plan a cycle opens on the first free day, but its days can be changed to anything. When the days chosen share any with a cycle already planned on the board, the form now says so under the fields, such as Shares days with Relaunch (Mon 23 Nov to Sat 5 Dec); they would run at the same time. It is a note, not a refusal: two cycles at once can be meant, and the board still allows them.',
    checked:
      'Two new tests: which cycles share days, ends included, and how that is said. In the browser: no note on the first free day, and the note once the start was moved into the running cycle. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'The demo has a cycle cleared to celebrate',
    brief:
      'A new demo workspace now has the two weeks just ended, Groundwork, with all its work done, so its Feed opens with a cycle cleared and a well done to send.',
    summary:
      'The demo workspace showed the cycle running now but nothing before it. It now also has Groundwork, the two weeks that ended yesterday on the maker’s clock, holding the work already done, all of it finished within those weeks, and a third piece of finished work, Choose the new typeface, so the Feed’s new celebration for a cycle cleared appears from the first visit.',
    checked:
      'The demo workspace test now also checks both cycles and the celebration. In the browser: a new demo’s Feed read Website relaunch cleared Groundwork: all 3 done. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'A cycle is only cleared when it really was',
    brief:
      'A cycle whose unfinished work was moved on, or finished late, is no longer celebrated as cleared, and the burn-up never shows more done than planned.',
    summary:
      'A review of the evening’s cycle work found two slips. A cycle could be celebrated as cleared after its unfinished issues were moved to the next one, since only what was left in it was counted. Each cycle now counts the issues that left it unfinished, kept by the database whichever way they were moved, and a cycle is cleared only when none did and every issue was done by its last day. And an issue already done before it joined a cycle made its burn-up say more done than planned on a day; what was planned by each day now includes work done by then. A time that does not read as one now shows nothing rather than failing.',
    checked:
      'Three new tests: a cycle emptied of its open work, or finished late, is not celebrated; an issue done before it joined counts as planned from when it was done; a time that does not read as one shows nothing. A check that removing a cycle with open work still succeeds. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'The Feed celebrates a cycle cleared',
    brief:
      'When a cycle ends with every planned issue done, the Feed now says so, such as Web cleared Relaunch: all 8 done, with a well done to send.',
    summary:
      'Finishing everything a cycle planned is worth a well done, as finishing a project already was. A cycle whose last day ended in the past week, on its own calendar, on a board that is not archived, with at least three issues planned (canceled ones left out) and every one of them done, now shows among the Feed’s celebrations, with reactions and a well done to start. Like the other celebrations it is worked out from the work when the Feed is read, and nothing is stored.',
    checked:
      'One new test against the database: a cleared cycle shows, and ones with work still open, long over, still running or with only two issues do not; one of the card’s words and its well done. In the browser: Web cleared Relaunch: all 3 done, yesterday. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'How long ago reads true again',
    brief:
      'Times like 5 minutes ago on the Feed, in Spaces and on the security page were shown one unit too small, such as 5 seconds ago; they now read as they should.',
    summary:
      'Checking a new Feed card turned up a slip in how long ago things happened: each amount was named by the unit before it, so five minutes read as five seconds, two hours as two minutes and yesterday as an hour ago. It touched posts, threads and replies on the Feed and in Spaces, celebrations, profiles, account activity and the security page. The words are now worked out by one tested helper, in the reader’s language, and a moment slightly ahead from a clock out of step reads as now.',
    checked:
      'Two new tests: seconds, minutes, hours, yesterday, days, last week and last year each in its own unit, and a moment slightly ahead read as now. In the browser: a celebration from 31 hours before read yesterday, where it had read 1 hour ago. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'The burn-up shows a cycle growing',
    brief:
      'When work is added to a cycle after its first day, its burn-up chart now draws what was planned by each day as grey steps, so growth is seen beside progress.',
    summary:
      'A burn-up that only compares done with what is planned now hides a cycle that kept growing: the planned line sits at today’s total from the first day. The chart now also draws, in quiet grey steps, how much was planned by the end of each day so far, from when each issue joined the cycle. It only appears when work was added after the first day, so a cycle that kept to its plan looks as it did. Hovering a day, and the list read to screen readers, say done out of what was planned that day.',
    checked:
      'Two new tests of the burn-up’s planned-by-day counts (work put in on its third day, and work joining across days with one planned before this was kept), and one of when the grey steps are drawn. In the browser: a cycle four days in, with three issues put in today, showed the step on day four. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Cycle days read as days, in your language',
    brief:
      'Sapha’s answer after planning a cycle and a cycle that has not started yet now say Sun 6 Dec rather than 2026-12-06.',
    summary:
      'An interface review of the evening’s screens found two places writing cycle days as raw dates: Sapha’s answer after planning a cycle, and the cycle bar for a cycle not yet started. Both now say the day with its weekday in the reader’s language, as releases already did, from one shared helper that the release screens use too.',
    checked:
      'One new test of the day in English and Spanish. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Sapha points out work carried from earlier cycles',
    brief:
      'Asked how the cycle is going, Sapha now marks open issues carried on from earlier cycles, such as 2nd cycle, and lists them right after work under way.',
    summary:
      'Sapha’s answer to how the cycle is going lists the first few issues still open. Issues carried on unfinished from earlier cycles are now marked with which cycle they are in, the same words their cards use, and come straight after work already under way, the most carried first, so what keeps slipping is seen before fresh work.',
    checked:
      'One new test of the running cycles’ open issues: under way first, then carried, then fresh, each with its count. In the browser: an issue moved on from one cycle read Stubborn bug, 2nd cycle in the answer. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Cards show work carried from cycle to cycle',
    brief:
      'An unfinished issue moved on from earlier cycles now shows which cycle it is in, such as 3rd cycle, on its card.',
    summary:
      'Work that keeps moving to the next cycle is often stuck, too big or no longer wanted, and it was easy to miss among fresh work. Each issue now counts how many times it was moved straight from one cycle to another while unfinished, whether by moving left-over work on or by hand, kept by the database whichever way it was moved. Its card on the board shows a small 2nd cycle, 3rd cycle and so on. Leaving a cycle and coming back later, or moving once done or canceled, does not count, and finished cards show nothing.',
    checked:
      'Three new tests against the database: moves by rollover and by hand counted; moves when finished, after leaving a cycle, or in the same edit that finishes it not counted; one of the card’s words (2nd, 3rd, 11th, 21st). In the browser: an issue moved through three cycles showed 3rd cycle, and fresh work showed nothing. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'See how much was added to a cycle after it began',
    brief:
      'The cycle bar and Sapha’s cycle answer now say how many issues were added mid-cycle, after its first day.',
    summary:
      'A cycle that keeps growing is hard to finish, and the count of done out of planned hides that. Each issue now remembers when it joined its cycle, kept by the database whichever way it was moved, cleared when it leaves and set again if it comes back. The cycle bar and Sapha’s answer to how the cycle is going add, for example, 2 added mid-cycle: issues put in after the cycle’s first day, on the cycle’s own calendar, so planning on day one does not count. Issues already in a cycle before today count as planned from the start. Left-over work moved into a cycle that is already under way counts as added, as it does grow that cycle, and moving a cycle’s first day changes what counts as after it.',
    checked:
      'Three new tests against the database: the first day read on the cycle’s calendar to the minute; the moment kept through other edits, cleared on leaving and stamped again on return; and left-over work moved into a cycle under way counted, with removing the cycle clearing it. One of the line beside the count. In the browser: a cycle three days in, with two issues put in, read 0 of 2 done · 2 added mid-cycle. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Plan a cycle on a board opens after the ones already planned',
    brief:
      'The board’s Plan a cycle form now starts its days after the cycle running there, as Sapha does, and they can still be changed.',
    summary:
      'Plan a cycle on a board’s cycle bar used to start the new cycle today, even with one already running, so the two would cover the same days unless the dates were changed by hand. It now opens on the first day no cycle covers, the same day Sapha plans from, two weeks long. Both days can still be changed before planning it.',
    checked:
      'In the browser: with a cycle running to 5 December, the form opened starting 6 December. The first free day is covered by the tests added with Sapha’s change. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Ask Sapha to make a board',
    brief:
      'Create a board called Summer party from the event template: Sapha proposes it, and Do it makes the board with its starter issues.',
    summary:
      'Sapha now reads requests for a new board, such as create a board called Summer party, make a new project Launch, or new board Gala using event planning. A built-in template (Software, Event planning or Coursework) can be named by its name or its label, and a name holding with or from, such as Bread with butter, stays whole. The card says what will be made, and nothing happens until Do it, which makes the board through the same route as New board in the sidebar, so only those allowed to make boards are offered it. A template that is not built in, and ordinary words such as create a project plan, are left to search. With the workspace assistant on, other wordings reach it too, checked the same way.',
    checked:
      'Seven new tests: reading a name and a template by name or label, names holding with or from, what is left alone (plans, briefs, filler words, names past 80 characters), the card’s sentence, and the assistant’s parts. In the browser: the request made Summer party with its five starter issues, and plan a two week cycle on Web began the day after the cycle running there. The full suite, lint, typecheck, knip and docs:links. No paid model was called.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Start any new board from a template',
    brief:
      'New board in the sidebar now offers Software, Event planning and Coursework, each with five starter issues, as well as an empty board.',
    summary:
      'The built-in board templates were only offered when making the first board of a workspace. The + beside Boards in the sidebar now offers them too: a row of choices under the name, Empty first, with a line saying what the one chosen brings. Arrow keys move between them, Enter makes the board (or goes back to the name when there is none yet), and Escape closes the form from the name or from a choice. Each time the form opens it starts at Empty.',
    checked:
      'Four new tests of the body a new board is made with, the same from first run and the sidebar, and that every choice makes one the API accepts. In the browser: picking Event planning made a board with its five starter issues, the form opened at Empty again after, Enter with no name went back to the name, and Escape from a choice closed the form. The a11y, phone and keyboard journeys, the full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'A cycle Sapha plans starts after the ones already planned',
    brief:
      'Plan a two week cycle on Web now starts the day after the cycle running there, rather than on top of it.',
    summary:
      'Asking Sapha to plan a cycle used to start it today, even with a cycle already running on that board, so two cycles could cover the same days. It now starts on the first day no cycle covers: today when the board has none running or planned, else the day after the last one planned. The card says so before Do it, and the answer after names both days.',
    checked:
      'Four new tests of the first day no cycle covers: no cycles, only past ones, one running now, one ending today, and several in any order. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'ML',
    title: 'Sapha’s assistant plans cycles and releases too',
    brief:
      'With the assistant on, requests in your own words can put an issue in a cycle or release, take it out, or plan a cycle or a release.',
    summary:
      'Until now, putting an issue in a cycle or a release, taking it out, and planning a cycle or a release only worked when typed in the plain forms Sapha reads by itself. With the workspace assistant turned on, other wordings now reach them too, such as we need a ten day sprint on web. The assistant only names the parts: which issue, cycle or release, how many days, and the day in the words it was said in. Each part is checked here as plain requests are: a key must look like one, a cycle runs from 1 to 56 whole days (two weeks when none are said), a release needs a name, and a day that does not read as one is no answer rather than no day. The change is then shown on Sapha’s card and waits for Do it, as before. A plainly typed cycle longer than 56 days, such as plan a 9-week cycle, is no longer offered only to be refused on Do it.',
    checked:
      'Six new tests of reading these parts, two new cases of over-long cycles left alone and of what does not hold, one of planning parts coming back whole through the worker, and two more checks that the shape refuses a made-up place or a length in words. The full suite, lint, typecheck, knip and docs:links. No paid model was called; tests use a fake.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Sapha reads more of what is meant, and less of what is not',
    brief:
      'Put ABC-1 in cycle 3 now finds Cycle 3, a release can be called Launch for customers, polite words reach Sapha, and talk of release notes stays a search.',
    summary:
      'A review of Sapha’s new actions found a few misreadings, now fixed. Put ABC-1 in cycle 3 finds the cycle named Cycle 3 (and add WEB-3 to release 2 finds Release 2), as well as cycles named in full. Plan a release Launch for customers keeps the whole name when the words after for are not a day. A question mark at the end of a new issue’s title is kept. Please and okay before a template request no longer stop Sapha reading it. Add WEB-3 to release notes, plan release notes, create release candidate, use the template for x and plan a 0-day cycle are left to search rather than offered as changes. And shipping a release just after it was renamed now writes the new name in its notes.',
    checked:
      'Two new tests of what these readers leave alone and what they now read, and one of finding a cycle by the bare name or the name with its word before it. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Ask Sapha to plan a cycle or a release',
    brief:
      'Type “plan a two week cycle on Web” or “plan a release Version 3 for friday”, and Sapha plans it once you say Do it.',
    summary:
      'Sapha now plans cycles and releases. Plan a cycle, plan a two week cycle on Web or start a 10-day sprint plans one on the board named (or the only one) from today, on your own calendar, named after the cycles already there; two weeks unless said otherwise. Plan a release Version 3 for friday, or plan a release called Relaunch 2, plans a release with the day read in words on your clock, or no day. Each shows what it will do on Sapha’s card and waits for Do it, and is done through the same routes as the board and the Releases page, so the same rules hold, such as a cycle being at most eight weeks.',
    checked:
      'Three tests of the ways these are read, a day in words read on this clock, and the sentences said back. In the browser, plan a two week cycle on Web planned Cycle 1 from today to thirteen days on, and plan a release Version 3 for friday planned it aimed at Friday 27 November. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Ask Sapha to put an issue in a cycle or a release',
    brief:
      'Type “put REL-4 in the current cycle”, “add WEB-3 to the release Version 2.0” or “take REL-4 out of the release”, and Sapha does it once you say Do it.',
    summary:
      'Sapha now plans issues. Put REL-4 in the current cycle puts it in its board’s cycle running today, or the next one planned; put REL-4 in cycle Relaunch, part one picks one of its board’s by name. Add WEB-3 to the next release, or to the release Version 2.0, puts it in the next release still to ship or one by name. Take REL-4 out of the cycle, or of the release, takes it out again. Each shows what it will do on Sapha’s card first and is done through the issue’s own update, as the person asking, so a shipped release still refuses it. When a name matches two, or none, Sapha asks back; move REL-4 to done still moves it to done.',
    checked:
      'Two tests of the ways it is read and said back, with a status still read as a status. In the browser, put WEB-1 in the current cycle answered WEB-1 is in Relaunch, and add WEB-1 to the next release answered WEB-1 is in Version 2.0, and the issue then held both. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Ask Sapha to file from a template',
    brief:
      'Type “use the bug report template for Login loops” in the command palette, and Sapha files it from that template, with its description, priority and labels, once you say Do it.',
    summary:
      'Sapha now reads requests to file from a template: use the bug report template for Login loops, from the Bug report template: Crash on save, or just use the weekly check template for the template’s own title. As with any change, it shows what it will do on its card and waits for Do it. It finds the template by its name, or the start of a name only one has, and asks back when two start alike or none matches; the board is the only one open, or the one named after a quoted title, as in for "Crash on save" on Web. The issue is filed through the same route as Templates on a board, as the person asking, so their role decides. With assistance on, the assistant can read such a request too, the template’s name coming back as its own part.',
    checked:
      'Three tests of the ways the request is read, said back, kept waiting for a yes and taken from the assistant’s parts (none without a template’s name), and two of finding a template by name. In the browser, the request showed File “Login loops on Safari” from the bug report template on the card, and Do it filed WEB-1 at the template’s high priority. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Rename a release or move its day',
    brief:
      'A release still to ship can now be renamed, or its day moved or cleared, from Rename or move its day on the Releases page.',
    summary:
      'Opened on the Releases page, a release still to ship now offers Rename or move its day: a new name, a new day, or no day at all. Moving the day moves the notice before it too, which comes again before the new day. Once a release has shipped, its name and day are what its notes say and stay as they are. Guests do not change releases.',
    checked:
      'A test through the API: a release renamed and its day moved and cleared, a guest refused, and a shipped release refused. The release-due test now moves its release through this route rather than the database. In the browser, Version 2.0 renamed to Version 2.1. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Confirmations that keyboards and screen readers can follow',
    brief:
      'Ship it and removing a template now move focus to the safe answer and say the question aloud, Escape cancels only the question, and Sapha leaves ordinary words about releases to search.',
    summary:
      'A review of the confirmations added yesterday found two that lost the keyboard’s place. Ship it now puts focus on Not yet when its question appears, and the question is announced. Removing a template now asks Remove Bug report for everyone? with Keep, focused, and Remove; Escape or Keep leaves it as it was, without closing the Templates panel around it. Sapha now reads a release’s name only in a question’s own shape, how is release Version 2 going or release status for Version 2, so searches like release status of the api or release candidate checklist stay searches; and when no release has the name asked about, the answer offers to search for it instead.',
    checked:
      'A new test that ordinary words about releases stay searches. In the browser, Remove put focus on Keep and Escape closed the question but not the panel, and Ship it put focus on Not yet. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'A notice the day before a release is due',
    brief:
      'The day before a release’s day, everyone with an issue still open in it, on any board, hears that it is due tomorrow and how many of theirs are open.',
    summary:
      'A release now keeps the zone of whoever planned it, so its day is that calendar’s. From nine in the morning there on the day before, each person with an issue still open in it, on whichever board, gets one notice: Version 2.0 is due tomorrow, 2 of your issues are still open in it. It sits under Priority in the inbox and opens Releases. A release already shipped, or with no day set, tells nobody, and a release moved to a later day is told again before the new one. It follows the person’s notification settings, with Releases due to turn it off, and comes by mail and push where those are on. The timing and the question of who has work open are shared with the notice before a cycle ends.',
    checked:
      'Three tests: two issues on two boards telling their assignee once, with someone whose issue is done told nothing, and the link and mail line; nothing before nine where it was planned, nor from a shipped release or one with no day; the morning coming first in Tokyo, and a release moved later told again. The cycle notice, notification settings, mail text, inbox tab and service role tests. In the stack, a release planned in New York due tomorrow put one entry under Priority, Version 2.0 is due tomorrow, opening Releases. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-25',
    area: 'Product',
    title: 'Narrow a board to a release',
    brief:
      'A board’s filters now include Release, and each board named on the Releases page opens that board narrowed to the release.',
    summary:
      'Release joins status, priority, person, label and cycle among a board’s filters, so a board can show only its part of a release. Like the others it is kept in the address, so the view survives a reload, works offline and can be shared or saved as a view. On the Releases page, the board named beside each issue now opens that board narrowed to the release. The list of a board’s issues says which release each is in.',
    checked:
      'A test through the API: a board narrowed to a release lists only its own issue in that release, saying so, not another board’s or one outside it. A test of the filter in the address and on a card. In the browser, App from the Releases page opened the App board with only its two issues in the release. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Shipping and removing ask first',
    brief:
      'Ship it on a release now asks once more, since shipping cannot be undone, and removing a release or a template asks before it goes for everyone.',
    summary:
      'An interface review of the evening’s new screens found three actions done on a single press. Ship it now first says what it will do (its notes are written and it takes no more issues) with Not yet and Ship now. Removing a release uses the same confirmation as deleting a board, naming what stays (its issues, in no release) and what goes with it (its notes, once shipped). Removing a template asks for a second press, Remove for everyone, which a click elsewhere cancels. The release notes heading now follows the page’s own, release counts line up in even-width figures, and the name fields no longer offer the browser’s past entries.',
    checked:
      'In the browser, Ship it showed the question with Not yet and Ship now on one line, and Ship now shipped Version 2.0 with its notes. Lint, typecheck, the full suite, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Ask Sapha how the release is going',
    brief:
      'Type “how is the release going” or “what’s left for the release Version 2” in the command palette, and Sapha answers there with done of planned, its day and what is still open.',
    summary:
      'Sapha now reads questions about releases: how is the release going, what is left in the next release, release progress, each optionally naming one, as in how is release Relaunch 1.0 going. The answer comes in the palette for the release named (by its name, or one whose name holds the words, shipped ones too), or else the next still to ship: how many of its planned issues are done, the day it is aimed at or shipped, and the first five still open with work under way first, each a link, with Open releases beneath. With assistance on, the assistant can read such a question too, the release’s name coming back as its title.',
    checked:
      'Three tests of the ways the question is read, said back and taken from the assistant’s parts (release notes and a bare word left alone), and two of which release a question names. In the browser, the question answered Relaunch 1.0, 1 of 3 done with two still open, the one under way first. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'The demo arrives with a template and a release',
    brief:
      'A new demo workspace now keeps a Bug report template to file from, and a release three weeks out carrying four of the board’s issues.',
    summary:
      'Making a demo workspace now also keeps a Bug report template (a title to finish, a description with what happened, what should have and how to see it, and high priority), so Templates on the board has one to try, and plans Relaunch 1.0, aimed three weeks from that day on the maker’s calendar, carrying four of the board’s issues, one of them already done. The Releases page opens with it at 1 of 4 done.',
    checked:
      'The demo test now finds the template and the release with its four issues, one done, aimed after today. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Releases, with notes written when they ship',
    brief:
      'Plan a release, put issues from any board in it, watch how much is done, and Ship it to stamp it and get its notes, written from what was done, ready to copy.',
    summary:
      'A new Releases page plans versions of the work, each with a name and, if it has one, the day it is aimed at. Any issue on any board joins one from its Release field. Each release shows how much of it is done (canceled issues left out) and, opened, its issues by board. Ship it stamps the release once and keeps its notes: its name and the day, then what was done, by board and in issue order, ready to copy; work still open or canceled is left out of them. A shipped release keeps exactly what it shipped with: it takes no more issues, and none is taken out or moved to another release. Shipping waits for any issue being moved in or out at that moment, so the notes are what was in it. Whoever planned one, or an admin, removes it, which leaves its issues where they were, in no release. Guests read releases but do not plan or ship them.',
    checked:
      'Five tests through the API: a release made, given issues from two boards, counted and listed with its issues by board; shipping writing notes from the done issue only, and refusing more issues, a second ship, and an issue taken out or moved to another release while its other fields still change; two ships at once shipping it once; removing it leaving its issue in no release, with a guest unable to plan or ship; another workspace’s release refused to an issue and not found. One test of the notes themselves, including a release with nothing done. The realtime test now expects the release keys. In the browser, Version 2.0 across Web and App read 2 of 3 done and shipped with notes listing the two done issues by board. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Issue templates',
    brief:
      'Save any issue as a template, then file from it on any board: its title to finish, its description to fill in, its priority and labels come along.',
    summary:
      'Save as template on an issue keeps its title, description, priority and labels for the workspace under a name. Templates on any board lists them: choose one, finish its title (one ending in a colon leaves room to carry on), and File it puts the issue on that board with the description, priority and labels already set, in one step, as filing it by hand would. A label removed since is simply left off. Members make and use templates; guests do not; whoever made one, or an admin, removes it, and issues filed from it stay as they are. A workspace keeps up to fifty.',
    checked:
      'Five tests through the API: a template made, listed and filed with its description, priority and labels; its own title used when none is given and a removed label left off; a label from another workspace refused, and a board from one not found; a guest unable to make or file and a member unable to remove another’s, while its maker can; another workspace’s template not found. In the browser, a bug issue saved as Bug report and filed from the board as Bug: the login loops, high priority with its label. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'A notice the day before a cycle ends',
    brief:
      'The day before a cycle’s last day, everyone with an issue still open in it hears that it ends tomorrow and how many of theirs are open, with a link to the board narrowed to the cycle.',
    summary:
      'A cycle now keeps the zone of whoever planned it, so its days are that calendar’s. From nine in the morning there on the day before its last day, each person with an issue still open in it, done and canceled ones aside, gets one notice: Relaunch ends tomorrow, 2 of your issues are still open on Web. It sits under Priority in the inbox, as something that asks for a look, and opens the board narrowed to the cycle. Nobody with nothing open hears of it, nor anyone about a board that is archived. Each person is told once for each end date however often the hourly look runs: someone given work in the cycle later that day still hears, and a cycle moved to end later is told again before its new last day. It follows the person’s notification settings like any other kind, with Cycles ending to turn it off, and comes by mail and push where those are on.',
    checked:
      'Five tests: whether a cycle ends tomorrow on its own clock (before and after nine, London and Tokyo); two people with work open told once each with their own counts, someone with only finished work and an unassigned issue telling nobody, and the link and mail line; work given later that day told on the next look, and a cycle moved to end later told again; nothing before nine where it was planned; nothing from an archived board until it is unarchived, and an unknown zone planned in UTC. The inbox tab test now puts it under Priority. The notification settings, mail text, demo and service role tests. In the stack, a cycle planned in New York ending tomorrow put one entry under Priority, Relaunch ends tomorrow with 2 of your issues are still open on Web, linking to the board narrowed to it; the same cycle planned in Tokyo, where it was not yet nine, told nobody. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Workload for the cycles running now',
    brief:
      'While a cycle runs, Workload on Insights can count only what each person has planned in the cycles running now, rather than everything open.',
    summary:
      'Workload gains a switch, Every open issue or In running cycles, shown while any board has a cycle running. In running cycles counts only the open issues in a cycle running on the person’s own today, so the backlog and cycles already over are left out, and the team’s median and the word for someone well above it are worked out from that count. Workload and the cycles running now also refresh as soon as an issue changes.',
    checked:
      'A test through the API: with issues in a running cycle, an ended one and none, everything counts three for one person and the running cycle one, and the order follows. The realtime test now expects the workload and running-cycle keys. In the browser, the switch moved one person from 5 open to 2. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'A burn-up chart for the cycle',
    brief:
      'Chart on the cycle bar draws how much of the cycle was done by the end of each day so far, against a dashed line of an even pace to all of it by the last day.',
    summary:
      'While a cycle runs, Chart on the cycle bar opens a small burn-up: done by the end of each day so far, in the accent, against a dashed even pace from none on the first morning to all of the planned work (canceled issues left out) by the last day. Each issue counts on the day it was last moved to done, on the person’s own calendar, and work finished before the cycle began counts from its first day. Hovering a day names it and its count; the caption says it in a sentence, such as 5 of 9 done after day 7 of 14 and where an even pace would be, and screen readers get that sentence and every day in a list. The cycle bar’s counts and the chart now also refresh as soon as an issue on the board changes, rather than on the next visit.',
    checked:
      'Two tests through the API: done by the end of each day so far out of what is planned, read by a guest; an unknown zone refused and a stranger finding no cycle. Four tests of the day-by-day count (work done before the cycle, after it, and a cycle not yet started) and the even pace, two of how the chart is said, and the realtime test now expecting the cycle keys. In the browser, a fourteen-day cycle on day seven drew its line just above the pace with the caption 5 of 9 done after day 7 of 14. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Ask Sapha how the cycle is going',
    brief:
      'Type “how is the cycle going” or “what’s left in the sprint on Web” in the command palette, and Sapha answers there: done of planned, days left and what is still open.',
    summary:
      'Sapha now reads questions about cycles, in the ways people ask them (how is the cycle going, what is left in the sprint, cycle progress), on one board when it is named by its name or key (for me or for us means every board). The answer comes in the palette for each cycle running today on a board that is not archived: how many of the planned issues are done, the days left, and the first five still open with work under way first, each a link, and Show this cycle opening the board narrowed to it. Today is the asker’s own calendar day. With assistance on, a question Sapha reads through the assistant is now answered in the palette too, as one typed plainly is, rather than opening the issue.',
    checked:
      'Three tests through the API: each board’s running cycle with its counts and what is left, under way first, and ended and future cycles left out; today taken from the asker; an archived board’s cycle left out, a guest able to read it and a stranger not. Three tests of the ways the question is read, said back and taken from the assistant’s parts, and three of which board a question names and how days left are said. In the browser, the question on a board of three answered 1 of 3 done, 6 days left, with the two open issues listed. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Move a cycle’s unfinished issues on',
    brief:
      'When a cycle ends with issues still open, the board says how many, and one press moves them into the cycle running now or the next one planned.',
    summary:
      'Once a cycle’s last day has passed with issues in it that are neither done nor canceled, the cycle bar adds a line naming the cycle and how many it left, and members who plan get Move them to the cycle running today, or else the next to start. Finished and canceled issues stay with the cycle they were done in, so its record of what it finished is kept. Each issue moved is recorded as an edit to its cycle, as if moved by hand, and boards that are open update straight away. Work moves on only, never back into a cycle that ends sooner. Guests see the line but not the button.',
    checked:
      'Four tests through the API: only the open and in-progress issues move, the done, canceled and unplanned ones stay, and asking again moves none; a cycle on another board, or the same cycle, is refused, and a guest cannot move them; a move back into a cycle that ends sooner is refused and an empty cycle moves nothing; a cycle from another workspace is not found. Four tests of which cycle is left over and where it would go, including a cycle ending today counting as still running. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'The demo board arrives with a cycle planned',
    brief:
      'A new demo workspace plans its unfinished work in a two-week cycle from the day it is made, so the board opens with the cycle’s progress and days left.',
    summary:
      'Making a demo workspace now also plans a cycle, Relaunch, part one, of fourteen days from that day on the maker’s own calendar, with every issue not yet done in it. The board then opens with the cycle bar showing nothing done of the planned work and the days left, and Only this cycle to narrow to it.',
    checked:
      'The demo test now finds the cycle with the unfinished issues in it and none done. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Cycles: plan a board’s work in stretches of days',
    brief:
      'A board can plan cycles, such as two weeks at a time; an issue is planned for one, the board shows the current cycle’s progress and days left, and Only this cycle narrows the board to it.',
    summary:
      'Members plan a cycle on a board with a name and the days it runs (at most eight weeks), and put issues in it from the issue’s Cycle field. The board shows the cycle running today, or the next to start, as a bar of how much is done (canceled issues left out of the count) with the days left, and Only this cycle narrows the board to its issues; the cycle is also one of the board’s filters, so it can be part of a saved view or a shared link. An issue may be planned only for one of its own board’s cycles. Removing a cycle leaves its issues on the board, unplanned. Guests see cycles but do not plan them.',
    checked:
      'Four tests through the API: a cycle planned, issues put in it, counted and listed by it; days that end before they start or run past eight weeks refused; an issue refused a cycle from another board; and a removed cycle leaving its issue unplanned, with a guest unable to plan. The existing issue, board filter, saved view and offline tests. In the browser, Only this cycle showed three of four issues and the bar read 1 of 3 done with ten days left. The offline, offline issue, keyboard and phone journeys, and the stack smoke test. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Cycles',
      where: 'A board: the cycle bar and the Cycle filter; an issue, Cycle',
      layers: [
        'Screen: the current cycle’s progress, Only this cycle, a cycle filter, and Cycle on an issue',
        'API: cycles.list, create, update and remove; issues take a cycle of their own board',
        'Database: cycles, and the cycle each issue is planned for',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'The demo shows the new things at work',
    brief:
      'A demo workspace now arrives with the team’s update on its board, one issue waiting on another, a weekly repeat and last week’s meeting notes with follow-ups; and the demo’s people react to chat and write the odd project update.',
    summary:
      'Making a demo workspace now fills in what a team would have after a few weeks: an at-risk update on the board, the launch announcement waiting on the redirects (so the board shows Blocked), a weekly check of the site on small phones as a repeat at nine on your own clock, and notes from last week’s check-in with three follow-ups ready to become issues. In the shared demo, the simulated teammates also react to each other’s chat messages and now and then write how a board is going, alongside everything they did before.',
    checked:
      'A test that a new demo arrives with the update, a blocked issue, the repeat on its maker’s clock and the meeting notes; the demo’s life tests with the two new actions. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Sapha answers: who has an issue, and how it stands',
    brief:
      'Ask the palette “who has REL-4?”, “status of REL-4” or “how’s REL-4 going?” and Sapha answers there: its status, who has it, when it is due, its priority, and what it waits on.',
    summary:
      'Sapha answers a second kind of question about an issue. Asked who has it, its status, how it is going or about it, the palette shows its key and title, then how it stands in one line (status, who has it or that nobody does, its due day, and its priority when high or urgent), then what it still waits on, each a link, with a way to open it. All of it is read with your own access, as the issue page would be. Asked through the assistant, the same question opens the issue.',
    checked:
      'Reading tests for the question in five phrasings and the sentence shown. In the browser, “who has WEB-2?” answered that it is in progress, with its assignee, due Friday, high, and waiting on WEB-1. The keyboard journey. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Project updates: the team’s word on how a board is going',
    brief:
      'A board can carry a short written update, marked on track, at risk or off track; the latest shows above the board and on the feed’s project card beside the health worked out from its issues.',
    summary:
      'Members write a few words on how a board is going and pick on track, at risk or off track. The latest shows in a line above the board, with the rest a click away, and on the feed each project card carries the team’s latest word from the last thirty days under the figures from its issues, labelled as the team’s, so the two are never confused. Guests read them; an update’s author or an admin takes one down. The audit log records that an update was posted, its health and its length, not its words.',
    checked:
      'Four tests through the API: written by a member and read newest first with the latest on the feed, an update older than a month left off the feed, a guest unable to write and only the author or an admin taking one down, and another workspace’s board and update not found. In the browser, an at-risk update showed above the board and on the feed card. The offline, guest, phone and keyboard journeys, and the stack smoke test. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Project updates',
      where: 'A board, above its columns; the feed, Projects',
      layers: [
        'Screen: the latest update above the board, all of them a click away, and on the feed card',
        'API: projectUpdates.list, latest, create and remove',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Fixes from a review of the day’s work',
    brief:
      'Six fixes from an independent review: a repeat that fails no longer holds up the rest, repeats stop for people who may no longer file issues, two opposite blocked-by links at once cannot make a loop, and assistance switched off sends nothing still waiting.',
    summary:
      'A review of the day’s changes found nothing critical and six things worth fixing, all fixed. A repeat that failed to file is now moved to its next run instead of failing at the front of every pass and holding up the repeats behind it. A repeat pauses when its creator may no longer file issues (made a guest, say), not only when they leave, and an assignee who has left is not given the new issue. Blocked by now checks for a loop and the limit inside the save, one link at a time per workspace, so two opposite links made at the same moment leave one. An ask for assistance that was waiting when an admin switched assistance off is not sent, and its words are cleared. Changing a repeat’s title no longer moves a run that is already due. And saving meeting notes always names the version it replaces, so no save can skip the check.',
    checked:
      'New tests: a creator made a guest pauses the repeat, an assignee who left is not given the issue, two opposite links at once leave one, and an ask waiting when assistance was turned off sends nothing and fails with its words cleared; the existing repeats, blocked-by, assistance and meeting-notes tests updated where the contract changed. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Repeats: issues filed on a schedule',
    brief:
      'A board can file an issue on a schedule (every day, every weekday, every week on a day or every month on a date) at an hour on the clock of whoever set it up, such as a weekly release check.',
    summary:
      'Repeats, on each board, file an issue with its title and priority at the hour chosen, on the days its cadence names, keeping that hour on its creator’s own clock across changes of the clocks. Each is filed once when it is due, as its creator would file it, with the repeat named in the audit log, and the next run is worked out at once. Paused, it waits; resumed, it is due at its next time, not all its missed times at once. One whose creator has left the workspace, or whose board was archived, pauses itself rather than filing. The board lists them with when each is next filed, read on its own clock and naming its zone when that differs from yours; its creator or an admin pauses, changes or removes one, and a board has at most twenty-five. They are filed by the API, which files every issue and signs the trail, on one chain of looks however often it restarts.',
    checked:
      'Five tests of the schedule (daily, weekdays past the weekend, weekly, monthly, and nine o’clock kept across a change of the clocks and in another zone) and five through the API (set up and listed, filed once as its creator and moved on, paused and resumed without a burst, paused when its creator left, and only its creator or an admin changing it, with a weekly one needing its day). In the browser, two repeats listed with their next runs, one on London’s clock, and exactly one chain of looks was queued. The offline, keyboard, phone and guest journeys, and the stack smoke test. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Repeats',
      where: 'A board, Repeats',
      layers: [
        'Screen: a board’s repeats with their next runs, and a form to add one',
        'API: repeats.list, create, update and remove, and a runner that files them',
        'Shared: the next run worked out on the creator’s clock',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Workload: who is carrying what',
    brief:
      'Insights now shows each person’s open issues as a bar, with what is in progress, overdue, due this week or urgent, and says when someone is carrying well above the team’s typical load.',
    summary:
      'A Workload section on Insights lists everyone in the workspace (people, not agents, and those with nothing open too) by how many issues they have open here, with in progress, overdue, due in the next seven days and urgent counts. The team’s typical load is the median, and someone is called out only when they have at least five open and at least twice the median, so three issues among people with one is not called buried, and a team that is all busy has nobody singled out. Overdue is counted against your own calendar’s today. It is there for sharing work out, and says so.',
    checked:
      'Four tests: the median with the idle counted, the heavy rule (well above and over the floor, not otherwise), the open issues per person by state with the idle listed and agents and finished issues left out, and another workspace not found. In the browser, two people’s loads showed with bars. The phone and accessibility journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Workload',
      where: 'Insights, Workload',
      layers: [
        'Screen: each person’s open issues as a bar, with what needs a look',
        'API: insights.workload, counted when asked, nothing kept',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Sapha answers: what is blocking an issue?',
    brief:
      'Ask the palette “what’s blocking REL-4?” or “what is REL-4 waiting on?” and Sapha answers there, each blocker a link and finished ones struck through.',
    summary:
      'Sapha now answers a question as well as doing things. Asked what is blocking an issue, or what it waits on, it reads the issue’s Blocked by with your own access and answers in the palette: how many it still waits on, each blocker a link, the finished ones struck through, and a way to open the issue. Asked through the assistant (where assistance is on), the same question opens the issue, where Blocked by answers it.',
    checked:
      'Reading tests for the question in three phrasings and the sentence shown. In the browser, “what’s blocking WEB-2?” answered that WEB-2 waits on WEB-1. The keyboard and phone journeys. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Blocked by: issues that wait on others',
    brief:
      'An issue can say what it waits on, by key; the board marks a waiting card Blocked until what it waits on is done, and the other issue shows what it is holding up.',
    summary:
      'Each issue now has Blocked by: add an issue it waits on by its key (like REL-12), anywhere in the workspace, and remove it again. The issue it waits on shows what it is holding up. On the board, a card that still waits on an issue not yet done or canceled carries a Blocked chip, which goes as soon as what it waits on is finished, on any board. An issue cannot wait on itself, a link that would make a loop (however far round) is refused with the reason, and an issue waits on at most twenty others. Members change links; guests see them. Each link added or removed is in the audit log.',
    checked:
      'Three tests through the API: both sides list a link and the board knows what still waits until the blocker is done, never itself and never round a three-issue loop (and a link made twice is one), another workspace’s issue not found and a guest able to look but not link. In the browser, the board showed Blocked and the issue listed what it waits on. The offline, guest, keyboard and phone journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Blocked by',
      where: 'An issue, Blocked by; the board, a Blocked chip',
      layers: [
        'Screen: Blocked by on an issue, added by key, and a Blocked chip on the board',
        'API: issues.blocks, addBlocker, removeBlocker and projects.blocked; loops refused',
        'Database: which issue waits on which, gone with either',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Ask Sapha: requests in your own words, read by the assistant',
    brief:
      'Where assistance is on, a request Sapha does not read by itself gets an Ask Sapha row; only the words typed are sent, and what comes back goes to the same card that waits for Do it.',
    summary:
      'Sapha first reads a request in the browser, as before. When it cannot, and the workspace has turned assistance on (with the server’s provider key), the palette offers Ask Sapha. Only the words typed are sent, through the same queue the worker answers, and the provider may answer only with the parts of one of Sapha’s actions: which kind, an issue key, a status, a priority, a name, a title, a board, a time in the words it was said in, a search or a place. The browser checks those parts as it checks its own reading (a real key, a real status, a time read on your own clock, so the provider never decides a date), then looks where a look goes or shows the card that changes nothing until Do it. Anything else is no answer. With no key, or assistance off, the row never appears and nothing is sent.',
    checked:
      'Two tests of turning parts into actions (the same intents, the time from its words on this clock; parts that do not hold are nothing) and three through the API with a stand-in provider (a request read into parts with only the words sent, off until turned on and no answer said plainly, and the shape enforced: none or nonsense is no answer). No paid call was made. The keyboard, accessibility and phone journeys, and the stack smoke test. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Ask Sapha',
      where: 'The command palette, where assistance is on',
      layers: [
        'Screen: an Ask Sapha row, a reading card, then the same confirm card',
        'API: assist.interpret, answered by the worker',
        'Provider: one action’s parts in a fixed shape, checked in the browser',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'The team’s week, on the feed',
    brief:
      'A card on the feed counts the last seven days across the workspace (issues finished, questions answered, meetings held, documents changed, messages) and names who finished most.',
    summary:
      'Beside the health of each project, the feed now shows the team’s week as a whole: issues finished, questions answered in spaces, meetings held, documents changed and messages, each shown only when it is not nought, with who finished the most issues (people only, never agents) and how many issues were opened and threads started. A meeting counts once if it met in the week, a repeat included, and one called off does not. It stays out of the way in a workspace where nothing happened yet.',
    checked:
      'Two tests through the API: a week of work counted with the finishers in order, and work finished before the week, or in another workspace, left out. In the browser, three finished issues and two messages showed with their finisher. The feed, accessibility and phone journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'The team’s week',
      where: 'The feed, Everyone, above Projects',
      layers: [
        'Screen: a card of the week’s numbers and who finished most',
        'API: feed.week, one pass of counts over the last seven days',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'A shared picture no longer goes missing from the issue made of it',
    brief:
      'Sharing a picture to Robis made the issue and the link but, about half the time, dropped the picture; changes waiting to be sent now always go in the order they were made.',
    summary:
      'Changes made on a device wait in a queue and are sent in the order they were made, by the time each was queued. Two queued in the same millisecond, an issue and its picture from a share, fell back to comparing their random ids, so the picture was sometimes sent first, refused as attached to no issue, and dropped. Each change now gets a time strictly after the one before it, so the order made is the order sent. The share page also reads a shared picture whole into memory before the shared copy is cleared, so the picture it queues never depends on that copy.',
    checked:
      'A test that queues an issue and its picture in one stopped millisecond, with ids that sort the picture first, and finds the issue first; the 51 other offline-queue tests. The share journey, which had failed in CI and locally two times in three, passed four times in a row, and the two offline journeys passed. The full suite, lint, typecheck and knip.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Document history: see earlier versions, and put one back',
    brief:
      'A document keeps how it read as it changed, at most one version every ten minutes and the latest fifty; History shows them, and Put this back restores one for everyone, keeping what was there first so it can be undone.',
    summary:
      'As a document is edited, the live gateway keeps its text as a version: the first edit after a quiet spell at once, then at most one every ten minutes, only when it reads differently, and only the latest fifty. History on the document lists them newest first with the start of each; choosing one shows it whole, and says so when it reads the same as now. Put this back first keeps the document as it reads now on the server as a version, however recent the last, and then writes the chosen text into the document as one edit, which reaches everyone editing like any other; so a restore can itself be undone by putting back the version just kept. Anyone who may read the document reads its history; keeping a version is best-effort and never holds up an edit.',
    checked:
      'Five tests: the first edit kept and more within ten minutes not, an unchanged text never kept twice, only the latest fifty kept, the list newest first with previews and one read whole, another workspace’s document and a version of another document not found, and the text before a restore kept however soon. In the browser, an edit and a later change, then Put this back on the first: the document read as before, and the changed text was kept to go back to. The document, accessibility, keyboard and phone journeys, and the stack smoke test. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Document history',
      where: 'A document, History',
      layers: [
        'Screen: History with each version, read whole, and Put this back',
        'API: documents.versions, documents.version and documents.keepVersion',
        'Realtime: a version kept as a document changes, at most every ten minutes',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Meeting notes, with follow-ups that become issues',
    brief:
      'Each meeting has notes that anyone in it can write and everyone can read; checklist, TODO and Action lines are follow-ups, and Make an issue files one and ticks its line with the new key.',
    summary:
      'A meeting card now opens its notes. Whoever is in the meeting (the organiser or an attendee), or an admin, writes them; everyone who may see the meeting reads them, with who saved last. A line like “- [ ] Send the budget”, “TODO: …” or “Action: …” is a follow-up, listed under the notes; Make an issue files it on the board chosen and ticks the line with the issue’s key, which links to it, so nothing is filed twice. A save made over someone else’s since is refused with a way to load the newer notes, and what was written stays on screen to copy, so two people writing never silently undo each other. The meetings page has a Recent tab, for the notes of meetings just held. The audit log records that notes were saved and how long they are, not what they say.',
    checked:
      'Four tests of reading follow-ups (checklist, TODO and Action lines, done ones and their keys, ticking one and leaving the rest as written) and four through the API (an attendee writes and everyone reads who did, someone not in it may not write, a save over a newer one is refused and the newer kept, another workspace’s meeting not found and a length limit). In the browser, Make an issue filed OPS-1 and ticked its line. The meeting, accessibility, keyboard and phone journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Meeting notes',
      where: 'Meetings, Notes on a meeting card, and the Recent tab',
      layers: [
        'Screen: notes with Save and who saved last, follow-ups with Make an issue',
        'API: meetings.notes and meetings.saveNotes, a save over a newer one refused',
        'Shared: follow-ups read from the notes, ticked with their key once filed',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Asked before? Similar threads while you write one',
    brief:
      'As a thread’s title is typed, threads anywhere in the workspace that share at least two of its words appear under it, answered ones first, so a question asked before is found instead of asked again.',
    summary:
      'The thread composer now looks for threads in every space of the workspace whose title or body shares at least two words with the draft title, stemmed so “dropped” finds “dropping”, and shows up to five under the title: answered ones first with Solved, then the closest, each with its space and reply count, opening in a new tab so the draft is kept. It waits for typing to pause and for ten characters, and a single word in common is not enough. Separately, the worker no longer starts another copy of each recurring job on every restart: copies had stacked up (574 here) and came due together, which could hold an email behind them for half a minute; now one of each waits, and the extra ones are dropped on start-up.',
    checked:
      'Four tests through the API: answered first and named with their space, too short or nothing in common finds nothing, punctuation and query syntax are only words, and never another workspace’s threads; three of recurring jobs (ten restarts leave one each, stacked copies dropped with the soonest kept, one running and other kinds untouched). In the browser, a draft about a VPN dropping found the answered thread and left out one sharing a single word; after a rebuild the worker dropped the stacked copies and the stack smoke test passed at once. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Asked before?',
      where: 'Spaces, under the title of a new thread',
      layers: [
        'Screen: up to five similar threads under the draft title, answered first',
        'API: spaces.similar, full text over every space, two words in common at least',
        'Worker: recurring jobs once each, however often it restarts',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Chat keeps your place: unread counts, a New line, and quick reactions',
    brief:
      'Each room shows how many messages wait for you, the room name carries a dot when another room has news, a New line marks where you stopped reading, and any message takes a quick reaction.',
    summary:
      'Robis now remembers how far each person has read in each room. The room list shows a count for every other room with messages from someone else since then (99+ past that), the room name in the chat bar carries a dot while any other room has news, and opening a room puts a New line before the first message you had not seen; the room is marked read while it is in view, and a mark never moves back. A room never opened counts only the last day, so someone new is not met with every room’s history. Each message has a small toolbar on hover or focus, floating over its corner rather than narrowing the text: React (six quick reactions), Remind me and Delete. A reaction is one of each kind per person, shown with how many and whether one is yours, and reaches everyone in the room as ids only, like messages themselves.',
    checked:
      'Six tests through the API: what others wrote counts and your own never does, marking read clears it and later messages count again, a mark never moves back, another workspace’s room is not found or listed, reactions are one per kind per person with yours marked and shown on the message list, and an unknown reaction or another workspace’s message is refused; three of where the New line goes and the reaction names. In the browser, three messages from a teammate showed as 3 on the room and a New line on opening, and a reaction was added. The chat, accessibility, keyboard and phone journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Chat',
      where: 'The chat panel: the room list, the New line, and each message’s toolbar',
      layers: [
        'Screen: unread counts and a dot, a New line, reaction chips and a hover toolbar',
        'API: channels.unread, channels.markRead, messages.react and messages.unreact',
        'Database: how far each person has read each room, and reactions on messages',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Ask Sapha in the command palette: plain requests, done once you say yes',
    brief:
      'Type “move REL-4 to done”, “give REL-4 to Ana”, “remind me about REL-12 tomorrow 9am”, “schedule Retro friday 3pm” or “what’s due today” into the palette; Sapha says what it will do, and changes nothing until Do it.',
    summary:
      'Sapha now reads requests in the command palette, understood in the browser with no language model and nothing sent anywhere. It knows a dozen kinds: moving an issue to a status, its priority, giving it to someone (or to you), clearing its assignee, its due day, a new issue (on a named board), a reminder about an issue, a meeting at a time, opening an issue by key, searching, and going to your day, the calendar, who is here, Spaces or meetings. Looking goes at once. Anything that changes something shows a card saying exactly what will happen, done as you with your own access, so the audit log names you and a guest is not offered what a guest may not do. A name that matches two people, or a board not named when there are several, is a question back, never a guess; a request it does not read is left to search as before.',
    checked:
      'Seven tests of reading requests (each kind, with greetings and politeness ignored, and what it cannot read left alone, a time it cannot read never guessed) and of the sentence it shows; four of finding a person and a board (full and first names, two of a name, an agent never given an issue, archived boards). In the browser, a request typed in the palette moved an issue to Done after Do it. The palette and keyboard journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Sapha',
      where: 'The command palette (⌘K or Ctrl K)',
      layers: [
        'Screen: a Sapha row first in the palette, and a card that waits for Do it',
        'Reading: requests read into intents in shared code, tested on their own',
        'Doing: through the same routes as the buttons, as the person',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Snooze anything in your inbox, and Remind me on issues, messages and threads',
    brief:
      'Put an inbox entry off until later today, tomorrow, next week or a time you type in plain words, and it comes back unread then; Remind me on an issue, a chat message or a space thread does the same for something nobody told you about.',
    summary:
      'Each inbox entry has Snooze: Later today, Tomorrow, Next week, or a time typed as you would say it (“in 2 hours”, “friday 3pm”, “tomorrow at 17:30”), read back before it is set. A snoozed entry waits under a new Later tab, soonest first, out of the unread count and out of Mark all read, and returns unread at the top when its time comes; Bring back returns it at once. Remind me, on an issue, beside a chat message and on a space thread, sets the same kind of entry for yourself alone, which names what it is about and leads back to it; where a device takes pushes, one is sent at that time and not before. Times are read on your own clock, must be ahead and within 90 days, and anything not understood sets nothing. Thirty reminders an hour, and two hundred waiting, per person.',
    checked:
      'Eight tests of the plain-words reader (spans, tomorrow, weekdays, a time alone, past or impossible times refused, the presets), five of snooze through the API (out of the count and Mark all read, back unread and first, brought back early, refused times, nobody else’s entry), five of reminders (an issue, a message and a thread with their links, the push queued for its time, another workspace not found, a guest’s own), the inbox’s Later tab, and the push held for one snoozed again. The phone, accessibility, keyboard, Spaces and chat journeys. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Snooze and reminders',
      where: 'The inbox (Snooze, Later), and Remind me on issues, chat messages and space threads',
      layers: [
        'Screen: Snooze with three choices or typed words, a Later tab with Bring back, and Remind me',
        'API: notifications.snooze and reminders.create, times checked to be ahead and near',
        'Worker: a reminder’s push sent at its time, held if it was put off again',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Search finds chat, spaces and meetings too',
    brief:
      'The search box, the search page and the command palette now find chat messages, space threads and their replies, and meetings, each opening right where it is.',
    summary:
      'Search used to stop at issues, documents and comments. It now also reads chat messages (titled by their room), space threads and the replies in them, and meetings by their title and agenda, in the same single query, so ranking stays comparable: talk about a thing ranks below the thing. The results page has Chat, Spaces and Meetings tabs. A message opens its room at the message, a reply its thread at the reply, and a meeting the meetings page at the meeting; links from the inbox to a reply now land on it too, rather than at the top of the page. A reply taken down and a meeting called off are not found. As before, everything is scoped to the workspace being searched.',
    checked:
      'Five tests through the API: a message with its room and link, a thread and a reply narrowed to Spaces with their links, a reply taken down no longer found, a meeting found by its agenda until called off, and nothing found from another workspace. The existing search suite unchanged. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Search',
      where: 'The search box, the search page and the command palette',
      layers: [
        'Screen: Chat, Spaces and Meetings tabs, and links that open at the message, reply or meeting',
        'API: search.workspace returns messages, threads, replies and meetings, with where each is',
        'Database: full-text columns on threads, replies and meetings, kept by Postgres',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Spaces tell you when someone replies, and when your answer is marked',
    brief:
      'Whoever asks hears of each reply, whoever is replied to hears too, and whoever answered hears once their reply is marked as the answer; each can be turned off like any other notification.',
    summary:
      'Two new kinds of notification, Replies in spaces and Answers marked, go through the same door as mentions and meeting changes, so each person’s choices in the app, by email and by push apply. A reply tells the thread’s author and, for a reply to a reply, that reply’s author; a reply marked as the answer tells whoever wrote it, once ever, however often it is unmarked and marked again. Nobody hears of what they did themselves, agents are never told, and news gone stale before the worker reads it (a reply taken down, an answer unmarked) tells no one. The inbox entry and the digest line name the thread, quote the start of a reply, and lead to the reply itself.',
    checked:
      'Eight tests through the API and the worker: whoever asked hears with a link to the reply, a reply to a reply tells both authors once each, your own replies and answers tell no one, a reply taken down first or an answer unmarked first tells no one, turned off makes nothing, and an answer marked twice tells once. The digest lines for both kinds. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Space notifications',
      where: 'The inbox, and Account, Notifications',
      layers: [
        'Screen: inbox entries leading to the reply, and two new rows in notification settings',
        'Worker: one job for a reply or an answer, finding who should hear',
        'Database: the two kinds allowed in settings',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Assistance you can turn on: summaries, draft agendas and issues from chat',
    brief:
      'With a provider key on the server and an admin switching it on, a long thread or busy channel gets a Summarise button, a meeting a Draft agenda, and a chat message Make an issue; all marked as generated and saved nowhere until someone uses them.',
    summary:
      'Assistance (D3) runs through the same optional language-model port as the triage summary, and stays off until both the server has a key and an admin turns it on under People; until then every ask answers not found, exactly as before, and nothing written in the workspace is sent anywhere. Summarise, on an issue with three or more comments and a channel with ten or more messages, gives at most eight points, each with numbered links to the comments or messages it came from. Draft agenda, for whoever may change a meeting, reads the issues its title and agenda name by key (like REL-12) and proposes items; Use as agenda is the only way it is saved. Make an issue, beside a chat message, suggests a title and priority for the person to change, picks a board, and creates nothing until Create. An ask is a short-lived request the worker answers, the one part of Robis that talks to the provider; what was asked is cleared once answered, and asks are deleted after a day. Each call asks for a fixed shape back, and what returns is checked: a point may cite only what it was given, an item only the named issues, a priority only one Robis has. Thirty asks an hour per person, and each is a paid call on the server’s key. Separately, the feed now opens Everyone with Your day, what is overdue and due today for you here, so the Today page is folded into the feed and the home; and the demo’s ideas agent is now called Sapha.',
    checked:
      'Seven tests with a stand-in provider, the worker’s half run as it runs in the stack: off until an admin turns it on (members cannot), a summary citing only the comments it was given and readable only by whoever asked, failing plainly when nothing comes back, what was asked cleared once answered, another workspace’s issue not found, an agenda from keys named in any case with a refusal when none are named, the output checks, and the real provider’s code with a stand-in client, where a refusal is no answer, a forged source is dropped and quoted text cannot close its tag. No paid call was made. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Assistance',
      where: 'People, Assistance (admins), then Summarise, Draft agenda and Make an issue',
      layers: [
        'Screen: a switch for admins, and Summarise, Draft agenda and Make an issue where it is on, each marked as generated',
        'API: six endpoints, the asks not found until the server has a key and the workspace has turned it on, each answered by the worker',
        'Provider: structured answers from the optional language-model port, checked before anything is shown',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Today, faces on every board and document, and agents writing beside you',
    brief:
      'A Today page gathers what is yours to do; the sidebar shows who has each board and document open; and an agent can now edit a document live with its own caret, as the demo’s Saphi does.',
    summary:
      'Today, first in the sidebar, greets you and lists what is yours in this workspace: overdue, due today, today’s meetings, due this week, in progress, the mentions waiting for you and a few to pick up next, or a kind word when there is nothing. Beside each board and document in the sidebar, small faces show who has it open right now, and the feed’s Here now says which board or document each teammate is in; opening a document now tells teammates you are there. An agent can join a document over the realtime connection with its token, from a server only: the gateway reads an agent’s token only when the request carries no Origin, which every browser sends, and the socket then passes the same membership checks as anyone, and is held to its token’s own workspace; revoking or expiring the token closes a socket already open with it; the gateway reads the token by its hash and never marks it used. In the demo, Saphi now takes turns writing in the sample documents beside the teammates.',
    checked:
      'Tests for Today’s groups and words, and that its list holds only your open issues here, soonest due first, with a stranger refused; gateway tests that an agent’s token from a server joins its workspace and its edit reaches another editor, while the same token with an Origin, a revoked token, and another workspace (even one the agent belongs to) are all refused, and revoking the token closes a socket already open. A security review of the change found nothing serious; its two medium points (open sockets outliving a revoked token, and the socket not pinned to the token’s workspace) are fixed. Screenshots of Today and of a teammate’s face beside a board in the sidebar, against the stack, where the demo logged Alex and Saphi writing together in the onboarding checklist.',
    feature: {
      name: 'Today',
      where: 'Today, first in the sidebar',
      layers: [
        'Screen: a Today page grouping your work, faces beside boards and documents, and Here now naming where each teammate is',
        'API: one endpoint listing your open issues in a workspace, soonest due first',
        'Realtime: an agent’s token accepted from servers only, and the open document reported as where you are',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'A livelier feed: who is here now, and Everyone back as it was',
    brief:
      'The feed opens on who is here now and the agents at work; Everyone again shows the check-in, the day’s shots, celebrations and project health above the posts; and in the demo, two teammates write in the same document at once.',
    summary:
      'Following and Everyone stay, and the Highlights tab is gone: Everyone is the lively feed it was, with this week’s check-in, Saphi’s Different shots, celebrations and how the projects are doing above the posts, while Following stays the quiet list of people and spaces you chose. A Here now strip at the top shows the teammates with Robis open, each with a live dot and the board they are on, and the workspace’s agents at work, from the realtime presence that already existed. In the demo workspace, every few minutes two teammates open the same sample document (a launch plan, weekly sync notes, an onboarding checklist) and type a line each at the same time, carets moving, through the document’s shared editing, never overwriting each other; each document keeps its latest eight notes so it stays a page. The demo’s ideas agent is now called Saphi.',
    checked:
      'The browser journey moves from Following to Everyone with the arrow keys and finds the check-in there, and still follows people and spaces. Tests for the demo’s documents: the oldest note gives way past eight, and every sample is short and dash-free. Watched against the stack: the demo renamed Wren to Saphi and two teammates wrote together in a sample document.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Follow a space, and its new threads come to Following',
    brief:
      'Follow a space from its page and every new question, idea or tip there shows in your Following tab as one line that opens the thread.',
    summary:
      'Spaces can be followed like people. A Follow button on each space’s page puts its new threads in your Following tab, each as a single line (who started it, where, and its kind) that opens the thread, so Following stays short. Whoever starts a space follows it from the start. Threads never appear on Everyone, which stays posts and pictures. Following a space is yours alone, like following a person.',
    checked:
      'API tests that a followed space’s threads come to Following and never to Everyone, that unfollowing stops them, that the starter follows from the start, and that another workspace’s space cannot be followed. The browser journey follows a space from its page and finds a new thread in Following.',
  },
  {
    date: '2026-11-24',
    area: 'ML',
    title: 'Duplicate hints now come from a sentence model, served from the ML image',
    brief:
      'The composer’s duplicate hints and the triage agent now use the small sentence model that doubled recall in the measurement, fetched and hash-checked when the image is built, with word TF-IDF as the fallback.',
    summary:
      'The ML service now finds duplicates with MiniLM sentence embeddings, run on the CPU through ONNX Runtime, at the 0.55 threshold its measurement chose. The image fetches the model at a pinned revision during the build and refuses it unless every file matches its recorded SHA-256, so a changed file fails the build rather than a request. Where the files are absent (CI, a laptop that never fetched them) or ROBIS_ML_EMBEDDINGS is off, the service stays on word TF-IDF at 0.40, and its fit log says which is serving. One model serves every workspace with a bounded cache of vectors by text. ONNX Runtime ships telemetry of its own; it is switched off from the first import. In the container, on the largest demo workspace, a query takes 3.8 ms at the median against 0.4 ms for TF-IDF, a first fit 0.86 s, and the service uses about 266 MB against 110 MB; the image is 1.03 GB.',
    checked:
      'Python tests that the service serves embeddings at their threshold where the model verifies and TF-IDF where it is switched off, that a reworded title finds its original, and that the cache and blend behave; 132 Python tests pass. The image builds with the hash check, and the stack smoke test passes, including the triage agent commenting suggestions through the new model. Timings were measured in the running container.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Follow people, and a feed in three tidy tabs',
    brief:
      'Follow teammates and the Following tab shows only them; mute someone to quiet Everyone; the check-in, celebrations and project health move to Highlights, so posts are no longer buried under cards.',
    summary:
      'The feed is now three tabs. Following shows the people you follow, and you, newest first; it starts with a few teammates to follow from right there. Everyone is the whole workspace, less anyone you muted. Highlights gathers this week’s check-in, the day’s Different shots, celebrations and how the projects are doing, which used to stack above every post; a dot on the tab says when the check-in is waiting, and Say well done drops its words into the composer above the tabs. Follow from a post, a profile, the People page or the empty Following tab; mute from a profile. Both are yours alone: nobody is told, and nobody else can see. The arrow keys move between tabs, and the tab you left on is remembered. The demo’s agent is now called Wren.',
    checked:
      'API tests for following (the Following feed holds only them and you, twice is once, nobody else sees whom you follow), muting (it quiets only your Everyone feed) and who can be chosen (not yourself, not a stranger, not from outside). A browser journey follows a teammate from an empty Following tab, sees their post arrive, and moves to Highlights with the arrow keys to find the check-in; the accessibility and keyboard journeys pass. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Following',
      where: 'Feed, the Following tab',
      layers: [
        'Screen: Following, Everyone and Highlights tabs, with Follow on posts, profiles and the People page, and Mute on profiles',
        'API: five endpoints to list, follow, unfollow, mute and unmute, and a scope on the feed',
        'Database: follows and feed mutes, per workspace, never yourself',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'ML',
    title: 'Sentence embeddings double duplicate recall on the new set; stemming does not help',
    brief:
      'Stemming, a small sentence model and a blend were compared on the new set’s dev half under a rule fixed in advance; only the sentence model met it, and on the test half it found 66% of duplicates against 34%, with fewer false alarms.',
    summary:
      'Three candidates were added before any was scored: Snowball stemming of the production words, the small MiniLM sentence model on the CPU through ONNX Runtime (its files fetched once at a pinned revision and checked against recorded hashes), and a 50/50 blend. On the dev half, under the rule that lexical-gap recall must rise without more hard-negative false alarms, stemming found no lexical gaps and the blend kept the words’ alarms; MiniLM found 3 of 10 lexical gaps against 1 and raised 9 of 15 alarms against 14. On the test half, its threshold fixed on dev, it had precision 0.88 and recall 0.66 against production’s 0.67 and 0.34, with 1 of 15 alarms against 5, and found 10 of 13 synonym duplicates against 4. Production still runs word TF-IDF: serving the model means carrying it in the ML image, hash-checked at build time, and timing it, which is the next step. The set’s author is the assistant that built the model, so these figures still await an independent set.',
    checked:
      'Python tests for the blend’s arithmetic, for refusing model files with the wrong hash, for the stemmer closing word forms only, for the comparison reading the dev half alone, and for the model ranking a reworded title above an unrelated one where its files are present. 130 Python tests pass.',
  },
  {
    date: '2026-11-24',
    area: 'ML',
    title: 'A second labelled duplicate set, scored on a test half fixed in advance',
    brief:
      'A new set of 120 queries tagged by kind of wording gap, split before any score and read once: character n-grams raised more alarms on nothing new, but neither model found a single reworded duplicate.',
    summary:
      'The duplicate finder’s first labelled set was written by the person who built the model and its test half had been read. The second set follows a written guide: 40 issues across 8 topics and 120 queries tagged as word form, synonym, lexical gap, hard negative or unrelated. A seeded split, stratified by kind and topic, was committed before the report was run, and a test lets only the report read the test half. On it, production (word TF-IDF at 0.40) had precision 0.67 and recall 0.34 with false alarms on 5 of 15 hard negatives; character n-grams (3 to 5) had 0.93 and 0.40 with 1 of 15, and found every word-form duplicate. Neither found any of the 10 lexical-gap duplicates, so under the rule fixed beforehand the candidate is not adopted; that gap is the case for embeddings. The set was written by the AI assistant that built the model, at the owner’s request, and says so; it is fresh but not independent, and the guide is there for a second author to replace it.',
    checked:
      'Seventeen Python tests: the loader refuses each kind of malformed entry, the split halves every stratum and never changes, the shipped set meets the guide and names its author, and only the report reads the test half. The report was run once, after the split was committed, with 95% Wilson intervals on every figure.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Robis in Spanish, and dates and numbers in your own locale',
    brief:
      'Choose Español under Account and the sidebar, calendar and Spaces read in Spanish; every date, time and number now follows your locale, so an American reader sees the month first.',
    summary:
      'Strings now live in message files: English, and Spanish with every key, each placeholder kept and plural forms chosen by the language’s own rules. The viewer gets the language chosen under Account, Language (kept in this browser), else the first of their browser’s languages Robis has, else English, and the page’s lang follows it so a screen reader speaks in the right voice. Every date, time and number in the app goes through one formatter in that locale, using the browser’s own region within the language; the hard-coded British formats and scattered toLocaleString calls are gone. The app shell, the calendar, Spaces and the picker are translated so far; other screens keep their English until moved, a key at a time, and a missing translation falls back to English. The Spanish was written during the build and has not been read by a native speaker. docs/LANGUAGES.md says how to add a language.',
    checked:
      'Tests that Spanish has every English key with the same placeholders and whole plural pairs, that the language and region are chosen as described, and that a date, a number and the calendar title change with the locale. A browser journey picks Español on the account page, finds the calendar, its dates and the sidebar in Spanish with lang set after a reload, then follows the browser back to English. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Language',
      where: 'Account, Language',
      layers: [
        'Screen: a language picker, and the sidebar, calendar and Spaces in the chosen language',
        'Browser: the choice kept in this browser, with every date, time and number formatted in its locale',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title:
      'Spaces for questions and answers, reactions on celebrations, a livelier calendar and two tinted light themes',
    brief:
      'Spaces bring forum-style topics into the workspace: ask, reply in nested threads, mark the answer and see who has been most helpful. Celebrations take reactions, the calendar marks today and now in colour, Mist and Meadow are light themes that are not all white, and the agent is now called RoRo.',
    summary:
      'Spaces are topics inside the workspace (IT help, design reviews, how we work) where anyone who may post starts a question, idea, discussion or tip and anyone who may comment replies, replies nesting under replies up to six deep. Whoever asked, or an admin, marks the reply that answered it; a solved question says so on the list, and Unanswered shows the rest. Threads sort by active, new, top or unanswered. Most helpful ranks people by the Helpful marks their replies received and the answers they gave, this week, this month or of all time; marking your own reply, or answering your own question, counts for nothing. Everything updates live, starting and taking down are audited without the words, and spaces are in the workspace export. Reactions grew to five (Celebrate, Helpful, Support, Thanks, Insightful) on posts, threads and replies, and celebrations now take Celebrate, Support and Thanks, kept against the milestone’s stable id. The calendar shows the month and ISO week, today’s date in the accent, a line for now that moves each minute, each meeting in a colour it keeps week after week with its start and end, shaded weekends and room to read titles. Mist and Meadow are tinted light themes, and on all three light themes amber, emerald and sky text moved a shade darker after measuring under 4.5:1 behind a tinted chip. Agents can be renamed from the Team panel, and the demo’s Muse is now RoRo.',
    checked:
      'Fourteen API tests for spaces (who may start, reply, mark and take down; nesting; the answer; the most helpful counting only other people’s marks; 404 from outside), two for celebration reactions and three for renaming an agent; tests for the calendar’s title, ISO week, line for now across a clock change and today in another zone. A two-person browser journey starts a space, asks, answers, sees the reply arrive without a reload, marks it Helpful and the answer, and finds the answerer first in Most helpful. The accessibility journey passes on every page, Spaces and Mist included, after the amber fix it prompted. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Spaces',
      where: 'Spaces, in the sidebar under Feed',
      layers: [
        'Screen: pages for the spaces, a space’s threads and a thread’s nested replies, with Most helpful beside them',
        'API: twelve endpoints for spaces, threads, replies, the answer, reactions and the most helpful, and two for celebration reactions',
        'Database: six tables for spaces, threads, replies, reactions on threads and on replies, and reactions on celebrations',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Every dialog by keyboard, and Robis that says when it cannot be reached',
    brief:
      'Each dialog now opens from the keyboard, keeps focus inside, has a name, and closes on Escape with focus back where it was; and the page shown when Robis is down says so instead of blaming the connection.',
    summary:
      'A keyboard journey opens every dialog (the issue peek, shortcut help, command palette, deleting, the camera, a picture full size, scheduling a meeting, posting and watching a story) and checks each takes focus, is named for a screen reader, keeps Tab inside and closes on Escape with focus back on what opened it; it also moves through the board with J and writes in a document with no mouse. Three failed and are fixed: the delete confirmation and the full-size picture let Tab wander onto the page behind and left focus nowhere after Escape (the picture now has a Close button too), and scheduling a meeting was a dialog with no name. Separately, the page shown when a page cannot load said “You’re offline” even when the connection was fine and Robis itself was restarting, and its Try again button was blocked by the security policy. It now says Robis cannot be reached, gives both reasons, tries again by itself every ten seconds, and the service worker shows it for a proxy’s 502, 503 or 504 too.',
    checked:
      'The keyboard journey passes on nine dialogs, the board and the document editor; the accessibility journey still passes on every page. In Chrome against the stack, with the web server stopped the page said Robis cannot be reached, and when it was started again the page reloaded to where it was going by itself. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Security',
    title: 'Fourteen common attacks, each tried against Robis',
    brief:
      'The usual attacks on a new web app, from typing /admin to guessing the login code, are each tried in a test, and the one that found a gap is fixed.',
    summary:
      'A test file takes fourteen attacks people try on new web apps and tries each against Robis: typing /admin, changing the id in the address, looking for a key in the browser, setting fields a client should not, negative and enormous counts, faking a payment, using a one-time thing many times at once, making yourself an admin at sign-up, guessing the login code, steering the AI, a script in a username, uploading something that is not a photo, a .env file in Git, and SQL typed into search. Robis takes no payments, so those two are tried on what stands in for them. One gap turned up: the AI’s one-sentence summary is posted as a comment, so an issue written to steer it into “@someone” could send that person a notification. Model text can no longer mention anyone. Docs/SECURITY_CHECKS.md lists each attack, what happens, and where it is tried.',
    checked:
      'Sixteen tests in tests/attack-list.test.ts, all passing, alongside the deeper suites they name; the login-code limit tried on an app with its real limit rather than the harness’s raised one. Against the running stack, /admin and /api/admin answer 404 and none of the 25 scripts the site serves holds a key, a password or a database address. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Accessibility checked on every page, and what it found fixed',
    brief:
      'axe now checks every page the screenshots capture, on three themes, in CI, and the contrast, naming and keyboard problems it found are fixed.',
    summary:
      'A browser journey runs axe-core against the WCAG 2.1 A and AA rules on every page the screenshot script captures, signed out and signed in, on the default, the light and a green theme, with the inbox open and an issue being edited, and any serious or critical finding fails CI. It found real problems, now fixed: white on the default indigo button was 4.47:1, so the indigo is a shade deeper and darkens on hover instead of lightening; status, priority and label colours made for dark themes now take their deeper shades on the light one; the landing page’s inactive steps were dimmed past reading; hidden photo and camera inputs had no names; the issue’s status, priority and assignee menus had none either; the Inbox, chat and palette buttons were named in words that did not match what they show; and the calendar’s scrolling week could not be reached from the keyboard. The landing page’s WebGL field, already still under reduced motion, now also stills the moment reduced motion is turned on with the page open. The theme tests now hold every text colour, and button text hovered or not, to 4.5:1 in every theme.',
    checked:
      'The accessibility journey passes on 31 pages and states, and counts the landing field’s animation frames: moving normally, none once reduced motion is turned on, none when it was on from the start. The theme tests check 4.5:1 for content, muted and faint text on the page and on cards, and for button text on the accent and its hover, in all six themes. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Share a photo or link to Robis from a phone',
    brief:
      'With Robis installed, a photo, a link or some words shared from another app become an issue on the board you pick, with or without a signal.',
    summary:
      'Installed Robis appears in the phone’s share sheet. Whatever is shared, up to four photos, a link and some words, is caught by the service worker and kept on the phone, even with no signal, and the share page opens to show it. Pick the board, check the title (taken from what was shared), and it becomes an issue there: the photos attached and the link and words as its first comment, all through the same queue as other offline changes, so it lands once the phone is back online. Discard drops it; nothing shared stays on the phone once it is made into an issue.',
    checked:
      'A browser journey at phone size posts what a share sheet sends (a title, a link and a photo) through the service worker, sees the share page show the photo and the link, makes the issue, and finds on the server the issue with its photo attached and the link as a comment, and the share gone from the phone. The offline journeys still pass with the new service worker. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Share to Robis',
      where: 'A phone’s share sheet, with Robis installed',
      layers: [
        'Manifest: a share target taking a title, a link, words and photos',
        'Service worker: keeps what was shared on the phone and opens the share page',
        'Screen: pick the board and title; the issue, photos and comment go through the offline queue',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Issues and comments offline',
    brief:
      'An issue seen once opens again with no network, and a comment written then waits on the device and is sent once when the connection is back.',
    summary:
      'Robis kept the board working offline; now an issue does too. Each issue page keeps its last answers on the device (the issue, its comments and images, the workspace and its members), so with no signal it opens from what was seen last, while a real refusal from the server is never covered over with an old copy. A comment written offline joins the same queue as board changes, shows straight away marked not sent yet, and is sent when the connection returns, with its own key so a retry after a lost answer posts it once. If the server refuses a waiting comment for good, its words and the reason stay on the issue with a way to put them back in the box. A comment with pictures still needs a connection, since the pictures attach to it. Chat works only online and now says so where messages are typed, rather than keeping words it cannot send. Everything kept is wiped on sign-out.',
    checked:
      'The test the track asked for: a browser at phone size opens an issue online, goes offline, reloads it from the service worker and IndexedDB, writes a comment that shows as not sent yet, and on reconnect the comment is sent and is on the server exactly once. Five sync engine tests: a queued comment kept until it lands once even when the first answer is lost; a refused one not retried for ever but kept, words and reason, until dismissed; kept answers wiped on sign-out, kept only for whoever claimed the device, and an answer to a read begun before a sign-out never kept after it. A code review, whose finding that a refused comment vanished in silence was fixed before this shipped. The offline board journey still passes. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Offline issues',
      where: 'Any issue, with the network off',
      layers: [
        'Screen: the issue and its comments from the device; a comment marked not sent yet; chat saying it needs a connection',
        'Sync engine: a snapshots store for read answers, and a comment kind in the write queue',
        'API: comments.create takes the queued id as its Idempotency-Key, so a replay posts once',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Install Robis on a phone',
    brief:
      'Robis can be added to a phone’s home screen and opened as an app of its own, and every page has been checked at phone width.',
    summary:
      'A web app manifest names Robis, its colours and its icons, so a phone offers to install it and opens it without the browser’s bars; iOS gets its own touch icon and status bar setting, and the page runs edge to edge with room kept for the notch. The icons are drawn by a script from the same squares as the site icon, with a maskable version that keeps the logo inside the part every launcher keeps. Every page, from the home screen and the board to the account page and the guides, opens at 390 by 844 without the page scrolling sideways.',
    checked:
      'A browser journey in Chrome at 390 by 844 as a touch phone opens seventeen pages (home, a board, an issue, a document, the feed, meetings, the calendar, activity, insights, automations, people, import, search, account, the first run, a guide and the landing page) and checks none is wider than the screen; their screenshots were looked over. The manifest and icons are served by the rebuilt stack. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Site',
    title: 'An API reference, generated from the contracts',
    brief:
      'A readable API reference sits beside the OpenAPI document, both written from the contracts the server validates against, and a running server serves its own document.',
    summary:
      'docs/API.md lists every route the API serves through a contract, grouped by what it is for, each with its method, path, what it does, the fields its body takes and the statuses it answers, after a page on signing in with a session or a personal token and on how refusals look. It is written by the same command as docs/openapi.json, from the same Zod contracts the server validates every request and answer against, so the two cannot disagree, and a running server serves the OpenAPI document at /api/openapi.json for tools to import. The README links the reference from its first line.',
    checked:
      'Two tests: the reference is exactly what the contracts write, names a known route and counts them all, and the server answers /openapi.json with the same document. The existing test that the OpenAPI file is current still runs. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'GitHub pull requests on issues',
    brief:
      'A pull request whose title or branch names an issue key shows on that issue with its state, and merging it can move the issue to done.',
    summary:
      'An admin connects the workspace to GitHub from the Automations page and adds the address and secret it gives to a repository’s webhooks. From then on a pull request whose title or branch names an issue key, such as WEB-12 or a branch called web-12-fix, appears on that issue with its state: open, draft, merged or closed. If the admin chose it, the first merge moves the issue to done, recorded in the trail as Robis’s change; a delivery older than the last one seen, or a replay, changes nothing, so a merge cannot close again an issue someone reopened. Links are https only. GitHub signs every delivery with the workspace’s secret, and anything unsigned or wrongly signed is refused the same way as a workspace that is not connected.',
    checked:
      'Seven tests: keys read from a title and a branch in either case, once each; a pull request linked to two issues, one by title and one by branch, with its state, then merged with moving to done left off and the issue unchanged; a merge moving an issue to done when chosen, recorded as a system change; an unsigned delivery, a wrong signature and an unconnected workspace all refused with nothing changed; a replayed merge and a late delivery changing nothing after the issue was reopened; a javascript: link refused; another workspace with the same project key untouched; members refused. A security review, whose findings (a link that was not checked to be https, and replays) were fixed before this shipped. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'GitHub pull requests',
      where: 'Automations, GitHub (admins); an issue, Pull requests',
      layers: [
        'Screen: connect with the address and a one-time secret, the choice to move to done, and each issue’s pull requests',
        'API: github.* for admins, issues.pullRequests for readers, and a signed webhook from GitHub',
        'Database: github_links with the secret and the choice; issue_pull_requests with each one’s state',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Security',
    title: 'Personal access tokens for the API, read only unless allowed to write',
    brief:
      'A person can make tokens for scripts that use the API as them: read only unless allowed to write, shown once, stored as a hash, revoked at once, with the last time each was used.',
    summary:
      'On the account page a person makes a token, with their password, says what it is for, whether it may write and how long it lasts (30, 90 or 365 days, or until revoked). It is shown once and kept only as its SHA-256. Sent as a bearer token it acts as its owner, with their role, in any workspace they belong to, on workspace routes only: account routes answer it as they answer nobody, so a leaked token cannot make another, change a password or keep itself alive. A token without the write scope gets 403 on anything but reading. The list shows when each was last used, revoking one refuses its next request, a password change or a sign-out everywhere revokes them all, and making and revoking each go in the account’s own trail.',
    checked:
      'The test the track asked for: a read-only token reads issues and gets 403 filing one, while a write token files one, recorded as its owner. A token refused on account routes and the workspace list, given 404 on a workspace its owner is not in, and refused at once once revoked or expired; its last use recorded; making and revoking both in the account trail; a wrong password refused, and every token revoked with all sessions. A security review of the tokens, whose finding that tokens outlived a password change was fixed before this shipped. The full suite, lint, typecheck, knip and docs:links, and the stack smoke test.',
    feature: {
      name: 'API tokens',
      where: 'Account, API tokens',
      layers: [
        'Screen: make a token with its scope and lifetime, shown once; the list with last use; revoke',
        'API: tokens.* for the signed-in owner; a bearer token honoured on workspace routes, its scope checked with the role',
        'Database: personal_access_tokens with only the hash, scopes, expiry and last use',
      ],
    },
  },
  {
    date: '2026-11-24',
    area: 'Product',
    title: 'Outgoing webhooks, signed, retried and logged',
    brief:
      'Admins can send chosen events to another system: each delivery signed with HMAC, carrying an id a receiver can drop repeats by, retried over two and a half hours and shown in a delivery log.',
    summary:
      'On the Automations page an admin adds an https address and picks events: an issue filed, changed, moved or deleted, a comment, a board, a document, a meeting, someone joining or being removed. Each event becomes a delivery queued in the same transaction as the change. The worker signs it with HMAC-SHA256 over a timestamp and the body, with the secret shown once when the webhook was made, and sends ids, an issue’s key and status, never words. A delivery not answered with success is tried again after a minute, five, thirty and a hundred and twenty, five tries in all; each attempt, with its answer, is in the webhook’s log. Before every attempt the address is checked again, and the admin who made the webhook must still be able to read the event; a webhook whose maker has left sends nothing.',
    checked:
      'The test the track asked for: a receiver on the test machine checks every signature and drops a retried delivery by its id. A tampered body, an old timestamp and a missing one refused; a failing receiver retried after one, five, thirty and a hundred and twenty minutes and then logged as failed; a name that does not resolve counted as a failed try; a webhook whose maker was removed, and one turned off, sending nothing; members refused, plain http and unknown events refused. The worker runs these as its own database role, with only the grants it was given. A security review found that an IPv4 address written as IPv6 slipped past the private-address check shared with automation webhooks; the check now allows only global addresses, and that and its other findings were fixed before this shipped. How it works shows a receiver what to check. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Webhooks',
      where: 'Automations, Webhooks (admins)',
      layers: [
        'Screen: add a webhook with its events, its secret shown once, on and off, and each delivery log',
        'API: webhooks.* for admins; every audited event a webhook listens for queues a delivery',
        'Database: workspace_webhooks and webhook_deliveries, the log and the idempotency key in one row',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Import issues from CSV, a Robis export or GitHub',
    brief:
      'A board can take issues from a CSV file, a Robis workspace export or a GitHub repository, with statuses and labels mapped, and running the same import again adds nothing.',
    summary:
      'Each board has an Import page. A CSV file names its columns in its first row, in any order: title, description, status, priority, labels and an id; words such as open, in progress, closed or P0 are mapped to this app’s statuses and priorities, and labels are matched by name or made. A Robis export brings every issue in it, with its labels and comments, so a workspace can be moved by exporting it and importing it into another. A GitHub repository brings its issues, not its pull requests, with labels and comments, open ones to do and closed ones done (or cancelled when closed as not planned); a token, needed only for a private repository or a higher rate limit, is sent to GitHub for that import alone and never kept. Each issue is remembered by its key in the source, so running the same import again adds nothing; rows that cannot be read are listed back with why. An import lands whole or not at all, takes up to a thousand issues, twenty labels an issue and a hundred new labels, and goes in the audit trail as one entry. An issue deleted after importing comes back if the same file is imported again.',
    checked:
      'The test the track asked for: a workspace with labelled, commented issues at several stages, exported, downloaded and imported into a fresh workspace by someone else, reproduces every issue’s title, status, priority, labels and comments, and a second import adds nothing. A CSV with quotes, commas and line breaks inside fields, statuses, priorities and labels mapped, a row without a title reported, and a rerun skipped; a guest refused; a zip that is not an export refused; a five-thousand-character id imported once, labels stopped at twenty an issue, more than a hundred new labels refused, and a file over 1 MB refused before it is read. Two tests of GitHub against fixtures: issues without pull requests, labels, comments and states mapped, the token sent only to GitHub, a rerun skipped, a repository GitHub cannot find and a name that climbs refused. A review of the import, whose findings were fixed before it shipped. A browser journey in Chrome against the stack chooses a CSV on the import page, sees two issues added, then none. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Import issues',
      where: 'A board, Import',
      layers: [
        'Screen: a page per board with a CSV upload, an export upload and a GitHub repository, and what landed',
        'API: imports.csv and imports.robis take the file itself, imports.github reads the repository; each maps and files the issues in one transaction',
        'Database: issue_imports remembers each source key, so a rerun is skipped',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Export a whole workspace',
    brief:
      'An admin can export everything a workspace holds, as JSON lines with its images in one zip, built in the background and downloaded once.',
    summary:
      'On the People page an admin asks for an export. A job builds a zip of everything the workspace owns, one JSON lines file per kind (projects, issues, labels, comments, documents with their text, channels, messages, meetings, rules, saved views, attachments), with the images and chat pictures under files/ and a manifest of counts. When it is ready the inbox says so. The Download button makes a link that works once, for five minutes, and only signed in as an admin; the file is opened before the link is spent, so a failed download can be tried again, and it is purged half an hour after its download, after seven days if never fetched, or with its workspace. Members appear by name and username, never by email address; webhook rules keep only the origin of their address and never their secret; every table is read from one snapshot. Asking, the link, the file being ready and the download each go in the audit trail, and the link’s token is kept out of the logs.',
    checked:
      'A browser journey in Chrome against the stack: ask on the People page, see it built, download it, open the zip and find the issue, see it marked downloaded with no second download offered, and a new link refused. Six API tests: the whole path with the zip read back (rows present, no email address, no webhook secret or full webhook address, the second download and a new link refused, purges queued, four audit events); a wrong token, an expired link and a member refused; a HEAD and a missing file leaving the link unspent; an export past seven days shown expired and a dead build shown failed without blocking another; deleting the workspace queuing its export files; and the token redacted from logged URLs. Six tests of the zip writer and reader, including the system unzip accepting its output, names that climb out, repeat or carry control characters refused, and a directory that does not meet its end record refused. A security review of the export, whose findings were fixed before it shipped. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Workspace export',
      where: 'People, Export (admins)',
      layers: [
        'Screen: Export everything, the list of exports, and a Download that makes a fresh link',
        'API: exports.create queues the job; exports.link makes a single-use link; the download spends it in the same statement that finds the file',
        'Database: workspace_exports with only the link’s hash; the zip in the same storage as attachments, purged after download',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Empty views that say what goes there, and a demo workspace',
    brief:
      'Every empty view now says what belongs in it and offers the one button that fills it, and a demo workspace with example work can be opened from the first run.',
    summary:
      'An empty board, docs list, chat room, meeting list, comment thread, agent list, rules page or member list now says what goes there, in the same words as the matching guide, with the one button that fills it and a link to the guide. Most buttons move straight to the field already on the page. The first run also offers a demo workspace: a board of eight example issues at every stage, a document with words in it, a #relaunch channel beside #general and a check-in at 10:00 on the next weekday wherever the person is. It is labelled Demo wherever its name appears, asking again returns the same one (with a new board if its board was deleted), and it is deleted like any other workspace. The guides lost their dashes and their note that inviting was by email or API only.',
    checked:
      'Two browser journeys in Chrome against the stack: a blank board shows its empty view, its button moves to the new issue field, the view goes once an issue is filed, an issue with no comments moves to the comment box, and the docs list offers the sample; and one click from the first run opens the demo board with its eight cards, its Demo label and its document. Six API tests of the demo (its contents, the document text read back from its CRDT, one per person even for two requests at once, a demo whose board was deleted found again and given a new one, an unknown zone falling back to UTC, signed out refused, the meeting time across a weekend and in Tokyo) and seven of the empty view copy. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Demo workspace',
      where: 'First run, step one: Look around a demo workspace',
      layers: [
        'Screen: one button on the first run; a Demo label in the top bar and on the home tile',
        'API: workspaces.createDemo makes the workspace, board, issues, document, channel and meeting in one transaction, or returns the one already owned',
        'Database: a demo flag on workspaces; the document stored as a ready CRDT snapshot with its search text',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'A first run, and projects from templates',
    brief:
      'A new account goes straight from sign-up to a board with work on it: name a workspace, pick its look, invite a teammate, and start from a template.',
    summary:
      'After choosing a picture, a new account is walked through three short steps: name a workspace (or accept an invitation already waiting), pick its look and invite someone by username, then start a first project. A project can start from a template, software, event planning or coursework, each with five starter issues a team of that kind would write first, or empty. From the sign-up form to a board with work on it takes nine clicks.',
    checked:
      'The sign-up journey now runs through the first run in Chrome against the stack and counts every click: nine, and the board opens with its five starter issues. Two tests of templates: the issues in order from the top of the board, an unknown template refused, and no issues without one. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'First run',
      where: 'Straight after sign-up',
      layers: [
        'Screen: three steps from a new account to a board with work on it',
        'API: projects.create takes a template and files its starter issues in the same transaction',
        'Database: projects and issues as if made by hand, each audited',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'A soak test, and the load test judged in CI',
    brief:
      'A thousand live connections held for half an hour with no growth and no ghosts, and every pull request’s load test held against the last three runs on main.',
    summary:
      'The soak test holds a thousand sockets on one gateway for thirty minutes, all pinging as the app does, and reads its memory, open files and presence each minute, then drops half without a goodbye. On this laptop memory stayed between 123 and 135 MB, open files at 1,022, and a minute after every socket closed no presence entry was left. The load harness now runs in CI too: main keeps its last three results, and a pull request fails when a p99 passes their median by more than twice their spread, never by less than half again, because shared runners are noisy.',
    checked:
      'The full thirty-minute soak run here, recorded in How it works. Two tests of the ceiling, for close and for noisy baselines. A short load run writing its p99s and the comparison reporting without judging until three runs exist. The CI baseline has no runs yet, so it reports on its first three. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Failure drills, run on every push',
    brief:
      'CI now breaks the stack on purpose: the worker killed mid-send, the gateway killed under an open board, Postgres restarted under writes, the ML service stopped. Nothing is lost and nothing happens twice.',
    summary:
      'A drill for each part that can fall over. The worker is killed outright while it sends a burst of emails; once restarted, every address has its email and none has two. The gateway is killed while a board is open in a real browser; an issue filed meanwhile appears on the board when it comes back, with no reload. Postgres is restarted while writes keep arriving with their idempotency keys; every write the API acknowledged is there exactly once. The ML service is stopped; the composer’s hints answer at once with nothing and come back when it does. The results are written up in How it works, linked from the README.',
    checked:
      'All four drills pass against the compose stack here, nine checks; they run in CI after the browser journeys. A first run of the Postgres drill flagged writes as missing because the check read only one page of issues; it was the check, and it now caps its writes to one page. The soak test and a load baseline in CI are not done yet.',
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Automations: a page for rules, and more they can do',
    brief:
      'An Automations page where admins write rules in plain words, and rules that can tell someone, post in a channel or send a signed webhook.',
    summary:
      'Administrators now manage automation rules on their own page, each written out as one sentence (when an issue is filed and its priority is urgent, assign it to Ada) with a month of what it did. Rules can also tell an issue’s assignee or reporter, post in a channel, or send a webhook. A webhook goes only to an https address outside private networks, follows no redirects, carries the ids of what happened and never its words, and is signed with a secret the server made for that rule. When a rule acts, the activity feed says an automation did it.',
    checked:
      'Seven more tests: a notice to the reporter and a channel post written as the rule, a webhook rule given a secret it never chose and its sending queued, private and loopback addresses refused in every form, the HMAC signature, a queued webhook to a private address failing so it is retried and seen, and each rule’s sentence. Written on the page in Chrome against the stack: a new issue was made urgent by the rule within seconds and the activity feed named the automation. Not sent to a real webhook receiver: none is reachable from here. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Automations',
      where: 'Sidebar: Automations (admins)',
      layers: [
        'Screen: every rule as a sentence with its month of runs, a switch and a delete; a form for a new rule',
        'API: automations.create, update, delete, list and runs; rules run on the API’s own job runner',
        'Database: automation_rules and automation_runs; a webhook job the worker sends',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Automation rules: the engine',
    brief:
      'Rules that act on issues by themselves: a trigger, conditions that must all hold, and one action, run once per change and named in the audit trail.',
    summary:
      'The engine for automation rules. An administrator writes a rule through the API: when an issue is created, changes status or gains a label, and every condition holds (its status, priority, assignee, label or title), set its status or priority, assign it, or comment on it. Rules run on the job queue a moment after the change, in the API, which alone signs the audit trail, and every action is recorded as the rule’s own. A rule never acts on its own change, a chain of rules setting each other off stops three deep with a note saying so, and a job that runs twice does nothing twice. The rules page and more actions come next.',
    checked:
      'Eight tests: conditions all holding, a matching rule acting as itself in the trail while a non-matching one records why, a rule that would trigger itself running once, the same job delivered three times leaving one comment, two rules setting each other off stopping three deep with a note, a label added firing its rule but the same labels saved again not, permissions and an assignee outside the workspace refused, and no job queued where no rule listens. The audit, label, queue and contract suites, the full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'A week view of meetings and due dates',
    brief:
      'A Calendar page: the week’s meetings laid out in your own time zone, repeats included, with the issues due each day along the top.',
    summary:
      'Calendar in the sidebar shows a week at a time, Monday to Sunday, in your own time zone. Every meeting in the workspace is there, each weekly repeat in the week it falls in; overlapping meetings sit side by side, and the border says whether you are invited and have answered. The issues due each day line the top of their column, done ones struck through. The day the clocks change is drawn as long as it really is. On a phone it becomes a list of days.',
    checked:
      'Six tests: the week’s days and window in New York and Kolkata, the 25-hour day of 1 November 2026 laid out to scale, spans clipped to their day, overlaps in lanes, repeats and due issues in the right weeks over HTTP with your own answer, and refusals for a bad window and a stranger. Seen in Chrome against the stack at desktop and phone widths. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Week view',
      where: 'Sidebar: Calendar',
      layers: [
        'Screen: a seven-day grid in your zone with meetings side by side and due issues on top; a list of days on a phone',
        'API: calendar.week returns the window’s meeting occurrences with your answer, and the issues due on its dates',
        'Database: an index on issues’ due dates',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Import meetings from an .ics file',
    brief:
      'Bring meetings in from any calendar app’s .ics file: times land right in any zone, weekly repeats come along, and for admins, invitees are matched to the workspace by address.',
    summary:
      'On the meetings page, Import from an .ics file turns each timed event into a meeting you organise. Times in UTC, in a named zone or floating (read in your own) all land at the right moment, and weekly repeats with a count or an end date keep their local time across clock changes. For an admin, invitees are the file’s attendees already in the workspace, matched by address; for anyone else they are left off and the page says so, since matching them would tell a member which addresses belong to whom. A file imported twice brings nothing new the second time. What cannot be taken, such as all-day events or daily repeats, is listed with the reason rather than guessed at.',
    checked:
      'Eighteen tests: UTC, zoned and floating times, a reminder lending its event nothing, repeats with exceptions left out, a UTC repeat staying in UTC, folded and escaped text, weekly repeats by count and by end read back in Kolkata across the November change, every kind of event left out with its reason, the fifty-event cap, invitees matched by address for an admin and nobody added from a member’s file, the same file twice, an unknown zone refused, a repeat keeping its zone, refusals for guests, strangers and empty files, a file over 256 KB refused, and the summary’s wording. A security review found one high issue, a member able to learn whose address is whose, now closed, and its medium ones fixed. Imported through the page in Chrome against the stack. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: '.ics import',
      where: 'Meetings: Import from an .ics file',
      layers: [
        'Screen: choose a file, then a line saying what was imported and what was left out and why',
        'API: meetings.import reads the file, matches attendees to the roster and schedules each meeting',
        'Database: meetings and attendees as if scheduled here, each audited as imported',
      ],
    },
  },
  {
    date: '2026-11-23',
    area: 'Product',
    title: 'Your meetings in your calendar app, and weekly repeats',
    brief:
      'A private calendar feed for your meetings in every workspace, revocable at any moment, and meetings that repeat weekly at the same local time across clock changes.',
    summary:
      'On your account page, make a feed address and paste it into any calendar app: your meetings from every workspace you are in arrive at their own local times. The address is shown once, works like a password, and can be replaced or turned off; once off, it answers not found. Meetings can now repeat weekly, from four times to a year, and keep the organiser’s local time: a 09:00 stand-up in New York stays at 09:00 there when the clocks change, and colleagues in a zone without daylight saving see it move by an hour. The meetings page and the home’s Today show the next occurrence.',
    checked:
      'Twenty tests: offsets either side of the November change, the doubled and the missing hour, weekly occurrences from New York and from Kolkata read back in both zones, a feed made either side of 1 November 2026 with each event’s local time checked, only the owner’s meetings in it, the reset pages’ headers, a replaced or revoked address answering 404, bad zones and repeat counts refused, repeats staying upcoming and moving to the past when shortened, zones stored in their canonical spelling with offsets refused, a bare carriage return unable to start a property, a feed dropping a workspace left and a deleted account’s feed gone, and the token kept out of the logs. A security review found no critical or high issues; its medium ones were fixed. Seen in Chrome against the stack: a feed made, fetched as a calendar app would, and turned off. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Calendar feed',
      where: 'Account: Calendar feed; Meetings: Repeats',
      layers: [
        'Screen: make, copy, replace or turn off your feed address; choose a weekly repeat when scheduling',
        'API: calendar.createFeed and revokeFeed, and the feed itself at /calendar/<token>.ics; meetings take a time zone and a repeat count',
        'Database: calendar_feeds holds one hashed token per person; meetings gain a time zone, a repeat count and their last start',
      ],
    },
  },
  {
    date: '2026-11-22',
    area: 'Security',
    title: 'Security checks in CI, a threat model, and how to report',
    brief:
      'An OWASP ZAP scan of the stack runs in CI with its findings triaged, every response now carries a policy, pages are cross-origin isolated, and a threat model and SECURITY.md are written.',
    summary:
      'The rest of the security checks (E3). A passive OWASP ZAP baseline scan of the running stack now runs in CI against a rules file: the protections the app means to have fail the build if missing, and everything ignored is triaged with its reason in docs/SECURITY_CHECKS.md. Its first run found three things to fix, all fixed: a framework banner, static files and 404s served with no Content-Security-Policy (the edge proxy now gives those a policy that allows nothing, apart from the service worker), and no cross-origin isolation headers (pages and files now carry Cross-Origin-Resource-, Embedder- and Opener-Policy). Inline styles stay allowed, as an accepted risk written down: scripts remain nonce-only. docs/THREAT_MODEL.md sets out uploads, stories, agents, outbound calls and tokens, with what is in the way and what is left open, and SECURITY.md says how to report a problem privately. Describes what is checked, not a claim of security.',
    checked:
      'ZAP run locally against the compose stack with the CI rules: no failures, only the triaged items ignored. The browser smoke test (including the WebGL landing under its policy), the seven journeys and the keyboard test all pass with the new headers. Header tests for the web app and the API. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-22',
    area: 'Product',
    title: 'A demo that is busy, not still',
    brief:
      'Run the stack with the demo profile and the seeded teammates stay online while they and two agents chat, post, react, comment and move work along.',
    summary:
      'demo:life keeps the demo workspace lively. Alex, John and Mia sign in and hold live connections, so the workspace shows them here. Two agents join them: Scout, the triage agent, which also leaves its suggestions on new issues, and Muse, which posts the Different shots. Every half minute or so one of them does something a teammate would: a line in a channel, a post to the Feed, a reaction or a comment, a comment on an issue, an issue moved a step along, or a new one filed, never past thirty open. The words are written lines picked at random; no model writes them. Everything goes through the API, so it is audited, rate-limited and arrives live, and over time it gives Insights real figures. The owner’s account is left alone. Development only: it signs in with the demo password, which is refused anywhere else, and it runs only against this machine or the compose network.',
    checked:
      'Twelve tests: who may do what (a guest files and moves nothing), weighted choices, the open-issue limit, issues moving one step at a time, no line repeated while fresh ones remain, and every written line free of dashes and short enough to post. Watched against the compose stack, as a host command and as the demo profile’s service: three teammates shown here, and a stream of chat, posts, reactions, comments, moves and new issues. Stopping it revokes the agents’ tokens.',
  },
  {
    date: '2026-11-22',
    area: 'Security',
    title: 'The repository scanned in CI, and one header fewer',
    brief:
      'CI now scans the repository’s lockfiles for critical vulnerabilities with a fix and its files for secrets, and the web app no longer names its framework in a header.',
    summary:
      'The first of the security checks (E3). Before anything is built, CI scans the fresh checkout with the same pinned Trivy as the images: every lockfile for critical vulnerabilities that have a fix, and every committed file for secrets. A first ZAP baseline scan of the stack found the web app sending X-Powered-By on every response; it is gone. The rest of that scan’s findings are to be triaged in a document with the remaining checks.',
    checked:
      'The header is absent on the rebuilt stack. The repository scan runs in CI only, on the clean checkout. Lint, typecheck and docs:links.',
  },
  {
    date: '2026-11-21',
    area: 'Product',
    title: 'Whole journeys, tested in a real browser',
    brief:
      'Seven journeys run in real Chrome against the container stack on every push and pull request, from sign-up through the mail sink to a stranger getting not found.',
    summary:
      'A browser suite that takes the journeys people take, each in its own headless Chrome with fresh accounts: signing up through the pages with the link read from the mail sink, filing an issue on the board offline and seeing it sync once on reconnect, two people typing into one document and each seeing the other, a chat message reaching another open room, a meeting moved and the answers already given cleared live, a guest finding no control that would change the work, and someone outside the workspace getting not found from the page and the API. It runs in CI after the smoke tests, keeping the stack’s real rate limits.',
    checked:
      'All seven pass against the compose stack here, 36 checks. The offline journey was run with the queue’s flush made to send nothing, and failed: the card stayed unsynced and never reached the server. CI runs it on every push and pull request.',
  },
  {
    date: '2026-11-21',
    area: 'Product',
    title: 'System health on Insights',
    brief:
      'Insights now show how often the hints are used and, for the people who run the server, its job queue and how quickly changes sync and reach open tabs, timed as the services work.',
    summary:
      'A System health section on Insights. Workspace admins see how often duplicate and priority hints were used over thirty days, as a rate once ten have been answered. The people who run the server, named in HEALTH_OPERATORS, also see its job queue as it is now and a day of two timings: sync lag, how long a change waited in a browser before the server took it, and live updates, from a change being saved to reaching open tabs. The gateway times every event it delivers and the offline queue reports each change’s wait; both are counted per minute into fixed buckets that add up across instances, and shown as bucket edges with the count behind them. Below ten, counts in words.',
    checked:
      'Twenty-five tests: bucket edges and nearest-rank quantiles against hand-worked answers, two instances and a repeated minute adding up, a failed write kept with newer records and capped at an hour, a stop that waits for a write under way, the worker’s sweep as its own role, sync lag counted only for accepted, signed-in, first-time writes and thirty a minute per person, the page’s figures from seeded jobs, readings and hint answers, operators only for server figures, 403 and 404. One gateway test times a real delivery. Seen in Chrome against the compose stack. The full suite, lint, typecheck, knip and docs:links. Not tried with several instances or a real day of traffic.',
    feature: {
      name: 'System health',
      where: 'Sidebar: Insights, below the projects, for admins',
      layers: [
        'Screen: tiles for the job queue, sync lag, live updates and each kind of hint, each with its count, and counts in words below ten',
        'API: insights.health reads the queue, a day of timings and a month of hint answers; writes report their queue wait in a header',
        'Database: instrument_readings, bucket counts per instrument, process and minute, unlogged and swept after a week',
      ],
    },
  },
  {
    date: '2026-11-21',
    area: 'Product',
    title: 'Insights: cycle time and throughput',
    brief:
      'An Insights page: how long work takes on each project and how much gets done each week, from the status changes the audit trail keeps, with the number of issues behind every figure.',
    summary:
      'A card per active project with its median cycle time, the spread behind it (half took between, one in ten took over) and how many issues it comes from, beside twelve weeks of finished issues as bars. Everything is worked out from the status changes the audit trail already keeps, on each read, and the rules are on the page: an issue is finished at its last move to done while still done, started at its first move into work, again from a reopen, and one that never moved into work is counted but not timed. Below ten finished issues a project shows its counts and says it has too few to chart, rather than drawing a guess.',
    checked:
      'Fourteen tests: a seeded history whose median, quartiles, 90th percentile and weekly counts match answers worked by hand, the rules for reopened, filed done and created in work issues, the window edge, another workspace kept out, and guests in, strangers 404. Nine tests of what the page says, short spans included. Seen in Chrome at desktop and phone widths against the compose stack. The full suite, lint, typecheck, knip and docs:links.',
    feature: {
      name: 'Insights',
      where: 'Sidebar: Insights',
      layers: [
        'Screen: a card per project with the median, its spread and the issue count, twelve weekly bars with every week read out to screen readers, and counts in words below ten',
        'API: insights.flow reads each finished issue’s status moves and works out the figures on every read',
        'Database: two partial indexes, on finished issues and on status-change events',
      ],
    },
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Alert rules, tested, with a runbook',
    brief:
      'Prometheus alert rules for errors, slow requests, the job queue, the audit stream, the live connections and the ML service, each tested in CI and explained in a runbook.',
    summary:
      'Nine alert rules, ready for Prometheus: API errors over 5%, the slowest 1% of requests over a second, a job queue backing up or a job waiting over five minutes, a job that used up its attempts, a worker that cannot read the queue, the audit stream falling behind, nobody holding a live connection while people use the API, and the ML service failing most calls. The worker now serves metrics of its own (jobs due, the oldest one’s wait, dead letters, the audit stream’s lag, and each job’s outcome by kind), and the API counts every call to the ML service by how it ended. Each rule is tested with Prometheus’s own tool in CI, once where it must fire and once where it must not, and docs/RUNBOOK.md says what each means and the first three things to check.',
    checked:
      'promtool checks the nine rules and runs their tests in CI; a threshold broken on purpose fails them. Twenty-one checks that every rule has a firing and a quiet case, a runbook section its annotation links to, and only metrics a service exports. Four tests of the worker’s metrics and the ML call count. The full suite, lint, typecheck, knip and docs:links. Not run against a real Prometheus: none runs here.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Traces through the live updates and the duplicate hints',
    brief:
      'A write’s trace now reaches the realtime gateway’s fan-out to open tabs and the ML service’s duplicate hints, so each is a span in the request that caused it.',
    summary:
      'When a change goes out live to everyone looking, the realtime gateway now records that fan-out as a span in the trace of the request that made the change: the trace travels beside the event in the database notification, and browsers still receive the event alone. When the composer asks for duplicate and priority hints, the API sends its trace to the ML service, whose request span continues it, and the ML service’s log lines are now JSON in the same shape as the others, each naming its trace. The ML service sends spans only to a collector OTEL_EXPORTER_OTLP_ENDPOINT names, through a small exporter of its own rather than one that would bring protobuf and gRPC.',
    checked:
      'One new gateway test (an issue’s creation and the fan-out to a subscribed socket share a trace, and the socket’s message carries no trace), one API test (the trace sent to the ML service), and six Python tests (a request continues the API’s trace and is named by its route, spans encode as OTLP JSON, log lines name their trace, errors are logged by name, message and stack, and a collector URL that is not http(s) stops the service). The full suite, the 106 Python tests, lint, typecheck, knip and docs:links. Not checked against a real collector.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Log lines that lead to their trace',
    brief:
      'Every service now writes structured JSON logs, each line with its service, level, and the trace and span it was written in; the API’s carry the request id too.',
    summary:
      'The API, worker, realtime gateway and MCP server now log one JSON object per line, in one shape: when, how serious, which service, the message, and the trace and span the line was written in, so a line in the logs leads to its trace and a trace to every line it wrote. The API’s lines also carry the request id that its response sends back, and its request and response lines are now written inside the request’s span, so they name the trace too. Errors are logged by their name, message and stack, never by what anyone wrote.',
    checked:
      'Three new tests: a line written inside a span names its trace and one outside does not; an error is logged by name, message and stack; a field that will not serialise keeps its line; and every line the API writes for a request carries that request’s id and the trace it continued. The full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'One trace from a request to the mail it sends',
    brief:
      'Requests, the jobs they queue and the mail those send are now traced with OpenTelemetry as one trace, from the API through the queue to the worker, and through the MCP server for agents.',
    summary:
      'Robis now records traces with OpenTelemetry. The API opens a span for every request, continuing the caller’s trace when it sends a W3C traceparent. Every job keeps the trace that queued it, so the worker’s run of that job, and any job it queues in turn, belongs to the same trace: a comment that mentions someone is one trace from the request, through the notify job, to the mail job that sends the email. An agent’s tool call through the MCP server is one trace with the API requests it makes. Spans are named by route and job kind and carry ids and status codes, never what anyone wrote. Spans go to an OpenTelemetry collector when OTEL_EXPORTER_OTLP_ENDPOINT names one, and nowhere otherwise.',
    checked:
      'Five new tests with spans kept in memory: a comment’s request, its notify job and its mail job share one trace, each a child of the last; an assignment’s job and its mail continue the request’s trace; a caller’s traceparent is continued and a malformed one ignored; and an agent’s MCP request, its tool and the API call it makes are one trace. The full suite, lint, typecheck, knip and docs:links. Not checked against a real collector: none runs here.',
  },
  {
    date: '2026-11-20',
    area: 'Security',
    title: 'Rate limits that hold across instances',
    brief:
      'Rate limits and the waits after wrong passwords are now counted in Postgres, so several API instances share one budget, and IPv6 callers count by their /64.',
    summary:
      'Every rate limit, the wrong-code counts on two-factor and the growing waits after wrong passwords used to live in each API instance’s memory, so behind several instances each allowed the whole budget. In production they are now counted in Postgres: one unlogged table, one atomic upsert per hit timed by the database’s clock, so any number of instances enforce one combined budget, with no new service. A burst of sign-in tries sent to several instances at once is still counted one by one, because each try is judged on the count before it in the same statement. IPv6 callers are counted by the /64 they are in, so a client holding a whole /64 cannot rotate inside it to slip a limit. Keys are stored hashed, so no address sits in the table in plain text. The counts have a small pool of their own with a short timeout, and a memory store behind them, so a slow or failing database loosens the limits to per instance rather than switching them off. Tests and a single instance in development keep counting in memory.',
    checked:
      'Twelve new tests: two API instances on one database refuse the fourth of three requests wherever it lands, while two in memory each count alone; two addresses in one /64 share a bucket and the next /64 has its own; the table holds no address in plain text; an unreachable store lets requests through, and a failing shared store falls back to counting in memory; a count inside a transaction lands with it; an IPv4 address inside IPv6, however spelt, counts as that address; fixed and sliding windows, clearing by address and taking back a refused try, in memory and in Postgres; and a burst of sign-in tries across two instances lets exactly the free ones through. The existing sign-in, two-factor and passkey tests, the full suite, lint, typecheck, knip and docs:links.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Celebrations, with a way to opt out',
    brief:
      'The Feed marks the week’s milestones (a project finished, a 10th issue done, a year with the team, a new teammate), with a Say well done, and never for anyone who opts out.',
    summary:
      'Under the Different shots, the Feed lists what happened in the last seven days that is worth a well done: a project with every issue closed, someone’s 10th, 25th or 50th issue done (and on up to 1,000), a year or more with the team, and a new teammate. Say well done starts a post in the composer with a few words for you to change or send; nothing is posted for you. Put one away and it stays away in that browser. Everyone can turn celebrations off for themselves on their profile, per workspace; once off, the Feed never celebrates them there, and nobody else can see which they chose. Agents are never celebrated. Nothing is stored: each celebration is worked out from the issues and memberships whenever the Feed opens.',
    feature: {
      name: 'Celebrations',
      where: 'Feed: Worth a well done; your profile: Celebrate me on the Feed',
      layers: [
        'Screen: a card per milestone with Say well done and Put away; a tickbox on your profile',
        'API: feed.celebrations works out the week’s milestones on every read; profiles.update takes celebrate, shown back to you alone',
        'Database: issues gain completed_at, kept by a trigger; memberships gain celebrate, on by default',
      ],
    },
    checked:
      'Eight new tests and two wording tests: a 10th issue, a welcome and a finished project are celebrated and the maker of the workspace is not welcomed; a project with two issues done, one finished long ago, and a milestone older than seven days are not; an anniversary shows in its week, across a new year too; someone who opts out is never celebrated, their team’s project still is, and their choice shows to them alone; a stranger gets 404. The full suite, lint, typecheck, knip and docs:links, and checked in a browser.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Project health on the Feed',
    brief:
      'The Feed shows how each project is doing, from its issues: needs a look, on track, quiet or finished, with the numbers that led there.',
    summary:
      'Above the composer on the Feed, a card for each active project: what is open, what was done in the last seven days, what is overdue or urgent, how far along it is, and a state worked out from those by rules short enough to check by eye. Needs a look means an open issue is overdue or urgent; quiet means nothing has moved for two weeks; finished means every issue is closed; otherwise it is on track. The state is always said in words, never by colour alone, overdue is judged on your own calendar as the board judges it, and each card opens its board. The cards update live as issues move, and nothing new is stored: they are worked out from the issues each time.',
    feature: {
      name: 'Project health',
      where: 'Feed: Projects',
      layers: [
        'Screen: a card per project with its state, a progress bar and the facts behind it, opening its board',
        'API: feed.projects works out each active project’s numbers and state from its issues in one query',
        'Database: issues gain completed_at, set when an issue becomes done and cleared when it leaves done, by a trigger, so no write path can forget it',
      ],
    },
    checked:
      'Seven new tests and four wording tests: done is stamped on the way to done, kept while done and cleared on the way out, whichever way an issue gets there; open, done, recent, overdue and urgent are counted and the state follows the rules in order; a project finished long ago, all cancelled, or empty is not shown; overdue follows the viewer’s today within a day of the server’s; a stranger gets 404. The full suite, lint, typecheck, knip and docs:links, and checked in a browser.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'A picture a day, from public image libraries',
    brief:
      'An agent can post an openly licensed, credited picture to the feed each day from NASA, Wikimedia Commons or Openverse, and now and then a meme.',
    summary:
      'When an admin adds an agent, they can tick Posts a picture a day. Each day that agent posts a picture to the feed from one of three public image libraries: NASA’s image library, Wikimedia Commons’ picture of the day, or Openverse. Only pictures under a licence that allows reuse with credit are used (public domain, CC0, CC BY, CC BY-SA), and every post says what it is, who made it, its licence and where it came from. Every third day, when the picture is public domain or CC0, it comes as a meme: a work-friendly caption (about the work, never about a person) drawn across its foot, with a note that the caption was added. There is no language model and no paid service: the searches come from a fixed list, nothing from the workspace is sent anywhere, and pictures are fetched over HTTPS from those libraries’ own addresses only. The agent posts through the API like anyone, so its picture is re-encoded without metadata, counts toward storage, is in the audit trail, and can be taken down by an admin.',
    feature: {
      name: 'Picture of the day',
      where: 'People, Agents: Posts a picture a day; then on the Feed',
      layers: [
        'Screen: the option when adding an agent; the picture and its credit on the Feed',
        'Worker: a scripted job, hourly, posting each chosen workspace’s picture of the day, sometimes as a meme',
        'API: the agent posts through posts.createPhoto and posts.update with a token made for the run; agents may now upload images as members do',
      ],
    },
    checked:
      'Seven new tests with canned answers shaped like each library’s API, so no test touches the network: a picture posts once a day as its agent, with its licence, source and creator, re-encoded without metadata, and the run token is revoked; nothing where no agent was chosen or from a guest agent, and no library is asked when no workspace wants a picture; a licence that does not allow reuse is passed over for another library; only a public domain picture becomes a meme, credited as changed; and only HTTPS to the libraries’ own hosts is fetched, with a redirect anywhere else refused. The full suite, lint, typecheck, knip and docs:links. Not verified against the live libraries: this machine has no general internet access.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'A weekly check-in',
    brief:
      'Once a week the Feed asks what you are working on; your answer is a post, and your profile’s Working on line.',
    summary:
      'At the top of your Feed, once a week, a single question: What are you working on this week? Answer it and it goes on the feed as a check-in, and its first line becomes the Working on line on your profile in that workspace. Not this week puts the question away until Monday. Nobody is told who has answered and who has not, there are no streaks, and guests are not asked. The week runs Monday to Sunday, in UTC.',
    feature: {
      name: 'Weekly check-in',
      where: 'The top of the Feed, once a week',
      layers: [
        'Screen: the question, a Share button and Not this week',
        'API: posts.checkIn, and whether you have answered this week on feed.list (yours alone)',
        'Data: a check-in post, and the Working on line on your membership',
      ],
    },
    checked:
      'Three new tests: an answer is a post the team sees and sets your Working on line, and only you know you answered; a guest cannot check in; and the week starts on Monday at midnight UTC. The full suite, lint, typecheck, knip and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account: the Feed asked, the answer appeared as a weekly check-in post, the question went away, and the profile’s Working on line became its first line.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Swipe through Different shots',
    brief:
      'The Feed has a small stack of the day’s Different shots: swipe right to try one, left to set it aside, tap to read it all.',
    summary:
      'Under the stories on the Feed sits a stack of up to five Different shots, newest on top with the next two showing behind it. Swipe a card right, or press its button (Open the feed, Start a document and so on), and Robis takes you there; swipe it left, or press Not now, and it is set aside, with Undo for a few seconds (or Z); tap it, or press See more, to read all of it. Every swipe has a button, and with a button focused the arrow keys swipe too, so a mouse, a finger and a keyboard all work. With reduced motion set, cards fade rather than fly. What you set aside or tried is kept in your browser only, never sent anywhere, and the stack ends: “That’s all for today”.',
    feature: {
      name: 'Different shots stack',
      where: 'The Feed, under the stories',
      layers: [
        'Screen: a stack of up to five cards that follow a drag, with Not now, See more and Try it buttons and arrow keys',
        'Data: none new; the day’s shots are stories with a Try it, and what you set aside stays in your browser',
      ],
    },
    checked:
      'Two new tests for its rules: only shots show, newest first, without those set aside, five at most; and how far a card travels decides Try it, Not now, a tap or nothing. The full suite, lint, typecheck, knip and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account and its own agent: a real drag to the left set a shot aside and offered Undo, which brought it back; a tap opened See more; the right arrow on a focused button went to the shot’s page; and setting the last one aside ended the stack with “That’s all for today”.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Different shots',
    brief:
      'An agent can post an idea a day for the team to try, as a story with a Try it button that opens that part of Robis.',
    summary:
      'When an admin adds an agent, they can now tick Posts Different shots. Once a day that agent posts a short idea as a story, from a written list (share a desk photo on the feed, add a passkey, paste a screenshot into chat, start a document, and so on), each with a Try it button that opens the place it describes. Stories marked as a different shot show that above their words. There is no language model in it and nothing is sent anywhere. The agent works through the MCP server with a token made for that one run and revoked when it ends, so its post goes through the same permissions, retry ledger and audit trail as anyone’s, and the trail names it. A workspace gets at most one shot a day however often the job runs, none with stories turned off, and none from an agent that is only a guest. A Try it can only open a place in that workspace or the account page; anything else is refused.',
    feature: {
      name: 'Different shots',
      where: 'People, Agents: Posts Different shots; then in the stories strip',
      layers: [
        'Screen: a Try it button on a different shot in the story viewer, and the option when adding an agent',
        'API: stories.createText takes a Try it, checked to stay inside Robis; agents choose a shots agent',
        'Worker: a scripted job, hourly, posting each workspace’s idea of the day through the MCP tool post_shot',
      ],
    },
    checked:
      'Five new tests: the chosen agent posts the day’s idea with its Try it once a day, the next idea the next day, and its run tokens are revoked; nothing is posted without a chosen agent, with stories off, or by a guest agent; removing the agent stops its shots; a Try it is refused for another workspace, another site, a protocol-relative path, the sign-in page and a path that climbs out, and needs both its place and its words; and every written idea opens a place in Robis. The full suite, lint, typecheck, knip and docs:links. Not yet seen in a browser: the swipe stack of shots on the Feed is the next piece.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'A feed that ends',
    brief:
      'A Feed page for the team: posts of words or photos, three reactions and comments, pictures from rooms mixed in, and a clear "You’re all caught up" where it ends.',
    summary:
      'Feed in the sidebar opens the team’s stories along the top, a box to share something (words, a photo, or both; paste a screenshot and it becomes the photo), and then what has happened since you last looked, newest first: posts, and the pictures people posted in rooms, each with a way back to its room. Then it stops: “You’re all caught up”. Anything older is behind Show earlier and never loads on its own, so the feed is something you finish rather than something that keeps you. What you posted before a visit is never new to you. A post has three reactions, Celebrate, Helpful and Support, shown as the faces of who reacted rather than as a total, and comments behind a button. Your own posts are yours to edit or delete, and an admin can take any down, each asked once more. Guests can comment but not post. Photos are stored without their location, count toward the workspace’s storage, and go with their post or workspace; deleting your account takes your photo posts and reactions with it, while your words stay under “Deleted user”, like your messages. Built from research into feeds that respect people’s time, recorded with its sources in the platform plan.',
    feature: {
      name: 'Feed',
      where: 'Feed in the sidebar of any workspace',
      layers: [
        'Screen: stories along the top, a composer, post and picture cards with reactions and comments, a caught-up card and Show earlier',
        'API: feed.list and feed.seen, posts.create, createPhoto, update and delete, comments and reactions',
        'Data: posts, post_comments and post_reactions, and where each member last caught up',
      ],
    },
    checked:
      'Eleven new tests against the API and four for the page’s own rules: words and photos post inside the workspace only, guests answer but do not post, a photo is stripped and members only and captioned by its author alone, audited without words; pictures from rooms are mixed in newest first; the feed comes a page at a time and ends, and still follows on when the last item of a page has gone; each person’s caught-up point is their own; reactions are once per person and kind, shown as who, and can be taken back; comments list, count and are yours or an admin’s to take down; a post’s photo goes with it and with its workspace; and deleting an account takes its photo posts and reactions and keeps its words. The full suite, lint, typecheck and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account: the Feed opened from the sidebar, a post and a pasted photo with a caption went up, a reaction and a comment showed, and coming back put them behind “You’re all caught up” until Show earlier. Security review: nothing critical or high; its points (exact paging, erasure, a limit on reactions) are fixed.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Pictures in chat',
    brief:
      'Paste a screenshot into the message box, or choose or take a photo, and it posts to the room as a picture.',
    summary:
      'Under the message box there are now Photo and Camera. Photo chooses one or more pictures; Camera opens the phone’s own camera, or a live preview on a desktop; and pasting a screenshot straight into the box posts it, while pasted text stays text. Each picture is its own message, shown at a size that keeps the conversation readable and opening full size in a new tab. Pictures are stored without their location, count toward the workspace’s storage, are shown to members only, and go with their message, their room or their workspace. Posting one is recorded in the workspace’s history, as every upload is, though a text message is not. They also appear in their author’s profile, beside the images they added to issues.',
    feature: {
      name: 'Pictures in chat',
      where: 'Photo, Camera, or paste, under any room’s message box',
      layers: [
        'Screen: Photo and Camera under the message box, paste into it, and pictures in the conversation',
        'API: messages.createImage and the members-only picture route; messages carry their picture',
        'Data: a picture on its message, in the storage port, removed with the message, room or workspace',
      ],
    },
    checked:
      'Seven new tests against the API: a picture posts as its own message, stripped of metadata, served to members only and refused to a stranger, and is audited; a text message still has none; a replay stores one file and what is not an image is refused; a room in another workspace is a 404; pictures count toward storage and show on their author’s profile; and the file goes with its message (taken down by its author or an admin), its room and its workspace. The full suite, lint, typecheck and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account: a screenshot pasted into the message box posted and showed in the room, text still sent as text, and a workspace tile on the home stayed put under the pointer. Security and code review: nothing critical or high; storage is now checked again with a picture’s real size, and pictures, covers and stories are served with a policy that lets nothing in them run.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Profiles',
    brief:
      'Each person has a profile in each workspace: a cover, what they do there, what they are working on, what they have been doing, and the images they have shared.',
    summary:
      'Click a name on the People page or in the chat and you see that person as this team knows them: their picture (with its ring if they have a story), a cover photo or a band drawn from their id, their role, a title such as Design lead, and a Working on line. Below are their recent work (issues, comments, projects, documents, meetings, rooms and stories, only of the kinds your role may read) and a grid of the images they added to issues, each opening its issue. A profile never shows who joined or left, changed roles or settings, agents, saved views, taking down someone else’s words, or the audit trail’s own housekeeping; a kind of event added later stays off profiles until someone decides it belongs. Your own has Edit profile: a title, a Working on line and a cover, each optional and only for this workspace, since the same person can be a different person to each team. Covers are cropped wide, stored without their location, shown to members only, and removed with the membership, when someone leaves, is removed, is an agent taken out, deletes their account, or the workspace is deleted. Anyone outside the workspace, or asking after someone not in it, gets a not-found.',
    feature: {
      name: 'Profiles',
      where: 'A name on the People page or in the chat; Edit profile on your own',
      layers: [
        'Screen: the profile page with its cover, activity and shared grid, and an editor for your own',
        'API: profiles.get, update, setCover and removeCover, and the members-only cover image',
        'Data: a title, a working-on line and a cover on each membership; activity read from the audit trail through an allow-list',
      ],
    },
    checked:
      'Fourteen new tests against the API: a profile shows a member as the workspace knows them; it is a 404 outside the workspace and for someone not in it; your own edits are trimmed, cleared by nothing, refused when too long, and audited without their words; a title in one workspace is not in another; activity shows issues, comments, projects and stories but never a saved view, a role change or a take-down, and drops stories when they are off; a profile shows only that person’s events; the grid shows their images and not anyone else’s; a cover is cropped to 1500 by 500, stripped of metadata and refused to a stranger; a new cover replaces the old file, removing it removes the file, and removing one you do not have records nothing; a file that is not an image is refused; and the cover’s file goes when its owner leaves, is removed, is an agent taken out, or the workspace is deleted. One more for live refresh of open profiles. The full suite, lint, typecheck and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account: the People page led to the profile, a title and working-on line were saved and shown, a cover chosen through the file input uploaded and showed, and a stranger’s id showed not found. Code and security reviews: nothing critical or high; their medium points (an agent’s cover left behind, a cover uploaded while leaving, unthrottled edits, take-downs on profiles) are fixed.',
  },
  {
    date: '2026-11-20',
    area: 'Product',
    title: 'Stories',
    brief:
      'Share a photo or a few words with your workspace for 24 hours: rings on faces, a full-screen viewer, and a photo taken with no signal posts itself once you are back.',
    summary:
      'Along the top of the chat there is now a strip of the team’s stories, and anyone with one has a ring round their picture there, in the chat and on the People page: in the workspace’s colour while there is something you have not seen, quiet once you have. A story is a photo (chosen, taken with the camera, or a screenshot pasted straight in) or a few words on one of five colours. Tap a ring and it plays full screen, six seconds each, then the next person: tap the right to go on, the left to go back, hold to pause, or use the arrow keys and Space; with reduced motion set, nothing plays on its own. Your own can be deleted and an admin can take anyone’s down, each asked once more first. Twenty-four hours after it was posted a story is gone from everyone at once, and a job then deletes it and its file. Photos are stored without their location. What you have seen is kept in your browser only, never sent anywhere. A photo posted with no signal is saved on the device, says so, and posts itself once, when the network is back. Guests see stories but do not post them, and an owner can turn stories off for the whole workspace from the People page, which hides them and refuses new ones until it is turned back on.',
    feature: {
      name: 'Stories',
      where: 'The top of the chat; rings on pictures; People, Stories for owners',
      layers: [
        'Screen: the strip, rings, a full-screen viewer and a composer for photos (choose, camera, paste) and words',
        'API: stories.list, createPhoto, createText and delete, the members-only image, and the owner’s switch',
        'Data: stories (expiring at 24 hours) and the workspace’s stories switch; photos in the storage port; a stories.expire job',
      ],
    },
    checked:
      'Twenty-eight new tests: sixteen against the API (metadata stripped; 404 outside the workspace and 403 for a guest posting; twenty showing at most; an offline replay storing one file and other bytes on its key refused; an expired story a 404 before the job, then row and file gone; take-downs by author and admin but not another member; the owner’s switch hiding, refusing and restoring; early refusals before a photo is read; images asked for again on each view; files gone with a member who leaves, an account and a workspace), three for the device’s queue (posted exactly once across a lost answer, let go when refused, never mistaken for an issue edit), seven for the strip and viewer order, and two for permissions and live events. The full suite, lint, typecheck and docs:links. In headless Chrome on the rebuilt stack, with a throwaway account: a words story posted from the composer and its ring showed unseen; a pasted screenshot posted with the network cut said it was saved on the device and posted once on reconnect, and not again on a second; the viewer played the words then the photo and the ring went quiet; and the owner’s switch removed the strip, the API answering 409, then brought it back. Code and security reviews: nothing critical or high; their medium points are fixed.',
  },
  {
    date: '2026-11-19',
    area: 'Security',
    title: 'Passkeys',
    brief:
      'Sign in with your phone, laptop or a security key instead of a password: no address to type, nothing a fake site can use.',
    summary:
      'Your account page has a Passkeys section: name one, give your password (and a code from your authenticator app, if two-factor is on, so a stolen session and password cannot add a way round the code), and your device asks for your fingerprint, face or PIN to make it. The sign-in page then has Sign in with a passkey, which asks for no address at all, as the passkey says whose it is. Every passkey must check who is holding the device as well as that someone is, so a passkey sign-in is two factors in itself and goes straight in, with no code after it. A passkey answers only for this site, so a look-alike page cannot borrow it. Robis keeps only its public half, the name you gave it, and when it was added and last used; the private half never leaves the device. Each challenge is answered once, a passkey whose own count of uses goes backwards is refused, an account holds up to ten, and removing one stops it at once. A workspace that requires two-factor still asks for the authenticator app: a passkey alone does not count there yet. Adding and removing them, and signing in with one, are in your account’s history, and “this was not me” from a new-browser email removes them all, as one may be the stranger’s.',
    feature: {
      name: 'Passkeys',
      where: 'Account, Passkeys; and Sign in with a passkey on the sign-in page',
      layers: [
        'Screen: a Passkeys section to add, list and remove them, and a button on the sign-in page',
        'API: passkeys.list, registerOptions, register and remove, and auth.passkeyOptions and passkeyLogin, checked with @simplewebauthn/server',
        'Data: passkeys (public key, name, use count, dates) and passkey_challenges, each spent once',
      ],
    },
    checked:
      'Sixteen new tests against a software authenticator with a real P-256 key and real signatures, so the verifier checks what a device would send: adding one needs the password and is listed without its key; with two-factor on it needs a right code too; one made without the user verified, or for another site, is refused; one account cannot finish on another’s challenge; an account stops at ten; a passkey lets its owner in with a session and the history says so; it goes straight in with two-factor on; each challenge is answered once; a sign-in without the user verified, from another site, or with its count gone back is refused; an unknown passkey, one naming another account or none, and an answer after its challenge ran out are refused; a removed passkey stops working and another account cannot remove it; and “this was not me” removes them all. The full suite, lint, typecheck and smoke:stack, and in headless Chrome with a virtual authenticator: a passkey was added from the account page, the person signed out, and Sign in with a passkey let them back in.',
  },
  {
    date: '2026-11-19',
    area: 'Security',
    title: 'An email when you sign in from a new browser',
    brief:
      'A sign-in from a browser your account has not used mails you, with a link that signs you out everywhere if it was not you.',
    summary:
      'Each browser you sign in from keeps a random cookie of its own, kept by Robis only as a hash. Signing in from one your account has not used, when it has used others, sends you an email saying which browser and when, in UTC. If it was you there is nothing to do. If not, its link opens a page with one button, Sign out everywhere: every session ends, the stranger’s with the rest, every browser is forgotten, so the very next sign-in anywhere mails you again, and the page goes on to a new password, since whoever signed in knows the old one. Opening the link alone changes nothing, so a mail scanner that follows it does no harm. The link works once, for 7 days. The browser you signed up in, and accounts from before this, are never mailed about the browser they already use. A cookie value Robis never gave out is replaced rather than trusted, and at most three alerts are mailed an hour, however often a stranger signs in. Both the alert and the sign-out are in your account’s history.',
    feature: {
      name: 'New-browser alert',
      where: 'Your inbox after a sign-in from a new browser, and the page its link opens',
      layers: [
        'Screen: /not-me, which asks before it signs out everywhere, then points to a password reset',
        'API: every sign-in notes its browser; auth.notMe ends every session and forgets every browser',
        'Data: known_devices (a hash of the browser’s cookie and when it was last seen); a one-time not_me link',
      ],
    },
    checked:
      'Nine new tests: a browser already used mails nothing, and its cookie is httpOnly and kept; one new to the account mails its owner once, naming the browser and the time, with a link that works for 7 days, and the account history says so; a made-up device cookie counts as new and is replaced rather than trusted; at most three alerts are mailed an hour; browsers not seen for over a year are removed; the link ends every session, the owner’s and the stranger’s, works once, and makes every browser new again, so the very next sign-in, even from the browser that was known, mails once; an unknown link is refused the same as a spent one; the browser names read for Chrome, Firefox and Safari, and say so when they cannot; and /not-me, like the other pages carrying a token, sends no referrer and is never cached. The full suite, lint, typecheck and smoke:stack, and in headless Chrome on the rebuilt stack: signing in from a second browser mailed the alert, and its link signed out everywhere.',
  },
  {
    date: '2026-11-19',
    area: 'Security',
    title: 'Growing waits after wrong passwords',
    brief:
      'The fifth wrong password for an address from one place starts a 30 second wait there, and each one after doubles it, up to a quarter of an hour.',
    summary:
      'The first four wrong passwords for an address cost nothing. The fifth from one place starts a 30 second wait before the next try from there, and each one after doubles it, up to 15 minutes, and a try made during the wait is refused without the password being checked at all, right or wrong. Trying a long list of likely passwords on one account then takes years rather than hours, at about a hundred tries a day, while the account’s owner, signing in from somewhere else, is not held up by it. An IPv6 address counts by its /64, the block one home or server is usually given, so moving to a fresh address for each guess gains nothing. Guesses spread over many machines meet a looser cap: past a hundred wrong passwords for one address in an hour, every try for it waits for the hour to turn. Someone with that many machines could keep an address waiting that way; a password reset lets its owner straight back in. Each try is counted before its password is checked, so a burst sent all at once cannot slip in before the first is counted. The counts are kept for the address as typed, whether or not an account has it, so a wait says nothing about who is registered. Signing in with the right password starts the counts again, and so does a password reset, since the mailed link proves the address. The sign-in page says how long to wait, and that a reset is the way round it.',
    feature: {
      name: 'Sign-in waits',
      where: 'The sign-in page, after several wrong passwords for one address',
      layers: [
        'Screen: the sign-in form says how long to wait, and that a password reset is the way round it',
        'API: auth.login refuses with 429 and Retry-After during a wait; auth.resetPassword clears it',
        'Data: none stored; counts are kept in the API’s memory, capped, as the request limits are',
      ],
    },
    checked:
      'Thirteen new tests: no wait for the first four, then 30 seconds at the fifth, doubling and never past 15 minutes; a wait runs from the last failure and is the same however the address is typed; wrong passwords from one place do not hold up the owner from another; past the hourly cap from many places, every place waits, and the cap starts afresh each hour so it never goes stale; IPv6 addresses in one /64 count as one place; failures are forgotten after an hour, the count starting again; after five wrong passwords the right one is refused too, with the wait and Retry-After; an address with no account waits just the same; ten tries sent at once give five refusals of the password and five waits; the right password before the wait starts the count again; one address waiting does not hold up another; and a password reset clears the wait. The full suite, lint, typecheck and smoke:stack on the rebuilt stack.',
  },
  {
    date: '2026-11-19',
    area: 'Security',
    title: 'Workspaces that require two-factor',
    brief:
      'An admin can require two-factor sign-in of everyone in a workspace; a member without it is told why, and how to turn it on.',
    summary:
      'A workspace’s People page now has a switch for admins: require two-factor sign-in. Turning it on needs two-factor on the admin’s own account first, so nobody turns it on and finds themselves outside. Once on, a member without two-factor is refused at every part of the workspace and on its live feed, a tab already open included, and opening it shows why, with a button to their account page to turn it on; once they have, they are let in. Until then the home, the inbox and their meetings leave that workspace out, and no email or push is sent them from it. An owner or admin of such a workspace cannot turn their own two-factor off, so it never ends up asking for what nobody running it has. Someone outside the workspace still gets not found, never the reason. Agents, which act with tokens and never sign in, are not asked, and a member can still leave. Each change is in the workspace’s audit trail.',
    feature: {
      name: 'Require two-factor',
      where:
        'A workspace’s People page, for admins; members without it see the reason on opening it',
      layers: [
        'Screen: a switch on the People page, and a page saying why and linking to the account page',
        'API: workspaces.setTwoFactorRequired, and every workspace route and the live feed refuse a member without it',
        'Data: workspaces.require_two_factor; whether a person has two-factor comes with their session',
      ],
    },
    checked:
      'Twenty new tests: an admin without two-factor cannot turn it on and is told why; with it, it turns on and the workspace says so; a member without it is refused with a clear message on the workspace, its projects, issues and channels; once they turn it on they are let in; a stranger still gets 404; a member may still leave; an agent with its token is not asked; the home, the inbox and my meetings show nothing of the workspace to the member; no mail or push is due them from it while the owner’s is, and mail already waiting for the digest is not sent either; an owner cannot turn their own off while it is required; turned off again they are let back in, and both changes are audited; a member who is not an admin may not change it; your account knows whether you have it; and the live feed refuses a member without it, and cuts off one already open, telling it why and closing it, as it now does for a member removed, while a feed still allowed is left alone. In headless Chrome on the rebuilt stack: an admin turned the switch on, and a member without two-factor opening the workspace saw the reason and the way to fix it.',
  },
  {
    date: '2026-11-19',
    area: 'Security',
    title: 'Two-factor sign-in',
    brief:
      'Turn on two-factor sign-in from your account page: after your password, Robis asks for a code from an authenticator app, or one of ten recovery codes.',
    summary:
      'Your account page can now turn on two-factor sign-in. Give your password, scan the QR code with an authenticator app (or type its key by hand), and type the first code it shows. You get ten recovery codes, shown once, for when the phone is lost. From then on, signing in asks for your password and then a code: each code works once, within its thirty seconds and one either side for a clock a little out, and each recovery code works once. Five wrong codes and the sign-in starts again from the password, a new sign-in replaces a half-done one, ten wrong codes in fifteen minutes make the account wait a few minutes wherever they come from, and changing or resetting the password ends any half-done sign-in. Making new recovery codes or turning it off asks for your password and a code, so a session left open on a borrowed computer cannot undo it. Each step is in your sign-in history. The authenticator secret is sealed with a key the server keeps outside the database, so a copy of the database alone does not give it away; recovery codes are kept only as hashes.',
    feature: {
      name: 'Two-factor sign-in',
      where: 'Your account page, under Two-factor sign-in; then the sign-in page asks for a code',
      layers: [
        'Screen: set-up with a QR code, recovery codes shown once, and a code step after the password',
        'API: twoFactor.state, setup, enable, recoveryCodes and disable, and auth.loginTwoFactor',
        'Data: two_factor (the sealed secret and the last step used), recovery_codes (hashes), sign_in_challenges (hashed, five minutes, five tries)',
      ],
    },
    checked:
      'Twenty-nine new tests. Twelve on the parts: the codes match the RFC 4226 and RFC 6238 test values, a code is taken one step either side of now and no further, only six digits count, a sealed secret opens only with its key and account and not once altered, and recovery codes are ten distinct, read loosely and refused when they are not codes. Sixteen against the API: set-up needs the password and gives a key and an address naming the username; a wrong first code turns nothing on; the password alone gives a challenge and no session; a code works once within its window and not outside it; each recovery code works once; five wrong codes end the challenge; a made-up challenge is refused; an account without it signs in as before; new codes need the password and a code and replace the old; turning it off needs both; each is in the account’s history; a new sign-in replaces the half-done one; ten wrong codes make the account wait even with the right code; and a changed password ends a half-done sign-in. One on the settings: a production API refuses the local stack’s key. A security review found no way in on a password alone; its high point, guessing codes with the password known, was answered by the per-account wait, one challenge at a time and each try counted before the code is checked. In headless Chrome on the rebuilt stack: a new account turned it on from the account page by its QR code’s key, kept ten recovery codes, signed out, was asked for a code after its password, and signed in with the next code.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Undo an agent’s change',
    brief:
      'The agents page lists what each agent changed, in plain words, with Undo while nobody has changed it since.',
    summary:
      'Admins now see what the workspace’s agents changed, newest first, each as a sentence: “Triage bot set the priority on REL-4 from none to high”, “Activity bot commented on REL-9”, linked to the issue. While a change is as the agent left it, Undo puts it back: a field returns to what it was, and a comment the agent wrote is removed. It goes through the same paths a person’s own edit takes, so the audit trail records it under the admin who pressed it, and the change counts as reverted in the agent’s record. Once someone has changed the thing since, Undo is not offered and is refused, so it never overwrites a person’s later work; a new issue an agent made is removed from its own page instead.',
    feature: {
      name: 'Agent undo',
      where: 'A workspace’s agents page, under What they changed',
      layers: [
        'Screen: each change as a sentence, linked to its issue, with Undo or why not',
        'API: agents.changes and agents.undoChange, for admins, through the idempotency ledger',
        'Data: no change; the values before and after an agent’s change were already kept',
      ],
    },
    checked:
      'Fourteen new tests. Ten against the API: a change listed with its issue, values and Undo on offer; a parent put back refused when it would make the tree go round; a change from another workspace not found; a field put back and then shown as undone; a second undo refused; never over a person’s later change; a comment the agent wrote removed; an issue the agent made left to its page; the undo in the audit trail under the person; a member who is not an admin refused and a stranger answered 404. Four on the wording. In headless Chrome on the rebuilt stack the agents page listed the triage agent’s comments with Undo and its status changes as changed since, and one Undo took that change off the list of undoable ones.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Warmer greys',
    brief:
      'The default Midnight theme moves from a blue slate to softer, warmer greys, so the work reads first.',
    summary:
      'Midnight, the theme a workspace starts with, now uses softer and warmer neutrals in place of its blue-tinted slate: the surfaces, borders and every grey of text. The accent is unchanged, and so are the other five themes. Everything stays well above the readability floor: body text at over 14 to 1 against its background, secondary text over 7 to 1 and the faintest over 5 to 1.',
    checked:
      'The theme suite’s contrast checks pass for every theme, and the faintest grey measures 5.81 to 1 on the page and 5.43 to 1 on a panel. Checked by eye in headless Chrome on the rebuilt stack, on the board, the chat and the inbox.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Priority and Other in the inbox',
    brief:
      'The inbox opens on Priority, what asks something of you, with everything else under Other, each with its unread count.',
    summary:
      'The inbox now has two tabs. Priority holds what asks something of you: where you were mentioned, an issue given to you, an invitation, and a change to a meeting you are in. Other holds what is good to know: comments on your issues and suggestions. It opens on Priority, each tab shows how many are unread, the arrow keys move between them, and Mark all read still clears both. A new kind of notification lands in Other until it is given a place, so nothing new jumps the queue.',
    checked:
      'Four new tests: the four kinds that ask something of you are Priority; comments, suggestions and any kind not yet named are Other; every kind with a setting lands in a tab; and the split keeps the order and counts each tab’s unread. In headless Chrome on the rebuilt stack, Alex’s inbox opened on Priority with his two mentions and two issues given to him, and Other showed the rest.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Today on the home',
    brief:
      'The home after signing in opens on Today: the issues assigned to you, where you were mentioned, and today’s meetings across every workspace.',
    summary:
      'The first thing after signing in is now your day. Under the greeting, three cards side by side: the open issues assigned to you, where you were mentioned (newest first, unread marked, and opening one marks it read), and today’s meetings in every workspace you are in, soonest first, with the time, the workspace, how long it is and your answer. A meeting’s Join link appears ten minutes before it starts and stays until it ends; meetings already over drop off, and today is the day where you are. The live feed becomes one line above the cards with the newest thing to happen, still live, and the ones before it under Earlier. It all still fits on one screen on a laptop or larger.',
    feature: {
      name: 'Today',
      where: 'The home after signing in, under the greeting',
      layers: [
        'Screen: Assigned to you, Mentions and Today’s meetings cards, and a one-line live strip',
        'API: meetings.mine, your meetings in a window of at most two days across the workspaces you are in',
        'Data: no change; meetings you are invited to or organise, left out once called off or once you leave the workspace',
      ],
    },
    checked:
      'Nine new tests. Six against the API: the meetings you are in from every workspace, soonest first, with the workspace and your answer; the organiser’s own, already yes; one under way counted, one outside the window or called off not; nothing from a workspace you have left; a window backwards, longer than two days or not a date refused; and 401 when signed out. Three on the day itself: midnight to midnight where the browser is, across a month and a year end, and a meeting later, soon in its last ten minutes, then under way until it ends. In headless Chrome on the rebuilt stack: the home measured one screen at 1440 by 900 and 1280 by 800, Today’s meetings showed two meetings with Join on the one about to start, and Alex’s mentions showed two unread.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Focus mode',
    brief:
      'Press the backslash key, or Focus in the top bar, to put the side panels away and leave only the board.',
    summary:
      'Focus mode puts the left rail and the chat away, so the board, or whatever page is in the middle, has the whole width. The backslash key turns it on and off from anywhere in a workspace, except while typing or with a dialog open; so do the Focus button in the top bar and Focus mode in the command palette. It is remembered on the device. The chat is put away rather than shut: Chat in the top bar, Discuss on an issue or a room opened from the palette brings everything back. On a phone, Menu still opens the left side.',
    checked:
      'Three new tests: only the backslash with nothing held turns it, the palette names it for the way it will go with its key, and the palette finds it by focus, hide sidebar or zen. In headless Chrome on the rebuilt stack: backslash hid the rail and the chat, a reload kept them hidden, backslash again brought both back, a backslash typed into the new issue field was just typed, the Focus button turned it on, and Chat left focus mode and showed the chat. The keyboard-only board test passed with the shared key check.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Discuss an issue in chat',
    brief:
      'Discuss on an issue starts a chat message about it, issue keys in chat open the issue, and each issue lists where it was talked about.',
    summary:
      'An issue and the chat are now joined by its key. Discuss, at the top of the peek and beside In chat on the issue, opens the chat with the issue’s key already in the message box, ready to finish and send. Any issue key written in a message, such as REL-4, becomes a link that opens that issue over its board; only the workspace’s own project keys count, so other words with a hyphen and a number stay plain text, and a key whose issue has gone is shown struck through. Each issue lists the newest ten messages that name it, with who wrote them, in which room and when, and choosing one opens that room. Nothing new is stored: a message names an issue simply by its key, so messages written before this count too.',
    feature: {
      name: 'Discuss in chat',
      where: 'Discuss at the top of an issue’s peek; In chat on every issue; issue keys in chat',
      layers: [
        'Screen: a Discuss button, an In chat list on the issue, and issue keys in messages as links',
        'API: issues.discussion (messages naming the key, behind the right to read rooms) and issues.byKey',
        'Data: no change; a message is matched by the key as a whole word, newest first, within the workspace',
      ],
    },
    checked:
      'Sixteen new tests. Nine against the API: messages naming the key found newest first with their rooms; a key written with leading zeros counted as the same; a longer key or a key inside a word not matched; another workspace’s rooms never searched; a stranger and an unknown issue answered 404; a long message cut to a preview; a key found in any case; an unknown or malformed key answered 404; a guest may look one up and a stranger may not. Seven on reading keys from text: only the workspace’s own project keys, whole words only, several to a message, leading zeros. In headless Chrome on the rebuilt stack: Discuss put REL-13 in the message box with the cursor ready; the message sent showed REL-13 as a link; the issue listed it under In chat with its room; and the key in chat opened the issue over its board.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Issue peek',
    brief:
      'Open an issue over the board without leaving it: click a card or press Enter, and Escape or Back takes you straight back.',
    summary:
      'Clicking a card’s title, or pressing Enter on a card, opens the issue in a sheet over the right of the board, with everything its own page has: the fields, labels, description, sub-issues, images and comments. The board stays where it was beside it, so choosing another card shows that one instead. The issue is in the address, so a peek is a link, a reload keeps it open and Back closes it. Escape or the close button shuts it and puts focus back on the card; Escape inside a confirmation or a picture closes only that. A comment not yet sent or a description being edited is asked about before the peek moves on. An issue deleted by someone else closes its peek. Open as page, or a Cmd or Ctrl click, still opens the issue on its own page, which shares the same parts.',
    feature: {
      name: 'Issue peek',
      where: 'Any board: click a card, or focus one and press Enter',
      layers: [
        'Screen: a sheet over the board with the issue’s whole detail, shared with its page',
        'Client: the issue in the address as ?issue=, live changes through the frame’s one connection',
        'Server: no API or data change',
      ],
    },
    checked:
      'The keyboard-only board test gained two checks (Enter on a card opens it over the board; Escape closes it with focus back on the card) and passed with all the rest. In headless Chrome on the rebuilt stack: a click peeked without leaving the board; another card switched it; Back went to the first, and again closed it; an unsent comment was asked about before switching, and saying no stayed; Escape in the delete confirmation left the peek open. A code review approved; its Escape, unsaved writing and deleted-elsewhere points fixed.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'The home on one screen',
    brief:
      'The home after signing in now fits on one screen on a laptop or larger, with no scrolling: the greeting, what needs you, the live feed and your workspaces.',
    summary:
      'On a screen at least 1024 pixels wide and 680 tall, the home after signing in is one screen with no page scroll. The greeting and the two-week activity chart take less height, what needs you and the live feed share the space under them and scroll inside their own cards, and your workspaces sit in one row along the bottom, scrolling sideways when there are many. A workspace tile shows its storage when the pointer is over it or it has focus. Smaller screens and phones scroll as a normal page, as everything would not fit.',
    checked:
      'In headless Chrome on the rebuilt stack, the page measured exactly the window’s height at 1440 by 900, 1280 by 800 and 1024 by 700, with all five issues that need you showing at 1280 by 800. The browser smoke test passed. Lint and typecheck clean.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'Quieter cards',
    brief:
      'Board cards drop their status menu and show a label dot, the due date and the assignee’s face, with Move and Delete appearing on hover.',
    summary:
      'Cards on the board say less, so the board reads at a glance. The status menu on every card is gone: a card changes column by dragging, by its Move button, or by the 1 to 4 keys. Labels show as a coloured dot each and the assignee as their face, on one line of the same height on every card, so nothing moves as the pointer passes; the names are in the dots’ and the face’s tooltips, read aloud to screen readers, and written out on the issue itself. Move and Delete appear when the pointer is over a card or it has focus, and always on a touch screen, where there is no hover.',
    checked:
      'In headless Chrome on the rebuilt stack, cards showed the key, title, priority, a dot per label and the assignee’s face, and Move and Delete appeared on hover. The keyboard-only board test (41 checks) passed, now reading a card’s column from the card rather than from its menu. Lint and typecheck clean.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'One place for each thing',
    brief:
      'Chat moves to the right of the board, and everything in a workspace now shows in one place only: boards and docs on the left, rooms and people at the top of the chat.',
    summary:
      'The workspace is now three parts, with nothing listed twice. On the left, quieter than the board: the boards with their open counts, the docs, and links to meetings, activity and people, each a page in the middle. Boards and docs are made from a + beside their heading. In the middle, the board or page. On the right, the chat: the open room’s name at its top opens the list of rooms and a field for a new one, and the faces beside it open everyone in the workspace, with the way to invitations, roles and agents. The tabbed panel on the right is gone, and so are the rooms and the team from the left. Drag the chat’s left edge, or use the arrow keys on it, to make it wider or narrower; the × or Ctrl ` hides it, and a Chat button in the top bar brings it back. On a phone the left side opens from Menu and the chat over the board, each closing on Escape and handing focus back to the button that opened it. A board is deleted from beside its name.',
    feature: {
      name: 'Calmer workspace frame',
      where: 'Any workspace: boards and docs on the left, chat on the right',
      layers: [
        'Screen: a left rail of boards and docs, a chat panel with a room picker and the team, and pages for meetings, activity and people',
        'Client: chat width and open state kept on the device, and one overlay behaviour for the phone menu and the chat',
        'Server: no API or data change',
      ],
    },
    checked:
      'Unit tests for the chat’s width limits and its shortcut, and for which board a workspace opens on. Full suite, lint, typecheck, knip and the link check pass. A code review and a Web Interface Guidelines audit; their points fixed, among them focus on closing, Escape and a kept Tab order in the phone overlays, a failed create that now keeps its field open with the reason, the saved chat choice no longer changed by a visit on a small window, and the board no longer jumping when the chat appears. In headless Chrome on the rebuilt stack: the board sat in the middle with the chat to its right at 1440 and 1280 pixels; rooms were listed only in the picker; Escape closed the room list and left the chat open; Meetings, Activity and People opened in the middle with the chat still beside them; on a phone the chat started closed, the menu took focus, kept Tab inside and gave focus back to Menu on Escape, the chat opened as a dialog and closed on Escape with focus back on Chat, and nothing scrolled sideways. The keyboard-only board test and the browser smoke test passed.',
  },
  {
    date: '2026-11-19',
    area: 'Product',
    title: 'The board at the centre',
    brief:
      'A workspace now opens on its board, with chat docked underneath like a terminal that you can resize, hide and bring back with Ctrl `.',
    summary:
      'Going into a workspace now opens a board: the one you last had open there, or the first project’s. The boards are listed at the top of the left rail, above the channels and the team, and moving between them keeps everything else in place. Chat sits under the board like a code editor’s terminal: a bar with the rooms that is always there, and the open room above it. Drag its top edge, or use the arrow keys on it, to make it taller or shorter; Hide folds it down to the bar, and Ctrl ` opens it with the cursor in the message box, or closes it. Its size and whether it is open are remembered on the device. The side panel of projects, docs, meetings, the team and activity opens by itself on wide screens and from the Panel button on any other, so the board keeps its four columns on a laptop. The board and the chat share one live connection. On a phone the boards and rooms become strips. Also fixed: in the Activity tab, an agent’s name and its badge left the words so narrow that they ran under the time, and an agent’s comment had its time out of line with everyone else’s.',
    feature: {
      name: 'Board-centred workspace',
      where: 'Any workspace: the board in the middle, chat docked below, boards on the left',
      layers: [
        'Screen: one frame for the workspace and its boards, a chat dock with a resizable edge, and a Panel button',
        'Client: one realtime connection shared by the board and the chat; dock size and the last board kept on the device',
        'Server: no API or data change',
      ],
    },
    checked:
      'Five new tests: the dock is never shorter than a few lines nor taller than most of the window, opens only on Ctrl and the backquote key, and a workspace opens on the board last open while it exists, else the first project not archived, else none. In headless Chrome on the rebuilt stack: Engineering opened on its Web App board with chat below, Ctrl ` hid the chat and brought it back with the cursor in the message box, choosing Backend kept the chat open, the board showed four columns at 1280 pixels wide with the panel closed, the Panel button opened it with a tab strip that does not scroll, Activity rows showed the agent’s name, badge and time on one line and what was done below, comment times lined up, and a phone showed no sideways scroll. The keyboard-only board test (41 checks) and the browser smoke test passed against the new layout.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Push notifications',
    brief:
      'Turn on push for a device from your account page, and get a prompt to open Robis when something new arrives, with nothing about it on the lock screen.',
    summary:
      'Notifications can now reach a phone or a computer as a push, following the same switches as the app and email, which gain a Push column. Turn it on for each device from your account page; the browser asks first. A push says only that something new is waiting, never what, who or where: the server sends it empty, so a lock screen and the push service in between learn nothing but that it happened. A second push replaces the first rather than piling up, and tapping it opens Robis. Signing out stops pushes to that browser, an account keeps at most ten devices, and a device the push service has let go is forgotten. Pushes are sent only to the browsers’ own push services, never to any other address. A server without push keys offers no push at all.',
    feature: {
      name: 'Web push',
      where: 'Your account page, under Notifications: a Push column and a switch for this device',
      layers: [
        'Screen: the device switch, a Push column, and the service worker’s fixed prompt',
        'API: push.key, pushSubscriptions.add and pushSubscriptions.remove',
        'Data: push_subscriptions (an endpoint per browser, no keys) and notifications.pushed_at; signed with VAPID, no push library',
      ],
    },
    checked:
      'Eighteen new tests: only the browsers’ own push services are taken, over https, with no look-alike host, address or port; the VAPID signature names the service, expires within a day and verifies with the public key, and halves of two different pairs are caught at start-up; a device is added once, removed only by its owner, moves to whoever subscribes it next, and an account keeps at most ten; a notification pings each device with no content at all and a Topic that folds waiting pings into one; a job run again after it went pings nobody twice; a device the service calls gone or malformed is forgotten, a refusal of the server’s own key keeps it and is not retried, and a service that is down is tried again with an error that never names the device; push off for a kind sends nothing; and a kind off everywhere makes nothing on any channel. In headless Chrome on the stack rebuilt with a throwaway key pair, the account page showed the Push column and the device switch, turning it on subscribed the browser, a push handed to the service worker showed only “Something new is waiting for you”, a second replaced the first, a reload kept it on, and signing out unsubscribed the browser.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Notifications by email',
    brief:
      'Get mentions by email as they happen and everything else in one summary a day, each with a link that stops it without signing in.',
    summary:
      'Notifications now reach you by email too, following the same switches on your account page, which gains an Email column. A mention is emailed as it happens. Everything else waits for one summary a day, sent from 08:00 UTC, listing each update with a link to it. Past ten mention emails in an hour, further mentions wait for the summary, so a busy thread cannot fill your inbox. Every email ends with a link that stops that kind of email without signing in: it opens a page saying what it will stop, and a button does it, so a mail scanner opening the link changes nothing. The link works once and lasts sixty days, and mail clients can offer it as their own unsubscribe button. Turning email off for a kind, even after something was made, stops it being sent. Mail goes only to an address you have confirmed. Names, titles and comments are put into the email as plain single lines, so nothing anyone writes can pass as part of the email itself.',
    feature: {
      name: 'Notification email',
      where:
        'Your inbox; the Email column on your account page; the link at the foot of each email',
      layers: [
        'Screen: an Email column in the notification settings, and a page that stops emails from a link',
        'API: unsubscribe.preview and unsubscribe.confirm, which need only the link’s token',
        'Data: notifications.email_due and emailed_at, email_digests (one a person a day) and unsubscribe_tokens (hashed, used once)',
      ],
    },
    checked:
      'Nineteen new tests: a mention is emailed at once with its issue, its words and a way to stop, but not with mentions off by email nor to an address never confirmed; past ten an hour, mentions wait for the summary; the summary waits for its hour, sends one email a day, carries later news the next day, never repeats a mention already mailed, and leaves out a kind turned off since; a digest job retried three times sends one email; an unsubscribe link says what it stops, works without signing in, turns off email alone, works once, and a made-up one does nothing; a kind turned off everywhere makes no inbox entry and no email at once or in the summary; and the email text keeps names, titles and comments on one line, without control or direction-changing characters, so none can forge the footer, with no line breaks reaching a header. In headless Chrome on the rebuilt stack, a mention reached the mail server with an unsubscribe link; signed out, the link’s page named Mentions, its button stopped them, the token left the address and a second visit said the link was spent; and the account showed mentions off by email and still on in the app.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Choose what you hear about',
    brief:
      'Turn each kind of notification on or off from your account, and hear when you are given an issue, someone comments on yours, or a meeting you are in moves.',
    summary:
      'Your account page now has a Notifications section listing every kind of notification, each with its own switch: mentions, issues given to you, comments on your issues, meeting changes and suggestions. Three of those are new. You now hear when someone else makes you an issue’s assignee, when anyone but you comments on an issue you filed or are assigned, and when a meeting you are in is moved, retitled or called off. Turning a kind off means it is never made, and a change is saved as you make it. Some things are told once rather than many times: an issue handed back and forth, or a meeting moved again and again, tells you once every ten minutes, and a save that changes nothing, or only the agenda, tells nobody. Someone mentioned in a comment on their own issue hears once, as the mention. A comment written by an agent (the triage agent writes one on every new issue) tells only the people it mentions, and agents are never told anything, having no inbox to read. Invitations to a workspace always reach you. Email and push come next, and will follow the same switches.',
    feature: {
      name: 'Notification settings',
      where: 'Your account page, under Notifications; new kinds show in the inbox',
      layers: [
        'Screen: a switch for each kind on the account page, and inbox entries for assignments, comments on your issues and meeting changes',
        'API: notificationSettings.get and notificationSettings.set; the inbox leaves out kinds turned off in the app',
        'Data: notification_settings (what each person turned off) and notifications.in_app; every notification goes through one gate that reads them',
      ],
    },
    checked:
      'Twenty-seven new tests: every kind starts on everywhere, one channel of one kind turns off and on again and is yours alone, and an unknown kind or channel is refused; being given an issue, or filed one already assigned, is a notification while taking it yourself is not, and a job run three times tells you once; a comment tells the issue’s filer and assignee but not its writer, once if they were mentioned, still when mentions are off, and not at all when an agent wrote it; moving or retitling a meeting tells its attendees but not the mover, cancelling does too, and a save that changes nothing or only the agenda tells nobody; an issue handed back and forth five times tells its assignee once; a kind off everywhere makes nothing, one off in the app stays out of the inbox and its count, and one off leaves the others alone; the inbox wording and links for each kind; and hidden notifications are pruned after 90 days. In headless Chrome on the rebuilt stack, the account page listed all five kinds, a switch turned off survived a reload, an issue given to another account reached its inbox as “gave you”, and the settings fit a phone with no sideways scroll.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'The board by keyboard',
    brief:
      'Run the whole board from the keyboard: single keys to file, move between, change, select and delete issues, and a list of them on the question mark key.',
    summary:
      'The board now answers to single keys. C files an issue, J and K move down and up a column, H and L across, and Enter opens the card you are on. 1 to 4 move it to Todo, In Progress, In Review or Done, M picks it up to move by arrow keys, X selects it for a change to several, and Delete or Backspace asks to delete it. F jumps to the filters, V to saved views (or the filters while there are none), the slash key opens the command palette, and the question mark shows every key on one page. Each key is offered only to someone who may use the button it stands for, so a guest can move around, open and filter but not change anything, and the help lists only what you can do. Keys rest while you type in a field and while a dialog is open, a held key does not repeat a change, a card picked up is put back if you move away from it, and Escape leaves the new issue field. A test in the build now does every board action with the keyboard alone.',
    feature: {
      name: 'Board keyboard shortcuts',
      where: 'Any board: press ? for the list, or Shortcuts beside Select issues',
      layers: [
        'Screen: cards that take focus, single-key shortcuts, and a help dialog of them',
        'API: no change; every key reaches the same endpoints as its button',
        'Data: no change; the shortcuts table shares the buttons’ permission checks',
      ],
    },
    checked:
      'Eleven new tests: which key means what in either case, none with Ctrl, Cmd or Alt held; moving between cards down, up and across, skipping empty columns and stopping at the ends; and the help lists a key for a role exactly when its button shows, a guest keeping only moving, opening, filtering and help. A new keyboard-only browser test, run in the build against the containers, signs up a fresh account and, with key events alone: files three issues; moves between them; moves one to In Progress and back to Todo by lifting it; selects two and moves both to Done in one change; filters by status; saves a view, picks it and deletes it; clears the filter from the command palette; deletes an issue after confirming; opens one and comes back with Ctrl K; and opens and closes the help. All 41 of its checks passed on the rebuilt stack, and the browser smoke test still passes.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'A command palette',
    brief:
      'Press Ctrl K or Cmd K anywhere in a workspace to find an issue, a document, a channel or a person, or to file an issue, open a board or change the open issue’s status.',
    summary:
      'Every workspace page now has a command palette. Press Ctrl K, or Cmd K on a Mac, or the shortcut shown in the search field, and start typing. It finds issues and documents by what they say, boards, channels and people by name, and lists what you can do from where you are: file a new issue, open a board, and on an issue’s page move it to another status. Arrows move through the list, Enter chooses, and Escape steps back or closes. A person leads to the issues assigned to them, on the board you are on or one you pick. Each action makes the same check as its button, so it is only offered to someone who may take it: a guest sees no New issue and no Change status. Search now matches the word you are still typing from its third letter, so “pipe” already finds “pipeline”, in the palette and the search box alike.',
    feature: {
      name: 'Command palette',
      where: 'Ctrl K or Cmd K on any workspace page, or the shortcut in the top bar’s search field',
      layers: [
        'Screen: a palette over the page with grouped results, second lists for choices, and the keys it answers to',
        'API: search.workspace matches the last word typed as the start of a word, and stops a search that runs long',
        'Data: no new tables; one table of actions to permissions is shared by the buttons and the palette',
      ],
    },
    checked:
      'Fifty-one new tests: what was typed picks and orders commands, every word must appear and accents do not matter; a command is shown to a role exactly when its button is, for every role and action, and a guest files, changes and deletes nothing; boards, channels, people and search results each lead to the right address; and search matches a word still being typed but not a finished one, an earlier one, one inside an open quote or an exclusion, or one under three letters, keeps an “or” meaning or, and drops a NUL rather than failing. In headless Chrome on the rebuilt stack, with the keyboard only: Ctrl K opened the palette with focus in its field; “authen” found the Safari authentication issue and Enter opened it; its status was changed to Done and back, once by typing and once through the list of statuses, with Escape stepping back out of that list first; a channel opened from the palette, and the first one again after another, the address left clean each time; New issue focused the board’s field, and from the workspace page opened a board ready to type; and the palette fits a phone with no sideways scroll.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Due dates and sub-issues',
    brief:
      'Give an issue a day it is due, shown on its card as it nears and once it passes, and break an issue into sub-issues in the same project.',
    summary:
      'An issue can now have a due day, set from its page. The card on the board and the issue page say how near it is: due today, tomorrow or in a few days, a date further off, or how many days overdue, louder as it nears. Done and cancelled work is never called overdue. A due day is a calendar day, not a moment, so it is the same day for everyone whatever their time zone. An issue can also be part of another in the same project: pick its parent from the issue page, or add sub-issues straight from the parent, which lists them with how many are done. An issue is never part of itself or of one of its own sub-issues, and two moves at once cannot make such a loop between them. A tree goes at most 50 deep. Deleting a parent leaves its sub-issues standing on their own, and an agent’s changes to a due day or a parent are judged later like its other edits.',
    feature: {
      name: 'Due dates and sub-issues',
      where:
        'An issue’s page, under Due and Part of, and its Sub-issues section; due days show on board cards',
      layers: [
        'Screen: a due day field and a chip on cards, a parent picker, and a sub-issues list with a quick add',
        'API: dueOn and parentId on issues.create, issues.update and the list; issues.get adds the parent and sub-issues',
        'Data: issues.due_on (a date) and issues.parent_id (same project, never itself, cleared when the parent goes)',
      ],
    },
    checked:
      'Fifteen new tests: a due day is set, listed and cleared, and something that is not a day, or a year no calendar here uses, is refused; a sub-issue names its parent and the parent lists it; moving under another issue and setting free are audited; an issue is never its own parent nor its descendant’s child, and two opposite moves at once let exactly one through; a sub-issue stays in its parent’s project and workspace; a tree goes at most 50 deep; sub-issues stand alone when the parent is deleted; and due days read as today, tomorrow, in N days, a date, or overdue by N days, never overdue once done, on the viewer’s own calendar. In headless Chrome on the rebuilt stack a due day set to yesterday read “Overdue by 1 day” on the issue and its card, a sub-issue added from the parent was listed with “0 of 1 done” and named its parent on its own page, and the issue page fits a phone with no sideways scroll.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'A page of search results',
    brief:
      'Press Enter in the search box for every match on its own page, narrowed to issues, documents or comments, with the matched words marked.',
    summary:
      'Search now has a results page. Press Enter in the search box, or pick All results under its list, to see up to fifty matches instead of twenty, and narrow them to issues, documents or comments with the tabs above. The query and the tab live in the address, so a search can be sent as a link. Each result shows an excerpt with the matched words marked. Excerpts now come from the server as plain pieces of text with the matches flagged, rather than as text with tags in it, so what someone wrote is shown exactly as written: a literal “&amp;” in an issue no longer turns into “&”, and nothing in the text can pose as a match.',
    feature: {
      name: 'Search results',
      where: 'Press Enter in the workspace search box, or open /workspaces/<id>/search',
      layers: [
        'Screen: a results page with tabs for each kind, a live count, and marked excerpts; the search box links to it',
        'API: search.workspace takes a type and a limit, and returns excerpts as text pieces with the matches flagged',
        'Data: no new tables; the full-text query marks matches with its own delimiters',
      ],
    },
    checked:
      'Six new tests: an excerpt comes back as text pieces with only the matched word flagged; text with planted delimiters or tag-shaped words cannot fake a match and an “&amp;” comes back as written; results narrow to one kind and a page of more is allowed while an unknown kind or a limit past fifty is refused; and the links lead a document to itself and an issue or comment to its issue, with the query and kind carried in the address. The other nineteen search tests still pass. In headless Chrome on the rebuilt stack, Enter in the search box opened the page with 7 results for “export”, each match marked; the Comments tab narrowed it to 3; a query with no match said so; and the page fits a phone with no sideways scroll.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Change many issues at once',
    brief:
      'Pick cards on the board and move, prioritise, assign, label or delete them together; anything you may not change is left alone and named.',
    summary:
      'The board has a Select issues mode: tick cards, then move them to a column, set their priority or assignee, put a label on or take one off, or delete them, all in one go. Each issue is judged on its own. One you may not change, one that is gone, one already that way or one at the label limit is left alone, and the board says how many were left and why rather than failing the rest. Everything that does change is one transaction with one audit entry per issue, written by the same code as changing a single issue, and a retried request with the same key is not applied twice. An agent changes at most 25 issues at once and deletes one at a time, so its runs stay reviewable call by call. Changing many issues needs a connection; the board says so when there is none.',
    feature: {
      name: 'Bulk changes',
      where: 'A project’s board: Select issues, then the bar above the columns',
      layers: [
        'Screen: Select issues, a pick box on each synced card, and a bar of actions with a plain summary of what changed and what was left',
        'API: issues.bulk, judging each issue on its own and reporting the ones it skipped with a reason',
        'Data: no new tables; the same issue, label and audit writes as single changes',
      ],
    },
    checked:
      'Fourteen tests: a bulk status change moves every issue with one audit event each; a guest’s bulk change skips every issue as not theirs to change and changes none; another workspace’s issue and a malformed id are skipped as not found while the rest change; an issue already that way is reported as unchanged; a label goes on and comes off, and another workspace’s label is refused; a bulk delete is audited per issue and a replay with the same key does nothing twice; an empty list and more than a hundred ids are refused; assigning and unassigning work and an agent is refused as assignee; an issue named twice, in either case, counts once; an issue at the label limit is left alone; a guest naming an unknown label learns only that it may not; an agent records itself as delegate, may not delete in bulk and is held to 25; and the summary counts what was left by reason.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Board filters and saved views',
    brief:
      'Narrow the board by status, priority, assignee or label, share it as a link, and keep a filter by name for the whole workspace.',
    summary:
      'The board now has a filter bar: status, priority, assignee and label, each one narrowing what the board shows. The filter lives in the address, so a filtered board can be sent as a link and comes back after a reload; since every issue is already on the device, filtering works with no connection too. Members can name the current filter and keep it as a saved view, which everyone in the workspace then sees in a list above the board. A view may only name this workspace’s labels and people, names and filters are unique in a project, and making or deleting one is in the audit trail. The issue list in the API takes priority and label filters as well.',
    feature: {
      name: 'Board filters and saved views',
      where: 'A project’s board, above the columns',
      layers: [
        'Screen: a filter bar with four filters, Clear filters, a saved views list and Save view',
        'API: savedViews.list, savedViews.create and savedViews.delete, and priority and label filters on issues.list',
        'Data: saved_views (a name unique per project and the validated filter)',
      ],
    },
    checked:
      'Fourteen tests: the issue list narrows by priority, by label and by both; saved views keep a filter and list by name for a guest too; names are unique whatever their case, and two views cannot keep the same filter; an empty filter is not saved; a filter naming another workspace’s label or person, or a priority that does not exist, is refused; a guest may not make or delete a view; deleting is audited, works once, and another workspace gets a 404. The URL helpers read back what they write, drop invalid values, and never change the filter they are given. In headless Chrome on the rebuilt stack, filtering by priority narrowed 10 cards to 1 and put it in the address, the filter survived a reload, a saved view was picked from the list, the bar wrapped at phone width with no sideways scroll, and deleting the view went through the confirm dialog.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Labels on issues',
    brief:
      'Make labels in six fixed colours, put them on issues from the issue page, and see them as chips on the board.',
    summary:
      'A workspace can now have labels: a name, unique whatever its case, and one of six colours chosen so every label reads on every theme. Members make and delete them; anyone who may edit an issue sets its labels from the issue page, where a new label can be made in place. The board shows each card’s labels as chips. Deleting a label takes it off every issue. Each change is in the audit trail, and an issue can only carry its own workspace’s labels.',
    feature: {
      name: 'Labels',
      where: 'An issue’s page, under Labels; chips appear on the board',
      layers: [
        'Screen: Edit labels on the issue page, with a field to make one, and chips on board cards',
        'API: labels.list, labels.create, labels.delete and issues.setLabels, with each issue’s label ids on the list',
        'Data: labels (name unique per workspace, colour from a fixed palette) and issue_labels',
      ],
    },
    checked:
      'Six tests: labels are made with a palette colour and listed by name, an unknown colour is refused, names are unique whatever their case, a guest may not make one, an issue’s labels are set exactly and audited, another workspace’s label is refused, and deleting a label takes it off its issues. In headless Chrome on the rebuilt stack a label made from the issue page appeared as a chip on its card on the board.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'Cards move by dragging, or by keyboard',
    brief:
      'Drag a card within or between columns, or lift it with Space and move it with the arrow keys; it works offline like every other change.',
    summary:
      'Cards on the board can now be dragged to a new place in their column or to another column. From the keyboard, a card’s Move button lifts it with Space or Enter, the arrow keys carry it up, down and across, Space drops it and Escape puts it back, with each step read out. Every card has a position key that sorts between its neighbours, so moving one card writes only that card. A move is an ordinary edit and goes through the offline queue, so a card moved with no connection stays where it was put and lands there when the connection returns. Existing boards keep the order they had.',
    checked:
      'A test moves a card offline to the top, checks the queue holds it, reconnects, and finds the server and the board agree on the new place. Others check that a new issue goes to the top, a move changes that issue alone, a malformed position is refused, and where a dropped card lands between, above, below and beside a card made offline. The migration gives existing issues positions in their old order.',
  },
  {
    date: '2026-11-18',
    area: 'Product',
    title: 'A page of what the agents did',
    brief:
      'Admins see each agent’s latest runs call by call, how many of its changes people kept, edited or reverted, and how the hints fare in use.',
    summary:
      'Agents at work is a page for a workspace’s admins, reached from the agents list. It shows, per agent, how many of its changes people kept, edited or reverted once they were a week old, and how many are still too new to judge, as counts with a share beside them and never a share alone. Below are its latest runs: open one to see each call it made, which tool, whether it worked, was refused or failed, and how many milliseconds it took. Last, how often people used or set aside the composer’s hints, beside the duplicate finder’s offline evaluation and labelled as a different measurement. It works on a phone, where the counts scroll sideways in their own frame.',
    feature: {
      name: 'Agents at work',
      where:
        'A workspace’s side panel, under Team, then Agents, then See what they did (admins only)',
      layers: [
        'Screen: per-agent kept, edited, reverted and pending counts; latest runs that open to their steps; hint figures beside the offline evaluation',
        'API: agents.activity and suggestions.stats, for admins and owners only',
        'Data: agent_runs, agent_steps, agent_changes and suggestion_feedback, kept 90 days (feedback a year)',
      ],
    },
    checked:
      'Tests: the page’s answer gives the latest runs step by step and the per-agent counts after a person reverted an agent’s change, a stranger gets a 404, and an agent cannot add hint feedback. In headless Chrome on the rebuilt stack the page showed a triage run’s four calls with their outcomes and times, the agent’s separate call, and its pending changes, at desktop and phone widths with no sideways scroll. A security review led to the runs being read in three queries rather than one per run, and to agents being refused from the hint figures.',
  },
  {
    date: '2026-11-18',
    area: 'ML',
    title: 'The composer’s hints are measured in use',
    brief:
      'Using or setting aside a duplicate or priority hint is counted, without naming anyone, beside the offline evaluation it differs from.',
    summary:
      'The composer’s hints now have a Not this and a Not a duplicate button, and using a hint, by pressing Use or opening a suggested duplicate, is counted too. Each count records only the kind of hint, what was done with it and its score: nobody is named, because this measures the hints and not the people. An admin sees how often each kind was used or set aside, beside the duplicate finder’s offline evaluation (precision 0.79, 15 of 19 hints, on a labelled set), labelled as a different measurement: one is people at work, the other a set of pairs judged by hand. Priority suggestions have no offline evaluation to show beside theirs.',
    checked:
      'Six tests: feedback is recorded without a user, a stranger gets a 404 and a bad kind a 400, one person is limited to 60 a minute, the figures match a seeded set of 3 and 5 duplicate and 4 and 1 priority accepts and dismisses, the offline figures shown are the ones robis-ml’s README reports (a test reads it), and the figures are for admins only.',
  },
  {
    date: '2026-11-18',
    area: 'Security',
    title: 'Whether people kept what an agent did',
    brief:
      'Each change an agent makes is judged after seven days: kept, edited by a person, or reverted, from the values before and after.',
    summary:
      'The honest measure of an agent is what people did with its work. Each change an agent makes to an issue, and each issue or comment it adds, is stored with the value before and after. Seven days later the worker looks again: if the agent’s value is still there the change was kept, if the earlier value is back or the thing was deleted it was reverted, and anything else counts as edited. The audit trail could not answer this by itself, because it records which fields changed and not their values, so an undo and an edit look the same there. Runs, steps and judgements are kept for 90 days, and hint feedback for a year.',
    checked:
      'Eight tests, judged by the worker’s own database account: an agent’s status change that a person sets back shows as reverted; one left alone is kept and one changed again is edited; nothing is judged before seven days; an issue the agent filed and a person deleted is reverted; a comment an admin removed is reverted; a person’s own edits record nothing; and runs with their steps and old judgements are pruned after 90 days.',
  },
  {
    date: '2026-11-18',
    area: 'Security',
    title: 'Every call an agent makes is recorded',
    brief:
      'Each agent call in its workspace becomes a step of a run: the tool, whether it worked or was refused, and how long it took; the MCP server has metrics too.',
    summary:
      'The first part of watching agents. Every call an agent makes in its own workspace is recorded once it has been answered, as a step in a run: which tool made it, whether it succeeded, was refused or failed, its status and how long it took. Nothing it sent or wrote is stored. A triage run is exactly one run, because it works with a token made for that run; another agent’s calls are grouped by the run id its client sends, or else into runs that end after half an hour of quiet. The MCP server also counts its tool calls and times them for Prometheus, labelled only by tool and outcome. A page to read all this comes next.',
    checked:
      'Thirteen tests: a direct call is named by its route, a refusal is a denied step, a call into another workspace is not recorded there, a person’s call is not a step, tools are named through the MCP server, calls close together share a run and a quiet spell starts a new one, each triage run is its own, and a client’s run id cannot pass for a triage run. A database review led to grants for the worker, indexes for the prune and the run lookup, and fewer writes per call. On the rebuilt stack the smoke test’s agent calls appeared as steps with their tools and outcomes.',
  },
  {
    date: '2026-11-17',
    area: 'ML',
    title: 'An optional one-line summary on triage comments',
    brief:
      'With a provider key set and a workspace’s consent, the triage agent adds a one-line summary from a language model; without either, nothing is sent anywhere.',
    summary:
      'The triage agent can now begin its comment with a one-sentence summary of the issue, written by a small language model. It is off twice over: the server needs a provider key, and an admin must turn it on for the workspace when choosing the triage agent, because each new issue’s title and description are then sent to a paid third-party service. The setting says so where it is chosen. The issue text is passed to the model as quoted data, never as instructions, and what comes back is cut to one plain line, labelled as written by a language model and unchecked. A refusal, a timeout or an outage costs the summary, never the comment.',
    checked:
      'Eight tests, run with no key and no network: summaries are off unless chosen, the summarizer is never asked in a workspace that did not opt in even when one is configured, the summary line appears when it did, a failing summarizer still leaves the comment, removing the triage agent turns summaries off, and the provider port asks the small default model at low effort and returns one line, or nothing on a refusal or an error. A security review led to a cap of 200 summaries per workspace a day, a summary remembered per issue so a retried run does not pay twice, the issue text capped and escaped so it cannot close its quoting, errors logged by name only, and the line labelled as machine-written and unchecked; each has a test. Not checked here: a call to the real service, which needs a key this machine does not have.',
  },
  {
    date: '2026-11-17',
    area: 'Product',
    title: 'Agents are marked wherever they appear',
    brief:
      'An Agent mark beside every agent in the team list, comments, activity and an issue’s delegate; admins add agents and their tokens from the Team panel.',
    summary:
      'Anything an agent does now says so. Its name carries an Agent mark in the sidebar’s team list, the member list, on its comments and in the activity feed, and an issue an agent has worked on shows it as the delegate beside the person assigned, who is always a person: agents are not offered as assignees. Admins add agents from the Team panel, as a member or a guest, optionally as the workspace’s triage agent. A new token is shown once, with a button to copy it, and is kept nowhere afterwards; tokens can be revoked one by one after a second click, and removing an agent stops all of them.',
    feature: {
      name: 'Agents in a workspace',
      where: 'A workspace’s side panel, under Team, then Agents (admins only)',
      layers: [
        'Screen: an Agents list under the members, a form to add one, a token shown once with Copy, Revoke with a confirming second click',
        'API: agent routes for admins, and answers that carry who is an agent: member kind, comment author kind, activity actor kind, issue delegate',
        'Data: users.kind, agent_tokens kept as hashes, issues.delegate_id, workspaces.triage_agent_id',
      ],
    },
    checked:
      'A test checks that comments and activity entries made by an agent say so and that its placeholder address is never shown. In headless Chrome on the rebuilt stack, an admin added an agent with triage from the Team panel: the token appeared once with Copy, the agent appeared marked in the sidebar, the member list and the agents list, and its triage comment on a new issue carried the mark. The panel was checked against the web interface guidelines, which led to a confirming second click on Revoke and a progress label on Add.',
  },
  {
    date: '2026-11-17',
    area: 'ML',
    title: 'A triage agent that suggests and changes nothing',
    brief:
      'A workspace can choose a triage agent; on each new issue it comments likely duplicates and a priority with their scores, and leaves every field to people.',
    summary:
      'When an admin adds an agent, they can make it the workspace’s triage agent. From then on, each new issue gets a comment from it within a second or so: the issues it may duplicate with their similarity, and the priority the model suggests with its score, or how many triaged issues the model still needs before it will suggest one. It never sets the priority or anything else, and says so in the comment: it advises exactly as the composer does while a person writes. It has no model of its own and no language model. It works as any agent does, through the MCP server, with a token made for that one run, good for five minutes and revoked when the run ends, so the audit trail names it and its permissions are those of its role.',
    checked:
      'Fourteen tests: the comment’s wording for a suggestion, for a model still learning, with and without a summary line; a new issue is queued only in a workspace with a triage agent and not when the agent filed it; a run comments as the agent, leaves the priority alone and revokes its token; a job run twice comments once; a removed agent stops triaging. A security review led to narrower database rights for the worker, a trigger that makes revoking a token final, deletion of old run tokens, and titles kept to one line in the comment; each has a test. On the rebuilt stack, filing an issue produced the agent’s comment in about half a second, with the real model’s answer. What is left open is listed in the platform plan.',
  },
  {
    date: '2026-11-17',
    area: 'Product',
    title: 'Agents work through an MCP server',
    brief:
      'An agent connects at /mcp with its token and can search, read, file and update issues, and comment, as itself and no more.',
    summary:
      'Robis now speaks the Model Context Protocol, so an agent built on any MCP client can work in a workspace. It connects to /mcp with the workspace in the path and its token, and gets six tools: search, list projects, read an issue with its comments, file an issue, change one’s title, description or status, and comment. Priority and assignee are left to people. The server holds no authority of its own: every tool is a call to the API with the agent’s own token, so the API decides what is allowed and records what happened, exactly as for a person. Every write takes a key, and sending the same key again does not repeat it. It runs as its own small service with no database access and no secrets.',
    checked:
      'Thirteen tests drive it with the protocol’s own client: the tool list; filing, editing, commenting, reading and searching as the agent; a retried issue and comment with the same key happen once; a guest agent’s refused write carries the same status and code a guest person gets; another workspace is a 404; a revoked token is refused on the next call. A security review asked for unexpected errors to stop naming internal addresses, a 64 KB request cap, and refusing malformed tokens and browser pages early; each is done and tested. On the rebuilt stack, an agent commented through /mcp at the edge proxy, and its image holds neither the API’s web framework nor its image library. Its 92 packages are MIT, ISC or BSD licensed.',
  },
  {
    date: '2026-11-17',
    area: 'Security',
    title: 'Agents can join a workspace, on a short leash',
    brief:
      'Admins add an agent as a member or guest with a token shown once; it acts through the same permissions, retries and audit trail as anyone.',
    summary:
      'The first part of agents as teammates. An admin adds an agent to a workspace as a member or a guest, never higher, and gets a token for it, shown once and kept only as a hash. With the token the agent can do in that workspace what its role allows and nothing else: outside it, it is answered exactly as a stranger is, and it has no account to sign in to. Everything it does is recorded as done by an agent, and an issue it touches names it as the delegate while a person stays the assignee. Revoking a token stops it on the next call. Editing an issue and posting a comment now go through the retry ledger too, so a repeated call never posts twice. The MCP server and the triage agent that use this come next.',
    checked:
      'Tests written alongside the code, 29 in all: an agent outside its workspace gets the same 404 and body a stranger does, and a guest agent the same 403 a guest person does; a repeated issue, comment or edit happens once; a revoked token fails on the very next call while another keeps working; an agent cannot sign in, be invited elsewhere, be made an admin, be an assignee or leave on its own. A security review found the retry ledger would have kept new token secrets; those two answers now stay out of it, and a test checks no secret is stored. The stack and browser smoke tests pass on the rebuilt stack, and the full suite passes.',
  },
  {
    date: '2026-11-16',
    area: 'Site',
    title: 'A page that does not start says why',
    brief:
      'The browser check now reports how long each page took to start, and for one that never does, what it was waiting on.',
    summary:
      'About one CI run in five, the browser check finds the landing page has not started within 15 seconds over HTTPS, though the next page starts in under a second. This week’s scheduled run was one of them. It could not be made to happen here: ten fresh browsers started the page in about 0.15 seconds, still under 1.6 seconds with the processor slowed twenty times, and three full runs of the check over HTTPS passed. So the check now says how long each page took, and when one does not start, it records what the page threw, which requests failed or were blocked, which were still open, and which took longest. The next failure will name its cause instead of only reporting it.',
    checked:
      'Run over HTTPS against the production stack, every page reported its time (about 0.9 seconds each) and the check passed. With the app’s main script blocked on purpose, the report named the page’s state, its slowest requests and the blocked script. Not yet known: the cause of the CI failures, which waits on the next one.',
  },
  {
    date: '2026-11-02',
    area: 'Product',
    title: 'An edited issue keeps its assignee’s name',
    brief:
      'After an edit made on the board synced, the card lost the assignee’s name until the next full refresh; it keeps it now.',
    summary:
      'Changing an issue’s status or title on the board, online or off, goes through the sync queue. When the change reached the server, the board stored the server’s answer as the card, and that answer names the assignee by id only, so the card showed nobody until the board next refreshed in full. The card now keeps the name it had when the assignee is the same person. If someone reassigned the issue elsewhere in the meantime, the card shows no name, never the previous person’s, until the refresh brings the new one.',
    checked:
      'Three new tests, written to fail first: the name survives an edit once it syncs; it is cleared rather than kept wrong when the answer names a different assignee, and the next refresh brings the new name; and an issue created on the device has an empty assignee, not a missing one. The test stand-in for the server now answers exactly as the API does, which is why the old tests never saw this. The web app’s sync now uses the typed API contracts, so the compiler checks the answers’ shape. The sync tests, typecheck, lint and the unused code check pass.',
  },
  {
    date: '2026-10-31',
    area: 'Security',
    title: 'Base images are re-pinned on a schedule',
    brief:
      'Dependabot proposes new base image digests weekly and CI rebuilds and scans every Monday; the security upgrade step stays until a new base scans clean.',
    summary:
      'Each container starts from a base image pinned by digest. The pins were written in a form Dependabot cannot read, so nothing ever proposed a newer one, and a vulnerability published after the last push went unseen until the next. The pins are now plain lines Dependabot updates, it proposes new digests every week, and CI rebuilds and scans every image each Monday with or without a push. The plan was also to stop applying Debian’s security updates during the build and rely on re-pinning alone. That was not done: the newest Bun base image still has three critical findings with a fix, which only the update step removes.',
    checked:
      'A test fails if any image starts from a base that is not a literal name, version and digest, if Dependabot stops covering them, or if CI loses its schedule; against the files as they were, it failed on the pins and the schedule. The newest digests were looked up for both bases (the pins were current) and scanned with the same scanner and settings as CI: the Python base had no critical findings, the Bun base had three, all fixed by the update step. A security review of the change found that a push could cancel the weekly run and that cached layers could hide new fixes; the weekly run now has its own group and builds without the cache, and the test covers both. Dependabot’s first run proposed new Bun and Python versions as well as digests, including Python 3.15 where the tests run on 3.11; it is now limited to digests, and a test holds it there.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'Each topic is written in one place',
    brief:
      'Status, known gaps and what is not being built live in the roadmap alone; stale lines saying account events are not recorded are corrected.',
    summary:
      'Where Robis stands was written in four documents, and they had drifted: the app summary still listed storage quotas as missing weeks after they shipped, and the platform plan still said sign-ins were not recorded and that accounts could not be deleted. Now the roadmap holds status, the known gaps, what waits on legal review and what is deliberately not being built; the architecture notes hold the reasoning and the app summary the inventory, and both link to the roadmap. The roadmap also states the rule that keeps it so: when a feature lands, search the docs for anything still calling it missing.',
    checked:
      'A test refuses a status, gaps, legal review or not-doing section in any document but the roadmap; run against the documents as they were, it finds the four that were there. Each corrected line was checked against the code: the account trail’s event types, the account deletion test, and the storage drivers. Every relative link still resolves, and the full suite passes.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'What’s new is written from one list',
    brief:
      'The README’s Latest and docs/WHATS_NEW.md are generated from the site’s changelog, and CI refuses them out of date.',
    summary:
      'What has shipped was written three times: in the site’s changelog, in the README’s Latest, and in the What’s new document, each by hand, with a test checking only that the titles matched. Each entry now carries its own one-line brief, and one command writes both lists from the changelog, between markers, leaving the text around them alone. The 56 existing briefs were moved across word for word.',
    checked:
      'A test fails unless both files read exactly as the generator writes them, and another shows that adding an entry leaves both out of date until they are rewritten. The moved briefs were compared word by word with the old document: same words, same order, only the line breaks changed. The full suite, lint and the unused code check pass.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'Unused code is found, and refused',
    brief: 'Dead definitions removed; CI checks for unused files, exports and dependencies.',
    summary:
      'Eleven database relation definitions that no query used, a status helper, a request type and six response types were removed, and about twenty names that were only used inside their own file stopped being exported. A check for unused files, exports and dependencies now runs on every push, so dead code is caught when it appears rather than in a review months later.',
    checked:
      'The check (Knip, ISC licensed, pinned) reports nothing on the repository, and fails on a planted unused export; CI also runs it against a small sample with a known unused export and requires it to fail. Typecheck, lint and the full suite pass.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'Screenshots are kept once, as WebP',
    brief:
      'One copy of each at display size, written by the screenshot script; the web build no longer converts images.',
    summary:
      'Five screenshots were stored twice, once for the README and once for the landing page, and every one was a full-size PNG. Each is now kept once, as WebP at the widest any page shows it: the three the landing uses live with the site, and the README points at them. The still screenshots went from 7.1 MB to 1.2 MB. The screenshot script now writes WebP itself, so the web build no longer converts images, and the web app no longer depends on an image library at all.',
    checked:
      'A test fails if any committed image is not WebP, if two image files are identical, if any is wider than the landing shows it, or if the README, the docs or the landing refer to an image that is not committed. Another test confirms the web app declares no image library. The full suite, lint and typecheck pass, and the production build runs without the conversion step.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'The landing loads its heavy parts as you reach them',
    brief: 'The field and the live demo are separate downloads, fetched near the screen.',
    summary:
      'The moving field behind the landing and the live two-editor demo were part of the page’s first load, though the demo sits well below the fold. Each is now its own download, fetched after the page is usable and only once its spot comes within 200 pixels of the screen. The demo’s space is held at its real height while it loads, so nothing below it jumps. With reduced motion turned on, the field still draws one still frame and the demo still does not animate.',
    checked:
      'A test refuses any landing file that imports the field or the demo directly, so neither can slip back into the first load. In headless Chrome on the rebuilt stack, the field drew at the top, the demo was absent until scrolled near and then appeared, its held space measured the same 299 pixels as the demo itself, and the closing field drew at the bottom. The browser smoke test passed. Honestly: with the processor slowed six times, the page became interactive in about the same time as before, so the gain is in what the first load carries, not a faster measured start.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'The benchmark counts what a write costs afterwards',
    brief: '14 follow-up reads per write across 50 open boards; figures refreshed.',
    summary:
      'The load harness measured how fast a write reached every open client, but not what happened next: each open board then reads its issues again. Now each simulated client acts as an open board, scoped to its project and coalescing as the web app does, and the report counts the follow-up reads each write causes and times them. Across 50 open boards a write costs 14 reads, where it would cost 50 without coalescing. The harness had also stopped measuring anything since pictures became required: its test accounts had none, so every request was refused. They have one now, and the published figures are refreshed from three new runs.',
    checked:
      'Three default runs: zero errors, 29,500 of 29,500 receipts delivered, 14.0 follow-up reads per write, a follow-up read at 24.4 ms p50, and about 3,600 requests a second, which is slower than the earlier published 4,400; the machine was busy and the difference is recorded rather than explained away. The README, the landing page and the architecture notes now quote these runs.',
  },
  {
    date: '2026-10-31',
    area: 'Security',
    title: 'Image uploads hold their line',
    brief:
      'A capped line for decoding, a 503 with Retry-After past it, and the upload limit checked before the bytes arrive.',
    summary:
      'Pictures are decoded two at a time, because a decode can take a lot of memory. Three things are firmer now. A finished decode hands its turn straight to the next upload in line, so a newcomer arriving at that instant can never make it three. The line itself is capped at eight: past that, an upload is told the service is busy and when to try again, instead of being held in memory without end. And the per-minute upload limit is checked with the size, before the image is received, so an upload over the limit is refused without its bytes being read.',
    checked:
      'Tests prove that however decodes overlap, and with each finished one asking for another at once, no more than two ever run together; that a full line refuses the next request at once; that an upload while every turn and place in line is taken is answered 503 with Retry-After; and that the upload past the per-minute limit is a 429. The full suite passes, and on the rebuilt stack the smoke test’s picture and image uploads went through.',
  },
  {
    date: '2026-10-31',
    area: 'Security',
    title: 'Old records are let go on a schedule',
    brief: 'Retry records replay for 30 days, read notifications go after 90.',
    summary:
      'Two tables only ever grew. The record that lets a retried change be recognised as a repeat, rather than done twice, was kept forever; it now replays for 30 days, which covers a long time offline with room to spare, and is then forgotten. Notifications you have read are removed 90 days after you read them; unread ones stay until you read them. Both are removed by the background worker’s hourly cleanup, which was granted only the two deletions it needs.',
    checked:
      'Tests prove the replay window is 30 days, that a retried change inside it still returns the original answer after the cleanup runs, that a key older than the window is forgotten, and that only notifications read more than 90 days ago are removed, unread and recently read ones kept. The cleanup in the tests runs as the worker’s own database account, so a missing grant would fail them. The full suite passes.',
  },
  {
    date: '2026-10-31',
    area: 'Site',
    title: 'Indexes for the work that runs on a clock',
    brief: 'A small index over pending jobs only, and one for removing expired sessions.',
    summary:
      'The background worker looks for due jobs, and once an hour expired sessions are removed. The jobs index covered every job ever run, finished ones included, which is most of the table in time; it is replaced by one over pending jobs only, by when they are due, which stays small however many jobs have finished. Expired sessions are now found through an index on when they expire, rather than by reading every session.',
    checked:
      'Tests prove the new jobs index covers due times for pending jobs only and the old one is gone, that the claim query uses it, and that removing expired sessions uses the new sessions index. The migration tool reads the history without complaint, and the full suite passes on the migrated database.',
  },
  {
    date: '2026-10-31',
    area: 'Security',
    title: 'One query to know who you are and where you are',
    brief: 'The session and your workspace role come from one database query.',
    summary:
      'Every request inside a workspace used to ask the database twice before doing anything: once for who the session belongs to, and once for that person’s role in the workspace. Now both come from one query, which joins the membership onto the session lookup for the workspace in the address. The access rules are the same: a stranger still gets not found, a member without the permission still gets forbidden, and an expired or idle session still counts as signed out.',
    checked:
      'Tests prove a member reading a workspace costs one query for the session and the membership together, with no second membership lookup; a stranger is still refused with not found from that one query; and a route with no workspace still looks up the session alone. The full suite, which covers every access rule, passes; the change had a security review; and the stack and browser smoke tests passed on the rebuilt stack.',
  },
  {
    date: '2026-10-31',
    area: 'ML',
    title: 'One call for both composer hints',
    brief: 'Duplicate hints and the suggested priority come from one request and one model load.',
    summary:
      'While you type a new issue’s title, the composer shows issues it may duplicate and suggests a priority. The two hints used to ask separately, and the API asked the suggestion service separately for each, so every settled title cost two round trips and two loads of the workspace’s models. Now one route answers both, the service fits or fetches the workspace’s models once for that answer, and the two hints share it. A malformed half of the answer costs only that hint, and a failing service still means no hints rather than an error.',
    checked:
      'Tests prove the route answers both hints from one call to the service, passes a refusal through with its counts, asks only about the caller’s own workspace, refuses non-members and the signed-out without calling the service, rejects a blank or missing title, and degrades to no hints when the service fails; the API’s client makes one request to the combined endpoint and keeps one half when the other is malformed; and the service’s combined answer matches its separate endpoints from one fit. In headless Chrome against the running stack, typing a title into the composer sent one request to the API and one to the service.',
  },
  {
    date: '2026-10-30',
    area: 'Product',
    title: 'Mail goes out the moment it is queued',
    brief: 'Queueing a job wakes the worker at once; it no longer polls every second.',
    summary:
      'The background worker used to look for work once a second, so a sign-up link or a password reset waited up to a second before it was even started, and an idle worker asked the database every second for nothing. Now queueing a job wakes the worker straight away, through a database notification sent in the same transaction: it arrives when the job can be seen, and never for a job that was rolled back. The worker still looks every 30 seconds, for anything due later or a notification it missed. While it waits, it keeps telling the health check it is alive, but only while its database was reachable at its last look.',
    checked:
      'Tests prove a queued job starts within 100 ms, a job queued in a transaction does not start before the commit and starts within 100 ms after it, mail jobs (which are queued their own way) wake the worker too, an idle worker keeps its heartbeat without asking the database for work, one whose database is gone stops beating, and no code inserts a job without waking the worker. On the rebuilt stack the smoke test’s emailed sign-up link arrived in 53 ms, where it took about a second before, and the idle worker stayed healthy past its 30-second check.',
  },
  {
    date: '2026-10-30',
    area: 'Product',
    title: 'Editing together works across gateways',
    brief:
      'Gateways tell each other which stored edit to read, so editors on different gateways see each other live.',
    summary:
      'Two people writing in the same document only saw each other’s words live if their browsers happened to be connected to the same live gateway. With more than one gateway running, one could type and the other see nothing until a reload. Now each gateway stores what its own editors write, as it always has, and tells the other gateways which stored update to read; a gateway with the document open reads it and passes it to its editors. The notice carries only ids, because an edit can be far larger than a database notification may be, and an edit already folded into the document’s snapshot is read from the snapshot instead.',
    checked:
      'A new test starts two gateways, connects one editor to each, opens one document on both, and proves text typed through the first gateway reaches the editor on the second. It runs as the gateway’s own database account, so no new grant was needed. The full suite passes, and on the rebuilt stack the stack and browser smoke tests passed with no relay errors in the gateway’s log.',
  },
  {
    date: '2026-10-30',
    area: 'Product',
    title: 'The live connection sends only what a page shows',
    brief: 'Pages name their project, issue or channel, and the gateway sends only those events.',
    summary:
      'Every open page used to receive every live event in its workspace, then throw most of them away. Now a page tells the gateway what it shows: a board names its project, an issue page its issue, the workspace view the workspace and the open channel. The gateway then sends only the events about those, so a board never hears a chat message and a channel never hears another project’s board. Scopes only narrow what a member already receives; they never widen access. A page that names nothing, like the home, still hears everything in the workspace.',
    checked:
      'Tests prove a socket scoped to a project hears that project’s issues and nothing of chat or other projects, a socket scoped to a channel hears its messages and nothing of boards, a socket that names nothing hears everything, and a malformed list of scopes is refused while the earlier scopes stay. In headless Chrome on the rebuilt stack, an open board’s socket received only the new issue in its own project, while a chat message and an issue in the workspace’s other project never reached it. The full suite and the browser smoke test pass.',
  },
  {
    date: '2026-10-30',
    area: 'Product',
    title: 'A board reads only when its issues change',
    brief:
      'No more reading on every chat message or every five seconds; bursts of events are handled once.',
    summary:
      'An open board used to read its whole issue list again on every live event in the workspace, a chat message included, and every five seconds besides. Now it reads only when an issue in its own project is filed, changed or deleted, or when the live connection comes back after a gap; the five-second timer only retries changes made offline, and only when there are some. An issue page refreshes only for its own issue, comments and images. Events that arrive within 150 ms of each other are handled once, so a teammate moving five cards is one read rather than five. A new issue now also refreshes the project list, which it did not before.',
    checked:
      'Tests prove a chat message causes no board sync and no issue refresh; a board pulls for its own project’s issues only; an issue page for its own issue, comments and images only; a new issue makes its project’s issues and the project list stale; and events within the window flush once, together. In headless Chrome against the running stack, an open board made no reads in seven idle seconds and none in seven seconds after three chat messages, and three issues filed in a burst appeared after a single read. The full suite passes.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'Every route described once',
    brief:
      'One definition per route types the API, the web app and a generated [OpenAPI document](openapi.json); describing them found and fixed real drift between what the API sent and what the web app expected.',
    summary:
      'A route used to be described three times: by the API handler, by a type the web app wrote by hand, and nowhere for anyone else. Now each of the 81 JSON routes is described once, in the shared package, with what it accepts and what it answers. The API serves it from that description, so its input is checked before the handler runs and its answer goes out through the same description, so a field nobody listed is never sent. The web app calls it from the same description, so its types cannot drift from what the API sends, and an OpenAPI document is generated from it. The two routes that answer with image bytes are listed apart, with that reason. Describing them found real drift: an edited issue answered without its key, a created or renamed document answered with its stored editing state and its search copy, created issues and messages carried their search vectors, the sign-in and sign-up answers were typed as the whole account when they carry only the public part, and a notification about no one thing was typed as always naming one. Each answer now matches its description, and the web app’s types match the answers.',
    checked:
      'Tests prove every described route is served and every served route is described or listed apart with its reason; that a workspace answer carries exactly the fields its description names; that an updated issue answers with its key and no search vector; that a document answer never carries its stored state; that a handler answering with the wrong shape is a server error rather than a reply, and is also a type error; that bad input is refused before the handler; that paths are encoded; and that docs/openapi.json is exactly what the descriptions generate. Asking for a reset link still answers the same for a malformed address. The full suite passes, the web app builds against the derived types, the account routes had a security review, and the stack and browser smoke tests passed on the rebuilt stack.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'The database library is current',
    brief: 'Drizzle 0.38 to 0.45, with error codes read through its new error wrapping.',
    summary:
      'Drizzle, the library every service uses to talk to Postgres, moves from 0.38 to 0.45, with its migration tool from 0.30 to 0.31. The one change that could have hurt quietly is that Drizzle now wraps a failed query in an error of its own, with the database’s error inside it: code that looked for the database’s error code on the outside would have stopped noticing, for example, that a username had just been taken by someone else. That code now looks through the wrapping, and was changed and released first, on the old version, so the upgrade itself changes nothing else.',
    checked:
      'A new test proves a unique violation and a missing reference are still recognised by their database codes through the wrapping, and that an unrelated error has none. The migration tool reads all 32 existing migrations and their history without complaint. Tests that check why the database refused something (permission denied, the audit trail’s append-only rule, its truncation guard and its key format) now read the database’s own message from inside the wrapping, and all pass. The full suite passes on the new version.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'CI installs exactly what is locked, and runs the Python tests',
    brief:
      'Frozen installs, a Python 3.11 job from a hashed lock, and caching for downloads and image layers.',
    summary:
      'Continuous integration now refuses an out-of-date lockfile instead of quietly resolving new versions, and the duplicate and priority service’s Python tests run on every push, on the Python version it ships with, from a locked set where every package is checked against its hash. Downloads and image layers are cached between runs, so an unchanged dependency or build step is restored rather than fetched or rebuilt again.',
    checked:
      'The locked Python test set was installed into a clean Python 3.11 environment with every hash required. The cached image build was tried locally on a fresh builder: the layers were exported, the builder emptied, and the rebuild restored its steps from the exported cache; with no cache present yet, the build still succeeds. The lockfile already records every platform’s native packages, which was the old reason CI could not install frozen. The new jobs’ first run on GitHub is the remaining check.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'One image library, and none in the web app',
    brief:
      "One sharp version across the repository; the landing's screenshots are WebP made at build, and the web image carries no image library.",
    summary:
      'The API resizes uploads with sharp, and the web app used to carry a second copy that Next.js loads to resize pictures on each request. Now there is one version of sharp, the current one, across the repository. The landing’s screenshots are converted to WebP at the size the page shows them, once, before each build, and the web app serves them as they are, so its image no longer holds an image library at all. Each screenshot is about a quarter of the size of the picture it replaces.',
    checked:
      'Tests prove the lockfile resolves sharp to a single version with matching native binaries, that Next is set to serve images as they are, and that the landing asks only for WebP files that each have a source to be made from. The image check now also looks inside the web image: it found sharp there before and finds none after. The API’s image tests pass on the new version, and the full suite passes. On the rebuilt stack every service came up healthy and the stack and browser smoke tests passed.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'Every package lists what it uses',
    brief:
      'The top level installs only tooling; the tests and scripts are packages that declare their imports, checked in CI.',
    summary:
      'The repository’s top level used to install the database driver, the web server, the image library and every one of its own packages, so the tests and scripts worked whether or not anything declared what they used. It now installs only the tools that run across everything: the formatter, the type checker and the runtime’s types. The tests and the scripts are packages of their own that list what they import, and nothing reaches into another package by a relative path.',
    checked:
      'A new test reads every source file in the repository and fails on an import its package does not declare, or a relative import that leaves its package, and checks that the top level holds only the three tools. It found 11 tests reaching into the web app and 2 into the scripts by path, and 19 packages installed at the top level; all are fixed, and planted examples of each mistake are caught. It runs in CI. The full suite passes, every image builds from the locked dependencies, and on the rebuilt stack the image, stack and browser smoke tests passed.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'Each image carries only its own service',
    brief:
      "The gateway and worker images no longer hold the API's web server or image library, and CI checks each image after building it.",
    summary:
      'The API, the live gateway and the worker used to share one dependency install, so every image carried everything any of them needed. Each now installs only its own service’s packages: the gateway and the worker no longer carry the API’s web server or its native image library, and each is about 70 MB smaller. Fewer packages in an image is less to patch and less for a scanner to find.',
    checked:
      'A new check, run in CI right after the images are built, looks inside each image: the gateway and worker images must hold no sharp and no Fastify, and the API image must hold both, which shows the search would find them. It failed on the old images, which carried both, and passes on the new ones. On the rebuilt stack the migrator and seed exited cleanly, every service came up healthy, and the stack and browser smoke tests passed.',
  },
  {
    date: '2026-10-29',
    area: 'Site',
    title: 'No service reaches into another',
    brief:
      'File storage is a package of its own, the worker no longer depends on the API, and a test in CI refuses any import from one service into another.',
    summary:
      'Where uploaded files are kept, on disk or in any S3-compatible store, is now a package of its own that the API and the worker both use. Before, the worker borrowed it from inside the API, so the worker depended on the whole API package, its web server and its image library included. Now no service imports another: the API, the live gateway and the worker share code only through packages made for sharing, so each can be built, deployed and scaled on its own.',
    checked:
      'A new test reads every source file and package manifest of the three services and fails on any import of another service, by package name or by relative path; it failed on the worker before the move and passes after, and a planted example of each kind of import is caught. It runs in CI with the suite. The full suite passes, and on the rebuilt stack the smoke test stored an image in S3 with the worker running from the new package.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'Every workspace has a storage limit',
    brief:
      'Each workspace can store up to 1 GB of images; an upload past it is refused before it is read, and owners see the usage on the home.',
    summary:
      'Each workspace can now store up to 1 GB of images. An upload that would go past it is refused before any of it is read, with a message saying an owner can make room by deleting old images, so one workspace cannot fill the disk for everyone. Owners see how much is used on the workspace’s tile on the home, as a thin bar in the workspace’s colour with the figures beside it; other members are not shown it.',
    checked:
      'Tests prove an upload goes through while there is room, is refused with 413 and storage_quota_exceeded once the workspace is within a few bytes of its limit, and that someone outside the workspace still gets the usual not found rather than learning its usage; and that the home overview reports usage to owners and nothing to a member. The full suite passes.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'Delete your own account',
    brief:
      'Delete your account from Account settings, with your password and a choice for each workspace you own; your details are removed and your work stays under "Deleted user".',
    summary:
      'Account settings now let you delete your account yourself. You confirm with your password, and for each workspace you own you choose: hand it to one of its members, who becomes its owner, or delete it with everything in it. Then every session ends, your name, email, username, picture and password are removed, and your picture’s file is deleted; what you wrote in workspaces that stay is kept under “Deleted user”. Your details in the audit trail are erased by the erasure tool’s own account, which the deletion asks for, since the app itself is not allowed to erase. The erasure design is a draft for legal review.',
    checked:
      'Tests prove deletion needs the right password, refuses until every workspace you alone own has a decision, hands a workspace only to a member and makes them owner, deletes a chosen workspace and queues its files for removal, ends every session so the account cannot sign in again, keeps your work under Deleted user, and, once the erasure has run, leaves no column of any table holding your email, name or username. Walked in headless Chrome: a new account signed up, deleted itself from Account, landed on the front page and could not sign in again.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'Erasure has its own key, and leaves a receipt',
    brief:
      "Only `audit:erase`'s own account can blank the audit trail's personal fields, and each erasure records counts and a commitment, never the person.",
    summary:
      'Blanking a person’s details out of the audit trail used to be something the app’s own database account could do. Now only the erasure tool’s own account can, and the app cannot read or write the record of erasures either. Each erasure, done in one step, removes the person’s fields and former usernames and writes a receipt: when it happened, how many records it changed, and a commitment to whom that names nobody on its own. The tool prints a one-time value to keep with the request; with it, the receipt proves which request it answered. The erasure design is a draft for legal review.',
    checked:
      'Tests prove the app’s account is refused any change to the personal fields and any read or write of the erasure record; that the erasure account can erase but its attempt to rewrite rather than blank is refused by the trail’s own trigger, and every other column is out of its reach; and that an erasure blanks every field, records the counts, and stores a commitment that matches the person and the printed value while the record itself contains neither.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'A database account per service',
    brief:
      'The gateway and the worker each connect as their own database account, granted only what their code does.',
    summary:
      'The live gateway and the background worker no longer share the app’s database account. Each connects as its own, granted only what its code does: the gateway can check a session and a membership and keep documents in step, and the worker can run its jobs, send its mail and notifications, tidy up expired records and stream the audit trail. Neither can change an issue, a person or a membership, and the worker reads the audit trail without being able to alter it. With the duplicate service’s read-only account, every service now has the narrowest access it can work with.',
    checked:
      'The gateway’s and the worker’s own test suites now run as their accounts, so a grant either needs and lacks fails a test; finding the gaps that way added exactly what compaction, the nudge scan and the audit stream use. New tests prove the gateway is refused changes to issues, people and memberships and any read of the audit trail or the job queue, and the worker is refused changes to issues, people, memberships and the audit trail and any read of document contents. The full suite passes, and on the rebuilt stack the migrator made all four accounts and both smoke tests passed with the services running as them.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'The ML service can read one view, and nothing else',
    brief:
      'The duplicate and priority service has a database account that can read one view of issue fields, owned by the migrations, and nothing else.',
    summary:
      'The duplicate and priority service used to connect with the same database account as the rest of the app, which could read and change nearly every table. It now has an account of its own that can read one view, made by the migrations, holding only the issue fields its models use: no other table, and no writing at all. A column added to issues later stays out of its reach until someone adds it to the view on purpose. The service’s own notes no longer claim a setting it chooses for itself is enforced by the database.',
    checked:
      'Tests prove the view has exactly the columns the service reads, and that its account can read the view but is refused the issues, users and sessions tables and any change to the view. The service’s 96 Python tests pass against the view, and on the rebuilt stack, running as that account, it still found the duplicate of a seeded issue.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'The whole stack tested as production runs it',
    brief:
      'CI now also runs the stack in production mode: HTTPS through the proxy with a throwaway certificate, mail over TLS, a fresh audit key and no demo data, driven by the same end-to-end and browser tests.',
    summary:
      'Every push now also runs the whole container stack in production mode: every service told it is production, the edge proxy serving HTTPS with a throwaway certificate made for that run, mail sent over TLS because plain mail is refused, a fresh signing key for the audit trail, and no demo data. The same end-to-end and browser tests then drive it, so a rule that only applies in production (a Secure host-only cookie, HSTS, an https web address, encrypted mail) is exercised before anything is deployed, not first discovered after.',
    checked:
      'Run locally and added to CI: the stack came up healthy in production mode behind HTTPS; the end-to-end test signed up from the emailed link (which the worker could only send over TLS), checked the session cookie is the __Host- one, joined the live socket, created an issue and uploaded an image; and the browser test loaded every page with no security policy violation. The development stack is unchanged and still tested first.',
  },
  {
    date: '2026-10-29',
    area: 'Security',
    title: 'One address for the whole app',
    brief:
      'The app, the API and the live gateway share one address behind an edge proxy: one web image runs anywhere, a production build pointing at localhost is refused, and no other site is allowed to read the API. See [DEPLOY.md](DEPLOY.md).',
    summary:
      'The web app, the API and the live gateway now sit behind one address: an edge proxy serves the app at /, the API at /api and the gateway at /ws. The web app holds no addresses of its own, so one built image runs anywhere, and a production build that points at localhost is refused. With one origin the API no longer tells any other site it may read its answers, and only the proxy is reachable from outside; the API, gateway and everything behind them are on the private network. A new deployment guide sets out the layout and how many database connections each service needs.',
    checked:
      'Tests prove a production build refuses a localhost API or gateway address and accepts relative or real ones, and that no API response or preflight grants another site access. The stack smoke test signed up, joined the live socket over /ws, created an issue and uploaded an image, all through the proxy, and the browser smoke test loaded every page under the security policy through it.',
  },
  {
    date: '2026-10-23',
    area: 'Product',
    title: 'A live river of your team’s two weeks',
    brief:
      'Two weeks of activity as a river, one band per workspace in its colour; hover a day for counts, and each live change ripples from today.',
    summary:
      'The signed-in home has a picture of its own now, instead of the landing page’s field: two weeks of your team’s activity as a river, one band per workspace in its theme’s colour, stacked, so you can see when the team was busy and where. Hover a day for each workspace’s count; when a teammate changes something, a ripple goes out from today’s edge of that workspace’s band. Behind it, an aurora in the colours of the time of day. Rising numbers show a small +1, tiles lean toward the pointer, feed lines carry their workspace’s colour and assigned issues their status colours. The demo has three workspaces in three themes. Still under reduced motion.',
    checked:
      'Tests prove the river stacks each workspace on the ones before it, that its curves never dip below zero or rise above the peak, and the palette for each part of the day. Headless Chrome watched a teammate’s change arrive live and checked the phone layout, reduced motion and the security policy. The demo seed adds the two new workspaces to an existing demo account without touching anything else, and a full reseed now only deletes workspaces the demo accounts created.',
  },
  {
    date: '2026-10-23',
    area: 'Product',
    title: 'A live home after you sign in',
    brief:
      "The first page after signing in now greets you over the landing's field of points, which ripples with your teammates' changes, and shows what is assigned to you, a live feed, and a tile per workspace with its open issues, activity and who is here now.",
    summary:
      'The page you land on after signing in used to be a plain list of workspace names. Now it greets you over the same moving field of points as the landing page, and that field reacts to your own workspaces: every change a teammate makes sends a ring across it, it quickens while someone else is here and greys if the connection drops. Below it, the open issues assigned to you, a live feed of what is happening, and a tile for each workspace with its open issues, two weeks of activity, who is in it and who is here right now, and what happened last. Tiles pulse when their workspace changes, and the numbers count to their new values. Everything is still under reduced motion, works from the keyboard and fits a phone.',
    checked:
      'Tests prove the new overview counts open issues and two weeks of activity, lists the open issues assigned to you newest first with the true total beyond five, names the latest action without a comment’s text, and includes only workspaces you are in, even if an issue there is still assigned to you after you leave. Headless Chrome signed in as the demo owner, watched a teammate open an issue from another session arrive in the feed and pulse its tile, and checked the phone layout, reduced motion and that the page raises no security policy violation; the browser smoke test in CI now loads it too.',
  },
  {
    date: '2026-10-23',
    area: 'Security',
    title: 'One configuration loader that fails closed',
    brief:
      'Every service and command-line tool reads its settings the same way, and in production a missing database or web address, or a plain-http one, stops it at start-up instead of falling back to localhost.',
    summary:
      'The API, the realtime gateway, the worker and every command-line tool now read their settings through one loader with one set of rules. The environment must be named; nothing guesses. In production nothing falls back to a local default: a missing database address or web address, or a web address that is not https, stops the service at start-up with every problem listed, instead of quietly connecting to localhost or mailing links nobody can open. Before, the command-line tools fell back to a local database even in production, and the gateway to a local web address.',
    checked:
      'Tests prove the loader refuses an unset environment, uses local defaults only outside production, refuses a missing or plain-http web address and a missing database in production, requires the owner’s own address for migrations in production and refuses a service given only that one, never repeats a rejected web address (it may hold a password), and reports every problem at once. Every entry point, the API, gateway, worker and five command-line tools, is started in production with no database and must refuse, naming it; the five tools did not before. Each runs without the developer’s own .env file, so it cannot supply the answer.',
  },
  {
    date: '2026-10-23',
    area: 'Site',
    title: 'The demo account is ready in the container stack',
    brief:
      'The stack now seeds a demo account (its sign-in is in docs/GETTING_STARTED.md) as owner of a populated workspace, with a confirmed address and a picture, so it can be tried without signing up.',
    summary:
      'Starting the container stack now creates the demo accounts, so it can be tried without signing up: a demo account, whose sign-in is in docs/GETTING_STARTED.md, owner of an Engineering workspace with projects, issues, channels and a team of three. The demo people start with a confirmed address and a picture, so signing in goes straight to the workspace. It happens once: later starts leave the accounts and anything changed in them alone. The demo password is refused in production, as before.',
    checked:
      'On the rebuilt stack, the seed ran on first start and reported four people, two projects and ten issues; a second start reported the owner already there and changed nothing; and in headless Chrome, signing in through the form as the demo account landed in the Engineering workspace as owner, with no welcome screen. The stack and browser smoke tests and the CI health check, which now expects the seed to have exited cleanly, all pass.',
  },
  {
    date: '2026-10-23',
    area: 'Security',
    title: 'A strict security policy for every page',
    brief:
      'Pages run only scripts the server stamped for that response, so injected script cannot run; nothing may frame Robis; HTTPS is pinned in production; and only the camera is allowed, for Robis itself. A browser test in CI loads the real pages and fails on any violation.',
    summary:
      'Every page now carries a Content-Security-Policy that runs only the scripts the server stamped with a fresh one-time value, so a script or event handler slipped into a page cannot run. Nothing may show Robis inside a frame, which stops clickjacking. Browsers are told to use HTTPS only, the camera is allowed for Robis itself (the welcome screen takes a picture) and every other powerful feature, such as the microphone and location, is turned off. The sign-up page now gets the same no-referrer, no-store treatment as the reset and verification pages, and the offline cache never keeps a page carrying a one-time link. Next.js is now on 15.5.28, which fixes a critical flaw in image optimisation.',
    checked:
      'Tests pin the policy: scripts only by nonce with strict-dynamic, no unsafe-inline or eval outside development, frame-ancestors none, connections only to the app, the API and the gateway, the camera for this origin only, and HSTS in production only, for this host; and that every API response forbids running script, framing and sniffing. A new browser smoke test, run in CI against the container stack, loads the landing, sign-in, sign-up, intro, How it works and What’s new pages and a signed-in workspace in Chrome and fails on any policy violation; it found zod probing for eval, now switched off in the browser. It also serves a page with a script and an onclick handler injected into its HTML, as a stored cross-site script would be, and checks that neither runs and both are reported. It also checks each response has a fresh nonce matching its scripts, that the WebGL landing is drawing with its own program, that a signed-in workspace stays clean once its API calls and socket have run, and, in a separate Chrome check, that the offline cache keeps the sign-in page but not a sign-up link.',
  },
  {
    date: '2026-10-23',
    area: 'Security',
    title: 'Sign up with your email first',
    brief:
      'Creating an account now starts with just your address and always says "check your inbox", so the form never reveals who already has an account. The link in that email finishes signing up, works once for 24 hours, and confirms your address as it does. Asking again never cancels a link already sent.',
    summary:
      'Creating an account used to say “an account with that email already exists”, which let anyone check whether an address was registered. Now sign-up starts with just your address and always answers “check your inbox”, after the same short wait either way. A new address gets a link that finishes signing up, where you choose your name, username and password; an address that already has an account gets a reminder to sign in instead, so only whoever reads that inbox learns which it was. The link works once, for 24 hours, and opening it confirms your address, so a new account starts confirmed and can join workspaces at once. Asking again sends another link without cancelling the first, the link is taken out of the address bar once the page has read it, and a sign-up nobody finishes is cleared away a week after its link runs out.',
    checked:
      'Tests prove starting a sign-up answers the same status and body for a new address and a registered one, mails a finishing link to the first and a reminder without a link to the second, is limited per address, and refuses something that is not an address; that the link creates a confirmed account with the consent recorded, works once, expires, is not cancelled by someone asking again for the same address, makes one account when two finishes race with it, and survives a refused username; that unfinished sign-ups are swept a week after their link runs out while recent ones stay; and that a second sign-up for a registered address in any letter case makes no account. Every other suite now signs people up the same way. The stack smoke test signs up from the link the worker actually mailed, and the form was walked in headless Chrome from address to inbox to finished account, and at phone width, checking the link leaves the address bar and the form still finishes.',
  },
  {
    date: '2026-10-20',
    area: 'Security',
    title: 'Email invitations that give nothing away',
    brief:
      'Inviting by email answers the same whether or not the address has an account, sends the same email either way, and the pending list shows the address as typed. Whoever owns the address sees the invitation once it is confirmed. The cap on unanswered invitations now counts per sender, so throwaway workspaces cannot block a real one, and a reserved name spelled with a 1 for an i (adm1n) is refused.',
    summary:
      'Inviting someone by email used to say “no account exists with that email”, which let anyone with a workspace check whether an address was registered. Now an email invitation answers the same whether or not the address has an account, the same email goes to it either way, and the pending list shows the address as typed, never who it turned out to be. Whoever owns the address sees the invitation once their address is confirmed, including someone who signs up later. The cap on unanswered invitations now counts per sender, so a stranger with throwaway workspaces cannot fill anyone’s and block a real team, and a reserved name spelled with a 1 for an i, such as adm1n, is refused.',
    checked:
      'Tests prove an invitation to an address with an account and one without answer with the same status and body, send the same email and show alike in the pending list; that an unconfirmed account does not see an email invitation and a confirmed one can accept it; that a later sign-up with the address sees it; that inviting a member’s address changes nothing and says the same; that twelve strangers with throwaway workspaces cannot block a real invitation while one sender with 50 waiting is refused the next; and that adm1n is reserved while 1ndex is not.',
  },
  {
    date: '2026-10-20',
    area: 'Security',
    title: 'Safer by default before going live',
    brief:
      'Every service refuses to start without being told which environment it is in. In production the session cookie is always Secure and host-only. Writes from another site are refused. Metrics moved off the public port. A session unused for 7 days ends, and deleting a workspace asks for your password.',
    summary:
      'A review before deployment tightened the defaults. The API, the live feed, the worker and the command-line tools now refuse to start unless they are told whether they are in development, test or production, instead of assuming development. In production the session cookie is always Secure and carries the __Host- prefix, so no other subdomain or plain-http page can set it. Writes from another website are refused before they are read, the same check the live feed already made. Metrics moved to an internal port, while the health check stays public. A session unused for 7 days now ends, within the 30 it can live, and deleting a workspace asks for your password.',
    checked:
      'Tests prove each service and tool refuses to start without NODE_ENV and with an unknown one; that a production sign-up sets a Secure __Host- cookie even with COOKIE_SECURE=0, and that it is the cookie recognised; that a write with another site’s Origin or a cross-site Sec-Fetch-Site is refused while the web app’s own origin, same-site and tools without browser headers are not, and reads are not touched; that /metrics answers 404 on the public port and is served on its own; that a session unused for 8 days is refused and one used 6 days ago is not; and that deleting a workspace without the password, or with a wrong one, deletes nothing.',
  },
  {
    date: '2026-10-20',
    area: 'Security',
    title: 'Asked again when the terms change',
    brief:
      'Sign-up now keeps when you confirmed your age and which version of the terms you agreed to. When the terms change, you are asked again before you go back into a workspace. Accounts whose username was given to them are asked once to keep it or pick their own.',
    summary:
      'Sign-up now keeps when you confirmed your age and which version of the terms you agreed to. When the terms change, you are asked again before you go back into a workspace, and the server holds the line the same way it does for a profile picture: workspace pages, the live feed and the inbox wait for an answer, while your account and the way out of a workspace stay open. Accounts whose username was given to them rather than chosen are asked once to keep it or pick their own. The terms, the privacy notice and the minimum age are drafts for legal review.',
    checked:
      'Tests prove sign-up stores the age confirmation time and the terms version, that a page showing old terms cannot sign anyone up, that an account on old terms is refused workspace routes (403) and the live feed until it agrees, that agreeing is in your own account history with the version, that agreeing to anything but the current version is refused, that leaving a workspace never needs an answer while accepting an invitation does, that a sign-up which does not say what it showed is asked on first visit, that answering again changes nothing, and that keeping or changing a given username both count as confirming it. Walked through in headless Chrome against the containers rebuilt from this code: an account on old terms sent to the question, then its username, then back where it was going, and at phone width. A security review found sign-up writing no history entry and repeat answers overwriting the first; both are fixed.',
  },
  {
    date: '2026-10-16',
    area: 'Product',
    title: 'Invitations you answer',
    brief:
      'Adding someone to a workspace now sends them an invitation. It shows in their inbox and on their workspaces page, and nothing joins their list until they accept. Joining needs a confirmed email address; admins see who has not answered and can withdraw an invitation.',
    summary:
      'Adding someone to a workspace now sends them an invitation rather than putting them in it. It arrives in their inbox and waits on their workspaces page, and nothing joins their list until they accept; they can decline instead. Accepting needs a confirmed email address, which settles what a confirmed address is for. Admins see who has not answered yet and can withdraw an invitation.',
    checked:
      'Tests prove an invited person is not a member until they accept (the workspace is a 404 to them until then), that the invitation reaches their inbox, that accepting is refused until the address is confirmed and then makes them a member, that accepting twice with one key joins once and answers the same, that declining and withdrawing both close it, that nobody but the invited person can answer it, that the pending list is 404 outside the workspace and 403 without the right to invite, that an invitation is not sent twice or to a member, that only an owner can invite an owner, that an invitation lapses if its sender can no longer invite, that an admin cannot withdraw an invitation above their rank, and that one person cannot be sent more than ten at once. Every other suite now adds members through the same invite and accept path. Walked through in headless Chrome against the containers rebuilt from this code: invite, the inbox, Join waiting on a real confirmation email from the mail sink, joining, and at phone width. Reviewed for correctness, security and React; their findings are in.',
    feature: {
      name: 'Ask people in, and let them say yes',
      where: 'Members on a workspace page; Invitations on your workspaces page.',
      layers: [
        'Screens: Join and Decline beside each invitation, and a prompt to confirm your email first.',
        'API: invite, list, accept, decline and withdraw, each audited and safe to retry.',
        'Database: one pending row per person and workspace, gone once answered.',
        'Trail: invited, joined, declined and withdrawn, each by the person who did it.',
      ],
    },
  },
  {
    date: '2026-10-16',
    area: 'Security',
    title: 'A username nobody else can wear',
    brief:
      'Lookalike names (`ada.l` and `ada_l`, `b0b` and `bob`) count as the same name. A name you let go is held for 90 days, and only you can take it back. A mention points at the person it meant when it was written, so an old `@name` never reaches whoever takes that name later.',
    summary:
      'Lookalike usernames now count as the same name: dots and underscores are ignored, 0 reads as o and 1 as l, so ada.l, ada_l and adal cannot all exist, and neither can b0b beside bob. A username you let go is held for 90 days, and only you can take it back; an account can hold three old names at once, so nobody can sit on a list of them. Every mention is tied to the person it meant when the comment was written, so if Bob renames and someone else later takes his old name, old comments still point at Bob, show his new name beside the old one, and notify only him.',
    checked:
      'Tests prove the code and the database derive the same key, that sign-up, renames and the availability check all refuse lookalikes and held names, that the owner can take a held name back, that a fourth hold is refused, that a sign-up racing a rename never gets the released name (both names are locked during a rename), that a hold ends after 90 days and is swept, that erasing a person forgets their old names but keeps the hold, that a rename is in your own account history without the names, and that a mention written before a rename still points at the right person. The migration was applied to a scratch database holding colliding names; the earliest account kept its name, the others got the lowest free suffix, and an old comment’s mention of a renamed account still found it. Reviewed for correctness, security and the database; the rename race and the hold cap came from those reviews.',
  },
  {
    date: '2026-10-16',
    area: 'Site',
    title: 'A short tour before you sign up',
    brief:
      'Get started opens six slides of their own first: sourced quotes from Grace Hopper, Eisenhower and Fred Brooks, a messy desk to sort into a board, a tunnel where notes wait for signal, what signing up asks for, then the form, over a loom of slow threads. A two-finger trackpad swipe turns the slide.',
    summary:
      'Get started now opens six slides of their own instead of the sign-in form, rather than the landing page again: three sourced quotes on habit, plans and teams (Grace Hopper, Eisenhower, Fred Brooks), a messy desk of notes to sort into a board, a train tunnel where notes wait for signal and then go in order, what signing up asks for, and then the form. A loom of slow threads moves behind it, tinted for each slide and dimmed in the tunnel. A two-finger trackpad swipe turns the slide.',
    checked:
      'Tests hold the slides to their rules (short titles, a name for each, no dashes), each quote to a named source with a year, and the keys, touch swipes and trackpad to their edges: one swipe with its inertial tail turns exactly one slide, either way, and a vertical scroll turns only once a tall slide has no more to scroll. Walked through in headless Chrome with trackpad-shaped wheel bursts, sorting the desk and riding the tunnel, at desktop and phone widths, ending on Create account, which opens the form in sign-up mode.',
    feature: {
      name: 'See it before you sign up',
      where: 'Get started on the landing, How it works and What’s new pages.',
      layers: [
        'Slides: trackpad, wheel, keys, touch swipe or the picker; nothing moves on its own, and Skip goes straight to sign up.',
        'Things to touch: a desk to sort, and a tunnel that holds your notes until the signal is back.',
        'Background: a 2D canvas of threads that part around the pointer and pause when hidden.',
        'Reduced motion: every slide is simply there, and the threads hold still.',
      ],
    },
  },
  {
    date: '2026-10-15',
    area: 'Security',
    title: 'Your own sign-in history, and a way to erase someone',
    brief:
      'Account settings show your sign-ins, failed attempts, password changes and sessions signed out, signed and seen only by you. Member events keep usernames beside the trail, so a person can be erased without breaking the chain (a design, for legal review).',
    summary:
      'Account settings now show what has happened to your account: sign-ins, failed attempts, sign-outs, password changes and resets, sessions signed out, signed and chained like the workspace trail, and seen only by you. Separately, member events now keep usernames beside the trail rather than inside it, so a person can be erased from it without breaking the chain. The erasure design is a draft for legal review.',
    checked:
      'Tests prove each kind of event is recorded, a failed sign-in only for a real account and only after the reply, nothing is kept about where a sign-in came from, nobody else can read the history, an edited event is named, and the runtime role cannot change one. For erasure: the username leaves every event and the chain still verifies, a changed username is caught, and the role can erase but change nothing else. The account page was checked in a real browser.',
    feature: {
      name: 'See what happened to your account',
      where: 'Account, Sign-in history.',
      layers: [
        'Account page: the history newest first, failed attempts marked, and a check of the chain.',
        'API: yours alone; a failed sign-in is written after the reply so timing says nothing.',
        'Database: a chain per account, signed with the audit key, append-only for the app.',
        'Erasure: bun run audit:erase removes a person’s fields; the chain verifies after.',
      ],
    },
  },
  {
    date: '2026-10-15',
    area: 'Security',
    title: 'An audit trail that records who reads it',
    brief:
      "Reading, exporting and checking the trail are events in it, and a link on another site cannot add one in an admin's name. Checks start from a signed checkpoint, so they stay quick, with a full check one click away, and the who filter lists former members by username.",
    summary:
      'Reading, exporting and checking the trail are now events in it, kept out of the members’ activity feed. Checks start from the last verified point, stored with a signature, so they stay quick as the trail grows; a full check is one click away. The who filter now lists former members too, by username.',
    checked:
      'Tests prove each read, export page and check leaves an event naming who did it, a cross-site navigation can neither read nor add a read, repeated reads within a minute count once, a second check walks only what is new, a checkpoint changed in the database is rejected and cannot be moved back or removed, a trail cut back past its checkpoint is reported as truncated, an edit behind the checkpoint is caught by the full check, and full checks have their own smaller budget. The Security view was checked in a real browser against the container stack.',
    feature: {
      name: 'See who looked',
      where: 'Workspace, Activity, Security (admins and owners).',
      layers: [
        'Security view: a who filter with former members marked, and a full check beside the quick one.',
        'API: every read, export page and check is appended to the trail it looked at.',
        'Checkpoints: the last clean point, signed with the audit key, so a check walks only what is new.',
        'Database: a moved or invented checkpoint fails its signature and the whole trail is walked.',
      ],
    },
  },
  {
    date: '2026-10-15',
    area: 'Security',
    title: 'An audit trail the database cannot quietly rewrite',
    brief:
      'The app connects as a role that can add audit events but not change, remove or empty them, and new events are signed with a key kept outside the database. A rewrite without the key is caught, even of a whole chain.',
    summary:
      'The app now connects to the database as a role that can add audit events but never change, remove or empty them, and cannot switch off the trigger that guards them. New events are signed with a key kept outside the database, recorded by id so keys can rotate.',
    checked:
      'Tests run the whole suite as that role, and prove it is refused an edit, a removal and emptying the table even with the trigger switched off. A row re-hashed without the key, the tail of a chain rewritten unsigned, a whole chain rewritten unsigned and an empty key id are each caught, and older events still verify after a key rotation. Deleting a workspace leaves a tombstone the role cannot touch, and the stream cursor only moves forward. The container stack runs as the role too.',
  },
  {
    date: '2026-10-15',
    area: 'Site',
    title: 'Every service as a container, checked on every push',
    brief:
      'Images for the web app, API, gateway, worker and ML service, and one compose file that runs them with Postgres, object storage and a mail catcher. CI builds them, waits for every health check, drives the stack end to end, and fails on fixable critical vulnerabilities.',
    summary:
      'The web app, API, realtime gateway, worker and ML service each have a container image, and one compose file runs them together with Postgres, object storage and a mail catcher. CI builds every image, starts the stack, and drives it the way a new person would.',
    checked:
      'On every push, CI waits for every health check, then signs up, confirms the address from the email the worker sent, creates a workspace and an issue, watches it arrive over the WebSocket, and attaches an image to object storage. It boots the API and worker in production mode to show they refuse to start without mail, and fails on any critical vulnerability in an image that has a fix. All of it was also run on the development machine.',
  },
  {
    date: '2026-10-13',
    area: 'Product',
    title: 'Reset and confirmation emails over real mail',
    brief:
      'Password resets and address confirmations go out over SMTP, sent by the worker so a slow mail server never slows a request. Failed sends retry, then stay visible as dead letters. `bun run mail:start` runs a local inbox.',
    summary:
      'Password resets and address confirmations now go out over SMTP, sent by the background worker so a slow mail server never slows a request. A failed send is retried and then kept where it can be seen, and a local inbox shows every message during development.',
    checked:
      'A test sends a reset through the real SMTP driver to a local mail server, follows the link and signs in with the new password. Another points the driver at a closed port and watches the job retry and then become a dead letter. Production still refuses to start with no mail driver configured.',
    feature: {
      name: 'Get back in from your inbox',
      where: 'Forgot password on the sign-in page, or the confirmation email after sign-up.',
      layers: [
        'Screens: the same forms, and the same answer whether or not the address has an account.',
        'API: queues one job naming the account, never the link, and answers in a fixed time.',
        'Worker: issues the link when it sends, over SMTP, retrying with backoff before a dead letter.',
        'Development: bun run mail:start catches every message in a local inbox on port 8025.',
      ],
    },
  },
  {
    date: '2026-10-13',
    area: 'Security',
    title: 'The demo password works only in development',
    brief:
      "Outside development the API refuses the README's demo password everywhere, and the seed script refuses to run against production.",
    summary:
      'The seeded accounts share a password printed in the README. Outside development the API refuses it at sign-in, sign-up, password change and reset, and the seed script will not run against production at all.',
    checked:
      'Tests prove signing in with it fails exactly like a wrong password, each way of setting it is refused, a refused reset does not spend the link, and a development app still accepts it.',
  },
  {
    date: '2026-10-13',
    area: 'Product',
    title: 'Images on issues and comments',
    brief:
      'Attach a photo, take one with the camera, or paste a screenshot. Images are stripped of metadata, screenshots stay lossless, and only members can open them. One added with no network waits on the device and uploads exactly once on reconnect. Storage is local disk or any S3-compatible store, and deleting an issue, comment or workspace removes its files.',
    summary:
      'Attach a photo, take one with the camera, or paste a screenshot onto an issue or into a comment. Only members can open them, and one added with no network waits on the device and uploads exactly once when it returns.',
    checked:
      'Tests prove a non-member gets a 404 for a valid image, a stored photo keeps no location data, a replayed offline upload stores one file, and deleting an issue removes its files. The S3 driver passes the same contract tests as local disk. Offline upload was driven in a real browser.',
    feature: {
      name: 'Show it, do not just describe it',
      where: 'Any issue: Add image, Camera on a phone, or paste a screenshot anywhere on the page.',
      layers: [
        'Issue page: a grid with a full-size viewer, plus images under each comment, with waiting uploads marked.',
        'Offline queue: the image is kept on the device and sent once, keyed so a retry stores nothing new.',
        'API: bytes checked and re-encoded with metadata removed, screenshots kept lossless, members only.',
        'Storage: local disk or any S3-compatible store, files removed by a job when their issue goes.',
      ],
    },
  },
  {
    date: '2026-10-13',
    area: 'Site',
    title: 'Documentation that agrees with the code',
    brief:
      'Every relative link in every Markdown file resolves, test counts live in one place (the roadmap), and CI checks both on every push, including proving the check fails on a deliberately broken link.',
    summary:
      'The architecture guide pointed at folders that no longer existed and four documents quoted four different test counts. Every link now resolves, counts live in one place, and CI checks both on every push.',
    checked:
      'A link checker runs in CI over every Markdown file and over the paths the app inventory names; a second CI step runs it on a fixture with a known broken link and requires it to fail.',
  },
  {
    date: '2026-10-13',
    area: 'Product',
    title: 'A picture before you start',
    brief:
      'New members upload a photo, take one with the camera, paste a screenshot or pick a generated pattern before using a workspace; the API and the live feed hold that line too. Photos are re-encoded with all metadata removed, location included, and are shown only to people who share a workspace.',
    summary:
      'New members choose how they appear before they use a workspace: upload a photo, take one with the camera, paste a screenshot, or pick a generated pattern. Pictures appear beside everything a person does, and only to people who share a workspace with them.',
    checked:
      'Tests prove an uploaded photo keeps none of its metadata, a stranger gets a 404 for it, replacing it deletes the old file, and a member without a picture is refused by the API and the live feed alike. The whole flow, camera included, was driven in a real browser.',
    feature: {
      name: 'Put a face to your name',
      where: 'Signing up, or Account later. The app asks before anything else.',
      layers: [
        'Welcome: upload, camera with a live round preview, paste, or a pattern, with one preview.',
        'API: photos decoded and re-encoded to 512 px with metadata removed; served only to teammates.',
        'Gate: workspaces stay closed over HTTP and the live feed until a picture is chosen.',
      ],
    },
  },
  {
    date: '2026-10-09',
    area: 'Product',
    title: 'Usernames',
    brief:
      'Everyone picks an `@username` at sign-up; teammates add and mention each other by it. Email addresses are shown only to workspace admins, and the audit trail names people by username, not email. Sign-up now asks for an age confirmation and links draft terms and privacy pages, both marked for legal review.',
    summary:
      'Everyone picks an @username when they sign up, and that is how teammates find, add and mention each other. Email addresses are now shown only to workspace admins, and the audit trail names people by username instead of by email.',
    checked:
      'Tests cover the rule, taken and reserved names, changing a username, adding someone by username, admins-only email in the member list, and that member events carry no email or real name. Signed up through the real form in a browser.',
    feature: {
      name: 'An @username for everyone',
      where: 'Sign up, or Account to change it. Add teammates by @username from Team.',
      layers: [
        'Sign up: a username field that says while you type whether the name is free, plus an age confirmation.',
        'API: unique usernames, an availability check, add-by-username, and emails sent only to admins.',
        'Database: existing accounts got a username derived safely from their email, with no collisions.',
      ],
    },
  },
  {
    date: '2026-10-09',
    area: 'Security',
    title: 'A tamper-evident audit trail',
    brief:
      'Every change in a workspace is recorded in the same transaction, numbered, and chained with SHA-256, so an edited or deleted event is named when the chain is checked. Admins get a security view and an export; an operator can stream the trail to a SIEM over HTTPS, with an idempotency key per event.',
    summary:
      'Every change in a workspace is recorded in the same transaction as the change, numbered, and chained with SHA-256, so an edited or deleted event is named when the chain is checked. Admins get a security view and an export, and an operator can stream the trail to a SIEM over HTTPS.',
    checked:
      'Tests tamper with the trail three ways and verification names each one; a stand-in receiver gets every event exactly once by key after a forced retry through the job queue; a rolled-back change leaves no event.',
    feature: {
      name: 'An audit trail you can check',
      where: 'A workspace, the Activity tab, then Security view. Admins and owners.',
      layers: [
        'Security view: who did what, filtered by person or kind, the chain check, and an export as JSON lines.',
        'API: a paged export and a verify endpoint that names the first broken event.',
        'Database: every change writes its event in the same transaction, numbered and hash-chained, on an append-only table.',
        'Worker: streams the trail to a SIEM over HTTPS, each event carrying an idempotency key.',
      ],
    },
  },
  {
    date: '2026-10-09',
    area: 'Security',
    title: 'Request hardening',
    brief:
      'The API no longer trusts any client to name its own address (`TRUST_PROXY` now defaults to no proxy), every request carries an id from the API through to the ML service, and pages with a token in the link send no referrer and are never cached.',
    summary:
      'The API no longer trusts any client to name its own address, every request carries an id from the API through to the ML service, and pages with a token in the link send no referrer and are never cached.',
    checked:
      'Tests prove a spoofed X-Forwarded-For is ignored by default, an injected id is replaced rather than echoed, and the id reaches a stand-in ML service.',
  },
  {
    date: '2026-10-09',
    area: 'ML',
    title: 'Priority suggestions in the composer',
    brief:
      'Typing an issue title offers a suggested priority with its score, filed only if you press Use. Below 40 triaged issues the model says so instead of guessing.',
    summary:
      'Typing an issue title offers a suggested priority with its score, filed only if you press Use. Below 40 triaged issues the model says so instead of guessing.',
    checked:
      'Route, parser and HTTP client tests, including a non-member who gets a 404 before the model is ever asked.',
    feature: {
      name: 'A suggested priority while you type',
      where: 'A project board, the new-issue composer.',
      layers: [
        'Composer: the suggestion and its score, with Use and Clear; nothing is set until you choose.',
        'API: a triage endpoint behind the same membership check as the board.',
        'ML service: a TF-IDF model trained on the workspace, which declines below 40 triaged issues and says why.',
      ],
    },
  },
  {
    date: '2026-10-09',
    area: 'ML',
    title: 'Duplicate detection, measured',
    brief:
      'A labelled set of 84 queries, threshold chosen on one half and reported on the other: precision 0.79, recall 0.62, and none of the 7 duplicates that share almost no words.',
    summary:
      'A labelled set of 84 queries, with the threshold chosen on one half and reported on the other: precision 0.79, recall 0.62, and none of the 7 duplicates that share almost no words.',
    checked:
      'A test keeps the default threshold equal to the one the evaluation chose, so it cannot quietly go back to a guess.',
  },
  {
    date: '2026-10-09',
    area: 'ML',
    title: 'Character n-grams tried, and not adopted',
    brief: 'None of five representations found more reworded duplicates without more false alarms.',
    summary:
      'Five representations compared against a rule fixed in advance. None found more reworded duplicates without more false alarms, so production stays as it was.',
    checked: 'Reproducible with python -m robis_ml.duplicate_eval --compare.',
  },
  {
    date: '2026-10-09',
    area: 'Site',
    title: 'A live landing page',
    brief:
      'The name letter by letter over a WebGL field, and a demo where you cut the network and watch it merge.',
    summary:
      'The name, letter by letter, over a WebGL field that acts each letter out, then a demo where you cut the network, type on both sides and watch it merge.',
    checked: 'The demo runs on real Yjs documents, with tests holding it to "nothing is lost".',
  },
  {
    date: '2026-10-08',
    area: 'Security',
    title: 'An authenticated ML service',
    brief:
      'A token it refuses to start without, and duplicate hints that degrade to nothing when it is down.',
    summary:
      'The ML service needs a token and refuses to start without one. Duplicate hints reach the composer, and a broken service only ever means no hints.',
    checked:
      'Tests for tenant isolation between workspaces and for every way the service can fail.',
    feature: {
      name: 'Possible duplicates while you type',
      where: 'A project board, the new-issue composer.',
      layers: [
        'Composer: similar existing issues appear under the title, with a match percentage and a link.',
        "API: asks the ML service for this workspace's issues only, and shows nothing if it is down.",
        'ML service: TF-IDF similarity behind a service token it refuses to start without.',
      ],
    },
  },
];

export const AREAS: readonly Area[] = ['Product', 'ML', 'Security', 'Site'];
