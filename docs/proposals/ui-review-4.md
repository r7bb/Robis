# UI review, fourth pass: craft, the website, and what to add

Written 2026-12-28 from `main` at migration `0228`, run the same way as
the earlier passes. Screenshots in `ui-review-4-shots/`. This pass also
draws on research into award winning sites and apps, named in each idea.

---

## 1. Where things stand

Every finding from [ui-review-3.md](ui-review-3.md) is fixed except one.

| Finding | Now |
| --- | --- |
| Phone board on an empty column | Fixed: opens on In progress (`phone-app-board`) |
| Phone comment name over its date | Fixed: the date wraps under the name (`phone-app-issue`) |
| Check ins "opens today" with none open | Fixed: names the next date and time (`phone-gp-checkins`) |
| Proposed and Decided looked alike | Fixed: Decided is filled (`phone-gp-decisions`) |
| Comment buttons, attachments box, board name on a phone | Fixed |
| **Landing first screen is only the logo** | **Still open** (`desk-pub-landing-first-screen`) |

Every course idea from the last round (team formation, self beside
teammates, rater practice, team signals, meeting notes with decisions,
retrospectives, signed proofs) has shipped. So this pass is about craft
and the website, and only a few new things.

---

## 2. The website: a brief for the first screen

This is now the biggest gap between how good the app is and how it first
looks. What the research says:

- Of 288 SaaS home pages surveyed in November 2026, 93% put a line under
  the headline, 53% show the product interface above the fold, and 86%
  repeat the main call to action in the navigation (SaaSFrame).
- Nielsen Norman Group found people spend about 57% of their viewing time
  above the fold and 74% in the first two screens.
- 2026 trends favour story led heroes that show a before and after, real
  interface visuals over abstract illustration, and interactive demos
  (SaaSFrame trends report).
- Linear's home page lets the product do the talking: headline, sign up,
  a new feature link and the interface itself.

**What to build**

1. **One first screen with everything.** Headline, the line under it, Try
   it first (filled) and Get started (secondary), and the product, all
   inside 1440 by 900 and 390 by 844. Keep the name animation, but as a
   short intro behind the headline, not a screen of its own.
2. **A live product in the hero, not a picture.** Robis can do what almost
   no landing page can: render a small real board, a chat message and a
   decision card from the app's own components, working offline, with
   made up data that resets. A visitor drags a card, records a decision
   from the message, and sees it signed. That is the story in five
   seconds: *talk, decide, on the record*. The current shape tiles become
   this.
3. **A story headline.** Lead with the problem the "So much of the day
   goes on finding things out" section already names, then the answer.
   For example: "Stop asking what was decided. Robis keeps the work, the
   talk and the decisions on one card, even offline."
4. **Proof without logos.** No customer logos yet, so use what is true: a
   small strip with tests passing, CI on every push, failure drills, and
   "open source", linking to GitHub.
5. **Header logo at full contrast**, at every scroll position.
6. **A "for course teams" path.** A second hero variant at `/courses`
   aimed at instructors: team formation, check ins, signed proofs. Link it
   from the header.

**Then:** once the new landing is live, submit it to Awwwards and CSS
Design Awards. Juries there reward craft and motion, which Robis already
has; the first screen is what holds it back.

**Done when** a signed out visit at both sizes shows the headline, both
buttons and a working piece of the product with no scrolling, and axe
still passes with motion on and off.

---

## 3. A craft pass on the app

Taken from what makes award winning apps feel good. Each is small on its
own; together they are the difference between good and polished.

### From Linear (SaaSFrame's December 2026 teardown, and Linear's March 2026 refresh)

1. **Print the shortcut beside every menu action.** Card menus, the
   context menu and the palette should show the same key for the same
   action (S status, P priority, A assignee). The slow path then teaches
   the fast one. Today the card menus show no keys
   (`features/board/card-menu.tsx`, `card-context-menu.tsx`).
2. **Tooltip timing.** Delay the first tooltip a little; show the next
   ones at once while the pointer moves between buttons. One shared
   tooltip provider, not per component timing.
3. **Never reorder a list while it is in use.** In the label, assignee and
   board pickers, move ticked items to the top only when the picker opens,
   not on click. Focus the filter field on open.
4. **Keep submenus open on a diagonal.** A safe triangle between the
   pointer and an open submenu, so moving to it does not close it.
5. **Show fewer fields when creating an issue.** Status, priority,
   assignee and labels visible; due day, estimate, release and the rest
   one click away. A visible field reads as one to fill in.
6. **Dim the sidebar** slightly so the page stands out, as Linear did in
   its March 2026 refresh.
7. **Animate only what explains.** Keep motion for where a dragged card
   lands, a column opening, a decision being signed; drop it elsewhere.
8. **A weekly quality fix.** Linear's engineers each ship one small fix a
   week. A `quality` label and a standing slot in the cycle would make
   this a habit for Robis too.

### From the 2026 Apple Design Awards

9. **Text size, more contrast, and system settings.** The Inclusivity
   winner, Guitar Wiz, uses larger text, increased contrast and
   "differentiate without colour". Add a personal text size (three steps)
   and an Increase contrast switch in Account; honour
   `prefers-contrast: more` and `forced-colors: active`, neither of which
   the stylesheet handles today.
10. **A theme from three choices, per person.** Linear builds every theme
    from an accent, a background and a contrast level. Robis has nine
    fixed workspace themes; add a personal override (Workspace, Light,
    Dark, System) and, later, a custom theme from those three inputs with
    the readable range enforced.
11. **Optional: a theme that follows the day.** Tide Guide, the Visuals
    winner, shifts its palette with the sky. A "Follow the day" option
    that warms the light theme toward evening is a small, memorable touch.

**Done when** each item has a test or a screenshot check, and
`docs/DESIGN.md` records the rules (shortcut letters, tooltip timing,
motion, text size steps).

---

## 4. A few new things

Kept short on purpose: the app is broad already, and depth beats breadth.

1. **Make proofs shareable.** A link preview image for each published
   proof, an "Add to LinkedIn" button, and a small badge for a README or
   portfolio. A proof only helps a student if it is seen.
2. **Ask why.** Let Sapha answer "why did we choose X?" from decision
   records, citing the decision and its source message, and saying so when
   no decision covers it.
3. **Course setup from a syllabus.** Paste a schedule or import an `.ics`
   and get milestones and check in rounds on the right dates for every
   team in the course.
4. **Canvas through LTI 1.3**, once one instructor agrees to pilot:
   rosters and groups in, check in completion out.
5. **An accessibility page** saying what Robis supports (keyboard, screen
   readers, text size, contrast, reduced motion) and what it does not yet.

---

## 5. Before adding more

The most useful next step is not in the code: put course mode in front of
one real team or instructor for a few weeks, and let what they trip on set
the next list.

## Decisions for the owner

1. Rebuild the landing's first screen around a live mini product?
   (Proposed: yes, next.)
2. Do the craft pass (items 1 to 10) before new features? (Proposed: yes.)
3. Personal theme override and text size in Account? (Proposed: yes.)
4. Which new item first? (Proposed: shareable proofs, then Ask why.)

## Decisions taken (2026-12-28)

The owner said to keep going and push everything together when done.

1. In part. The owner asked earlier for the landing's first screen to be
   the name alone, with Try it first in the header, and that still
   stands, so the name keeps its screen. Everything else in section 2 is
   built: the live mini product and the story headline open the very
   next screen, the header logo keeps full contrast, a proof strip
   without logos, and a page for course teams linked from the header.
   Moving the product into the first screen is left for the owner to
   say.
2. Yes, items 1 to 10, before new features; 11 is left for later.
3. Yes.
4. Shareable proofs, then Ask why, then the accessibility page. Course
   setup from a syllabus next if time allows; LTI waits for a pilot.
