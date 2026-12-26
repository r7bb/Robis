# robis-ml

Two models over the text of Robis issues: **find possible duplicates**, and
**suggest a priority**. A third reads a description of an app and **drafts a
project plan**: the tasks, who does each, what waits for what, and when.

All are advisory. Nothing in Robis changes a priority or closes an issue on
the strength of a prediction, and a plan is a draft for a person to edit.
Every response carries its scores or reasons so the caller can disagree.

```bash
cd robis-ml
uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python -e ".[dev]"

.venv/bin/python -m pytest                    # the Python suite; counts in docs/ROADMAP.md
```

CI runs the same suite on Python 3.11 from `requirements-dev.lock`: the runtime
pins of `requirements.lock` plus the test tools, every package checked against
its hash. To reproduce that environment exactly:

```bash
uv pip install --python .venv/bin/python --require-hashes -r requirements-dev.lock

# local only; anywhere else, set ROBIS_ML_TOKEN instead
ROBIS_ML_ALLOW_ANONYMOUS=1 .venv/bin/python -m uvicorn robis_ml.service:app --port 8000
```

The service reads issues from `DATABASE_URL`, by default the development
database `bun run db:start` runs (`postgres://robis:robis@localhost:5433/robis`).
`ROBIS_ML_MODEL_DIR` says where the embedding model's files are (by default
`.models/all-MiniLM-L6-v2` here), and `OTEL_EXPORTER_OTLP_ENDPOINT`, if set,
sends traces to a collector.

## Possible duplicates

Nearest neighbours in TF-IDF space. Unsupervised, so it works the moment a
workspace has two issues in it.

```bash
curl -X POST localhost:8000/workspaces/$WORKSPACE/similar \
  -H 'content-type: application/json' \
  -d '{"title":"Throttle the auth endpoints against brute force"}'
```

```json
{
  "similar": [{ "id": "cd95855c…", "title": "Rate limit the auth endpoints", "score": 0.6389 }],
  "corpus_size": 13,
  "model_age_seconds": 0
}
```

### Over a sample sent with the request

`POST /sample/similar` runs the same finder at the same threshold over a small
corpus sent in the body (at most 50 issues, ids and titles only), with no
workspace and no database. The API uses it for the landing page's public
demo, sending a fixed sample of made-up issues
(`PUBLIC_SAMPLE_ISSUES` in `shared/contracts/src/http/public-demos.ts`).
The answer adds the threshold used and which model served (`minilm` or
`tfidf`), so the page can quote the matching measurement below. A sample is
fitted once and kept (four at most); the visitor's title is encoded without
being kept in the sentence model's cache, and is never logged.

### Alike pairs, for Signals

`POST /similar-pairs` takes a list of titles (at most 3,000) and answers
which pairs are alike, by index, with the same representation and threshold
as the finder above, keeping at most 200 alike others per title. The API's
Signals page groups the titles of the issues customers asked for into
themes from these pairs; with the service off it uses its own word overlap
instead (`backend/api/src/signals/cluster.ts`). Nothing is fitted or kept
but the sentence model's vectors of a workspace's own titles, and no title
is logged.

### Where it falls down

Those numbers are from the seeded corpus in this repository. They are an
illustration, not a benchmark, and one of them shows the method's limit
clearly:

| Query                                            | Best match                     | Score  |
| ------------------------------------------------ | ------------------------------ | ------ |
| "Throttle the **auth** endpoints against brute force" | "Rate limit the auth endpoints" | 0.6389 |
| "Throttle the **authentication** endpoints"           | "Rate limit the auth endpoints" | 0.2608 |

Same intent, same best match, less than half the score, because `auth` and
`authentication` are different tokens and TF-IDF has no idea they are related.
This is the strongest argument for sentence embeddings, and the measurement
below now puts a number on it.

### Measured against a labelled set

```bash
.venv/bin/python -m robis_ml.duplicate_eval
```

No database needed. The labelled set is
[`robis_ml/datasets/duplicates.json`](robis_ml/datasets/duplicates.json):

- **Corpus:** 40 issues, the 10 seeded titles verbatim (a test checks them
  against `scripts/db/seed.ts`) plus 30 written in Robis's own domain.
- **Queries:** 84 bare titles, as somebody types them into the composer:
  - 34 paraphrases
  - 14 lexical gaps: same intent, almost no shared words
  - 22 hard negatives: shared words, different intent
  - 14 unrelated

Each query is scored the way the composer shows it: a bare title embedded
with `compose_text`, cut at the threshold, then at the three hints the API
keeps. Tests check that this matches `DuplicateFinder.query` result for
result. Other tests read the API's own display limit and score floor from
`backend/api/src/suggestions.ts`, so the evaluation cannot drift from what
reaches the screen.
Precision counts hints shown. Recall counts duplicate pairs. A false alarm is
a query with no duplicate that still gets a hint, counted once per query.
These are different denominators and are never combined into one number.

**The threshold is chosen on one half and reported on the other.** Every
query was put in `dev` or `test` when it was written, before any score
existed. The rule was fixed in advance too: the best pair F1 on dev, with
ties going to the stricter threshold. F1 is a neutral default here, not a
rule derived from the product.

That rule picks **0.40**, which is now the default. On the test half, with
Wilson 95% intervals:

| At 0.40, test half | Rate | 95% interval | Count |
| --- | --- | --- | --- |
| Precision | 0.79 | 0.57-0.91 | 15 / 19 hints |
| Recall | 0.62 | 0.43-0.79 | 15 / 24 pairs |
| Recall, paraphrases | 0.88 | 0.66-0.97 | 15 / 17 |
| **Recall, lexical gaps** | **0.00** | 0.00-0.35 | 0 / 7 |
| False alarms, hard negatives | 0.36 | 0.15-0.65 | 4 / 11 queries |
| False alarms, unrelated | 0.00 | 0.00-0.35 | 0 / 7 queries |

The split holds out *queries*, not *issues*. Both halves search the same
corpus, as production does, and 5 corpus issues are the target of a query in
each half. There is no single false-alarm rate worth quoting, because the
overall figure (4 of 18) depends on how many hard negatives the set's author
chose to write.

The full dev sweep, for anybody who wants to argue for a different rule:

| Threshold | Precision | Recall | F1 | False alarms |
| --- | --- | --- | --- | --- |
| 0.25 | 0.53 | 0.67 | 0.59 | 0.33 |
| 0.30 | 0.54 | 0.58 | 0.56 | 0.33 |
| 0.35 | 0.68 | 0.54 | 0.60 | 0.22 |
| **0.40** | 0.72 | 0.54 | **0.62** | 0.22 |
| 0.45 | 0.79 | 0.46 | 0.58 | 0.17 |
| 0.50 | 0.91 | 0.42 | 0.57 | 0.06 |
| 0.55 | 1.00 | 0.33 | 0.50 | 0.00 |

A hint is advisory and cheap to ignore, but an unwanted one still costs
attention. A rule that capped false alarms first would land nearer 0.50.
That is a reasonable product choice. It was not the rule fixed in advance,
so it is not the default.

What this does and does not show:

- **When the words overlap, it mostly works. When they don't, it found
  nothing.** It caught 15 of 17 paraphrases and none of the 7 lexical-gap
  duplicates. Dropping to 0.20 finds 1 of 7, at the cost of an unwanted hint
  on more than half of the queries that have no duplicate. The missing
  stemming is a plausible cause, but that has not been tested.
- **Shared vocabulary causes the false alarms.** Every false alarm came from
  a hard negative, such as "Rate limit the search endpoint" matching "Rate
  limit the auth endpoints". None came from an unrelated title.
- **0.40 is not shown to be better than the old 0.35.** It was chosen on dev
  under the rule fixed in advance, and the test half did not confirm it. Dev
  preferred 0.40 by 0.02 F1. Test preferred 0.35 by 0.04 (0.74 against
  0.70), which is two pairs and one false alarm. Both gaps are inside the
  noise. The threshold was not re-picked on test, because that would make
  the test numbers meaningless. Now that test has been seen, any further
  change to the threshold is exploratory.
- **This is not an independent benchmark.** The same person wrote the set
  and the model. They chose the split before seeing any score, but they knew
  how TF-IDF behaves. The intervals are wide because the set is small.
- **It measures title-only matching on clean titles.** Ten corpus issues are
  seed titles with no description. Real issues have descriptions, typos and
  vocabulary nobody anticipated. These numbers are not a prediction of how
  it does in a real workspace.

A test asserts that `DEFAULT_DUPLICATE_THRESHOLD` still equals the dev
choice. If the data or the model changes and the best threshold moves, the
suite fails, so the constant cannot quietly go back to being a guess. The
same command will judge an embedding model, and lexical-gap recall is the
number to beat.

### Character n-grams do not close the gap

```bash
.venv/bin/python -m robis_ml.duplicate_eval --compare
```

The roadmap set the question before anything was run: adopt a representation
only if lexical-gap recall rises *without* hard-negative false alarms rising
with it. Five representations were fixed in advance, in `REPRESENTATIONS`:
the current word TF-IDF, character n-grams (`char_wb`, 3-5 and 2-4), and each
of those combined with the word features. Each one is held to its own
best-F1 threshold on dev.

| Representation | Gap recall, dev | Gap recall, test\* | Hard-negative false alarms, dev / test\* |
| --- | --- | --- | --- |
| word 1-2 (current) | 0 / 7 | 0 / 7 | 4 / 11, 4 / 11 |
| char_wb 3-5 | 0 / 7 | 0 / 7 | 2 / 11, 2 / 11 |
| char_wb 2-4 | **3 / 7** | 0 / 7 | 5 / 11, 6 / 11 |
| word + char_wb 3-5 | 0 / 7 | 0 / 7 | 4 / 11, 2 / 11 |
| word + char_wb 2-4 | 0 / 7 | 0 / 7 | 4 / 11, 3 / 11 |

\* The test half was read when the threshold above was reported, so it is no
longer untouched. Here it shows only whether a dev difference survives. It
cannot confirm one.

**None of them meets the rule, so production stays on word TF-IDF.** The one
dev gain was `char_wb 2-4` finding 3 gaps. Hard-negative false alarms rose
with it, so it fails the rule on dev alone, before test is consulted.

Two caveats on how this was run:

- **Thresholds were picked by F1, not by the rule.** Each representation is
  held to its own best-F1 threshold on dev, and the adopt-or-not rule is then
  read off the result at that threshold.
- **Five representations against one small set has a multiplicity cost.**
  The test half had also been seen once already.

**One thing the set cannot answer.** Sorting the 14 gap queries by hand,
after the fact:

- **4 are word forms of the target's words.** "authentication" against
  "auth", "paging" against "pagination", "authenticator" against
  "authentication", "attachment" against "attachments". By the set's own
  definition ("almost no shared content words"), these are borderline, and
  arguably paraphrases.
- **The other 10 are synonyms.** "night" against "dark", "throttle" against
  "rate limit", "RAM" against "memory", "GMT" against "timezone", and so on.
  These share no characters.

All 4 word-form queries happened to land in the dev half. That imbalance was
not noticed when the set was written, and it may explain on its own why the
dev gain vanished on test, since test has no word-form gap to find. The 3 dev
hits were among those 4. That fits sub-word pieces bridging word forms, but
with 3 queries it is a hypothesis, not a mechanism. Overlap at a loose 0.40
threshold would explain it too.

What this does **not** show:

- That character n-grams fail in general. The claim is only about this small,
  author-written set, whose 40-issue corpus gives IDF weights that will not
  carry over to a real workspace.
- Anything about stemming. It was not tried, because it needs a new
  dependency, and the reading above predicts it could help with word forms.
- That embeddings would fix the synonym kind. That is the next experiment,
  not a finding.

**A side result, not adopted.** `char_wb 3-5` alone had fewer hard-negative
false alarms than the current model: 2 of 11 against 4 of 11, on both halves.
That is two queries, with heavily overlapping intervals. The combined
variants do not show it on dev. It was not the question asked, so it is an
unconfirmed candidate to re-test on a set somebody else writes, not a change.

### A second set, with the split fixed first

```bash
.venv/bin/python -m robis_ml.independent_eval check    # well formed? never scores
.venv/bin/python -m robis_ml.independent_eval report   # the test half, once
```

[`datasets/independent/`](robis_ml/datasets/independent/) holds a second
set written to [a guide](robis_ml/datasets/independent/GUIDE.md): 40 issues
across 8 topics and 120 queries, each tagged by gap kind (25 word form, 25
synonym, 20 lexical gap, 30 hard negative, 20 unrelated). The dev and test
halves come from a seeded split stratified by kind and topic, committed in
`split.json` before the report was first run; a test lets only the report
read the test half.

**Who wrote it.** The same author as the model wrote it on 2026-11-24,
at the owner's request. It is fresh, written to the guide
before any score, with its test half unread until this report, but it is
**not independent**: its author knows how TF-IDF fails. A second author
following the guide, who never sees the model, would replace it and make
this the independent check it is meant to be.

The test half (60 queries, 35 pairs), production at its shipped threshold
and the candidate at the threshold its dev half chose, with 95% Wilson
intervals:

| | production, word TF-IDF at 0.40 | candidate, `char_wb 3-5` at 0.60 |
| --- | --- | --- |
| Precision | 12/18 = 0.67 [0.44, 0.84] | 14/15 = 0.93 [0.70, 0.99] |
| Recall | 12/35 = 0.34 [0.21, 0.51] | 14/35 = 0.40 [0.26, 0.56] |
| Hard-negative false alarms | 5/15 = 0.33 [0.15, 0.58] | 1/15 = 0.07 [0.01, 0.30] |
| Recall, word form | 8/12 = 0.67 [0.39, 0.86] | 12/12 = 1.00 [0.76, 1.00] |
| Recall, synonym | 4/13 = 0.31 [0.13, 0.58] | 2/13 = 0.15 [0.04, 0.42] |
| Recall, lexical gap | 0/10 = 0.00 [0.00, 0.28] | 0/10 = 0.00 [0.00, 0.28] |

What it says:

- **The side result held up.** Fewer hard-negative false alarms for
  `char_wb 3-5` again, now 1 of 15 against 5 of 15, and every word-form
  duplicate found. The intervals still overlap.
- **It is not adopted.** The rule fixed in advance asks for lexical-gap
  recall up with false alarms not up, and neither model finds any lexical
  gap: 0 of 10 for both. Character n-grams help with spelling, not meaning.
- **Synonyms and lexical gaps are what is left**, which is the case for
  embeddings (D2), measured on this same set.

### Stemming, then embeddings (D2)

```bash
.venv/bin/python -m robis_ml.embeddings fetch           # once: MiniLM, hash-checked
.venv/bin/python -m robis_ml.independent_eval compare   # every candidate, dev half only
```

Three candidates were added before any was scored: Snowball stemming over
the production words, the small MiniLM sentence model (all-MiniLM-L6-v2,
Apache 2.0) on the CPU through ONNX Runtime, and a 50/50 blend of the two
scores. The model's files are fetched once at a pinned revision and each is
checked against a recorded SHA-256 (the model's matches the hash its host
publishes). Candidates were compared on the second set's **dev half**, each
at its own best threshold, under the rule fixed in advance: lexical-gap
recall up, hard-negative false alarms not up.

| dev half | lexical gap | hard-negative alarms | recall | precision |
| --- | --- | --- | --- | --- |
| word TF-IDF (production, its dev best 0.25) | 1/10 | 14/15 | 21/35 | 21/43 |
| stemmed words (0.60) | 0/10 | 3/15 | 14/35 | 14/18 |
| MiniLM embeddings (0.55) | **3/10** | **9/15** | 27/35 | 27/36 |
| words + MiniLM, 50/50 (0.35) | 2/10 | 13/15 | 26/35 | 26/40 |

Stemming closes word-form gaps only; the blend inherits the words' alarms.
**MiniLM alone met the rule**, so it was added to the report and scored
on the test half, its threshold fixed on dev:

| test half | production at 0.40 | MiniLM at 0.55 |
| --- | --- | --- |
| Precision | 12/18 = 0.67 [0.44, 0.84] | 23/26 = 0.88 [0.71, 0.96] |
| Recall | 12/35 = 0.34 [0.21, 0.51] | 23/35 = 0.66 [0.49, 0.79] |
| Hard-negative alarms | 5/15 = 0.33 [0.15, 0.58] | 1/15 = 0.07 [0.01, 0.30] |
| Recall, synonym | 4/13 = 0.31 [0.13, 0.58] | 10/13 = 0.77 [0.50, 0.92] |
| Recall, lexical gap | 0/10 = 0.00 [0.00, 0.28] | 1/10 = 0.10 [0.02, 0.40] |

It holds on the test half too, with the same caveat as the set: its author
is not independent.

**Served since 2026-11-24.** The ML image fetches the model at build time and
refuses it unless every file matches its recorded SHA-256; the service uses
it at 0.55 wherever the files verify, and falls back to word TF-IDF at 0.40
where they do not (CI, a laptop that never fetched them) or with
`ROBIS_ML_EMBEDDINGS=off`. The fit log says which (`duplicates=minilm`).
ONNX Runtime's own telemetry is switched off (`ORT_DISABLE_TELEMETRY=1`, and
again in code). Measured in the container on the largest demo workspace
(200 issues): a query takes 3.8 ms at the median and 15.5 ms at the 95th
percentile against 0.4 ms and 0.6 ms for TF-IDF; a first fit embeds the
corpus in 0.86 s, then vectors are cached by text (up to 20,000, about
30 MB), so a refit is free. The service grew from about 110 MB to 266 MB
resident and the image to 1.03 GB.

## Priority triage

Multinomial logistic regression over the same features. Linear and
probabilistic on purpose: the coefficients are inspectable, so when it says
`URGENT` somebody can ask which words did that. For a suggestion a human
overrides, that matters more than another point of accuracy.

```json
{
  "priority": null,
  "score": null,
  "reason": "only 9 issues in this workspace carry a real priority; at least 40 are needed before a suggestion means anything",
  "trained_on": 9,
  "model_age_seconds": 0
}
```

**The refusal is the feature.** A classifier fitted on nine issues will still
return a label and a confident-looking probability, and that number is worse
than no answer because it invites somebody to trust it.

Two things that field is *not*:

- It is called `score`, not `confidence`. It is an uncalibrated softmax from a
  regularised model trained with `class_weight="balanced"`, which deliberately
  shifts probabilities away from the real class priors. Nothing here measures
  calibration. Treat it as a ranking signal, not as "87% sure".
- `NONE` is not a class. It is Robis's column default and means "nobody has
  triaged this", so it is excluded from training and from evaluation. This was
  a real bug: `if issue.priority` is true for the string `"NONE"`, which
  counted every untriaged issue as a labelled example and then scored the model
  on a class it can never output.

## Project plans

```bash
curl -s localhost:8000/plan -H 'content-type: application/json' -d '{
  "description": "I want to build a calculator app.",
  "people": [{"id": "mia", "name": "Mia", "roles": ["frontend"]},
             {"id": "ben", "name": "Ben", "roles": ["backend"]}]
}'
```

`POST /plan` takes a description, any answers already given, the people and
their roles (design, frontend, backend, testing), and any tasks added by hand.
It returns the platform and features it settled on, the questions worth asking
(at most five), and the tasks in an order they can be done in, each with its
assignee, start and end day, and what it waits for and why. It reads no
workspace data. The API asks it for drafts (`POST /workspaces/:id/plans/draft`,
sending member ids and roles, never names) and files an edited draft on a
board in one step (`POST /workspaces/:id/projects/:id/plans`).

**How it is built.** Nothing here is a paid service, and nothing is learned
from anyone's workspace.

- A **catalogue** of 36 building blocks, written by hand
  (`datasets/planner/catalogue.json`): set up the backend, agree the API
  contract, build the main screen, payments, search and so on, each with a
  role, a size in days, and what it waits for and why. It is **contract
  first**: screens wait for the agreed contract and a mock of it, not for the
  backend, so frontend and backend people work side by side, and only
  "Connect the screens to the real API" waits for both.
- A **feature model** (`planner/models.py`) reads the description: for each
  of ten features (accounts, saving, payments, notifications, search, live
  updates, uploads, admin, offline, reports), how likely the app needs it, and
  where it runs (web, phone, or API only). It is decided without asking only
  above 0.75 or below 0.25; in between it is asked, and the draft follows the
  model's lean until answered. It is trained on 3,000 descriptions composed
  from lists in `planner/training.py`.
- **Plain algorithms** (`planner/schedule.py`) do the rest: an order with
  every loop refused and named, redundant arrows removed, the critical path,
  and days, with each person doing one task at a time.
- A **task added by hand** gets its role's arrows from the catalogue (a new
  screen waits for the designs and the mock API; "Connect" waits for it), plus
  one to the block of the plan's feature its title is about, as the feature
  model reads it: "Discount codes for payments" waits for the payment work.

### Measured, on sets written by hand

```bash
.venv/bin/python -m robis_ml.planner.evaluate
```

54 descriptions and 30 added tasks in everyday words
(`datasets/planner/eval_*.json`), each put in `dev` or `test` when written.
Figures below are the 27 descriptions and 15 tasks in the test half; brackets are
95% intervals, and for F1 they resample whole descriptions, which is wider
and more honest than treating every feature as independent.

**Read these as a check that it works as designed, not as accuracy on real
input.** Five reasons, each found in review:

- The same person wrote the training lists, the labels, the keyword baseline
  and these sets. The labels follow the training lists' habits (a to-do list
  "saves"), and the keyword lists were written after reading the sets, which
  flatters the baseline.
- 8 of the 27 descriptions in the test half name an app from the training lists. On
  those the draft is near perfect; the rows below give the other 19 apart.
- The platform fix was worked out while reading sentences that are also in
  these sets, and the test half has now been read. A clean figure needs a
  new set nobody has looked at.
- Only the anchor threshold was chosen by sweeping dev. The others (0.75 and
  0.25 to decide, 0.5 for the draft, 0.7 for the platform) were set by hand.
- 27 descriptions is a small sample; the intervals say how small.

Features, F1 over every yes or no:

| | all 27 | 19 naming no training app |
| --- | --- | --- |
| Model's draft, before any answer | 0.64 [0.50-0.75] | 0.57 [0.44-0.68] |
| Keyword matching | 0.71 [0.59-0.81] | 0.71 [0.60-0.83] |
| Always "saving and accounts" | 0.37 [0.28-0.45] | 0.43 [0.34-0.51] |
| Model, its questions answered right | 0.80 [0.70-0.89] | 0.77 [0.65-0.87] |
| Keywords, as many questions at random | 0.78 [0.69-0.85] | 0.80 [0.72-0.88] |

**The model is not shown to beat keyword matching.** Its draft is worse, and
with questions answered the two are level within the noise (on dev the model
was ahead, 0.78 against 0.73, also within it). The questions do most of the
work, about two a description, and "answered right" is an upper bound: it
replans with every answer correct. What it does show: the features it
settles without asking are right 205 times of 225 (0.91 [0.87-0.94]), and
it settles 225 of the 267 it could.
Asking more (0.80 and 0.15) raised the answered figure to 0.83 on dev for
about one more question a description; how many questions people will
answer is a product choice, so the narrower band stayed.

Platform: of 17 descriptions in the test half that say where it runs, it settled 11 and
got all 11 right, and asked about 6; its best guess, counting those 6, was
right for 15 of 17. It asked for 8 of the 10 that do not say. Keyword
matching, which never asks, was right for 14 of 17.

Added tasks, arrows both ways (an arrow to a task further up the same chain
counts as right, since the order it gives is right):

| | precision | recall | F1 |
| --- | --- | --- | --- |
| Template plus the feature the title is about | 0.94 [0.82-0.98] | 0.70 [0.52-0.83] | **0.80** |
| Catalogue template alone | 0.95 [0.84-0.99] | 0.50 [0.33-0.67] | 0.66 |

The anchor can only fire in a plan with features: 9 of the 15 tasks in the test half,
where recall goes from 8 of 18 arrows to 14 of 18. The features are the
plan's own, as when someone adds a task to a plan in front of them. The
threshold is barely constrained: dev F1 moved between 0.76 and 0.78 across
0.0 to 0.8, so 0.2 is a tie-break, not a finding. The reason given was right
on all 7 exact matches, but reasons are nearly fixed by role, so that says
little.

### What did not work

- **A model for "does task A wait for task B".** The first design trained a
  second model on pairs of task titles, from the catalogue's own arrows. On
  the test set it scored 0.49 F1 against 0.66 for the plain template, and
  found 2 of 15 things an added task should wait for. It had learned the role
  template, roughly, and nothing about which feature a title belongs to:
  nothing in 38 titles teaches that "Profile page" goes with sign-in. It was
  removed. The feature model already knew which feature words point to, and
  using it for that is what the anchor rows above measure.
- **The word "app" decided the platform.** Most of the ways the training
  lists said "phone" contained the word "app", so "a calculator app" read as a
  phone app at 0.87 and was never asked. Each app's name was also paired with
  platforms at random, so names became platform cues ("recipe sharing site"
  read as phone). Fixed by taking platforms in turn for every app, adding
  "app" to names whatever the platform, and giving the platform its own model
  over single words with common ones dropped. "A calculator app" now asks.

## Why TF-IDF first, and embeddings now

This was written when TF-IDF was all there was; embeddings now serve (D2,
above), and TF-IDF is the fallback. The reasons below were the case for
starting with it:

1. **The corpus suits it.** One workspace's issues are short, few, and full of
   shared project vocabulary. That favours lexical matching and disadvantages a
   general-purpose embedding model that has seen none of it.
2. **It costs nothing.** Fits in milliseconds. No GPU, no warm-up, no weights
   to ship or version.
3. **Weights could not be downloaded then.** They can now, and the
   comparison above is what that made possible.

## Measuring it

```bash
.venv/bin/python -m robis_ml.evaluate <workspace-id>
```

Reports **macro-F1 over 5-fold stratified cross-validation, repeated 5 times**,
against a stratified-random baseline, plus a time-ordered holdout and a Brier
score. Exits non-zero unless the model clears the baseline by a margin.

Four deliberate choices:

- **Repeated k-fold, not one split.** A single holdout gives a number that
  moves by tens of points with the seed. Measured on a noise corpus, one run
  ranged from 0.155 to 0.448. The spread is the honest half of the result.
- **Macro-F1, not accuracy.** A real backlog is mostly `MEDIUM`, and a model
  that answers `MEDIUM` to everything scores well on accuracy while being
  worthless.
- **A stratified-random baseline, and a margin.** The obvious baseline,
  always answering the most common label, is far too weak: it scores near
  zero on macro-F1 by construction. Against a corpus of *random labels* the
  model scored 0.259 to that baseline's 0.193 and a bare "greater than" let
  it through as a pass. It had learned nothing; it just spread its guesses
  across three classes while the degenerate baseline put everything in one.
  Guessing in proportion to the class frequencies is what a signal-free
  model actually does, so beating *that* means something. It now scores
  0.259 against 0.296 on noise, and correctly fails.
- **A time-ordered holdout as well.** The random folds are optimistic here:
  the corpus is full of paraphrases, so a near-duplicate can sit in train
  while its twin sits in test. Training on the oldest and testing on the
  newest is what production looks like.

**No evaluation numbers are published here.** The seeded workspace has nine
triaged issues, which is below the threshold to fit at all. Quoting a metric
computed on nine rows would be the dishonest part of this module.

`DuplicateFinder` is measured separately, against a labelled set rather than
a workspace. See [Measured against a labelled set](#measured-against-a-labelled-set).

## Multi-tenancy, and what is not protected

Models are fitted and cached **per workspace**. Issues from one workspace never
enter another's vectorizer or training set. `data.py` takes a workspace id and
scopes its query by it; there is no code path that loads two workspaces into
one model. The query is parameterised, and the connection is opened
`default_transaction_read_only` so a stray write in this package is an error
from Postgres rather than a silent second writer to tables owned by
`backend/database`.

**Every endpoint except `/health` needs a bearer token.** The service reads it
from `ROBIS_ML_TOKEN` and refuses to start without one; the API sends the same
value as `ML_SERVICE_TOKEN`. Tokens are compared with `hmac.compare_digest`.
For local work against seeded data, `ROBIS_ML_ALLOW_ANONYMOUS=1` turns the check
off, and has to be set on purpose so that a forgotten variable fails closed.

The token says the caller is Robis's API, not which user is asking. The API has
already checked workspace membership before it calls here, and a non-member
gets 404 without the service being called at all.

## Staleness

A cached model is reused only while the workspace still matches the
`(count, max(updated_at))` fingerprint it was fitted against. That check runs
on every request and costs an indexed count, far less than the load and fit it
avoids, so an issue filed thirty seconds ago is findable immediately.

This replaced a five-minute TTL, which left a new issue invisible to duplicate
detection for five minutes, the exact moment somebody is most likely to file
the same thing twice. A 15-minute TTL remains as a backstop for anything the
fingerprint cannot see, and responses still carry `model_age_seconds`.

If the fingerprint lookup fails, the cached model is served rather than the
request failing: being unable to check freshness is not a reason to stop
answering.

## Layout

```
robis_ml/
  model.py             DuplicateFinder, TriageModel, compose_text, the vectorizer
  embeddings.py        MiniLM through ONNX Runtime: fetch, hash check, cache
  data.py              read-only Postgres loader, scoped by workspace
  evaluate.py          triage: repeated stratified k-fold against a baseline
  duplicate_eval.py    duplicates: precision and recall on the labelled set
  independent_eval.py  the second set: check, split, compare, report
  datasets/            the labelled duplicate set; independent/ the second set;
                       planner/ catalogue and eval sets
  planner/             project plans: catalogue, training, models, plan, schedule,
                       evaluate, routes (POST /plan)
  sample.py            POST /sample/similar: duplicates over a small sent corpus
  pairs.py             POST /similar-pairs: alike pairs among sent titles (Signals)
  service.py           FastAPI: /health, and /workspaces/{id}/similar, /triage
                       and /suggestions; includes POST /plan, /sample/similar
                       and /similar-pairs
  telemetry.py         JSON log lines and traces to an OTLP collector
  auth.py              shared bearer token
tests/
  test_model.py             the models, in memory, no database
  test_service.py           auth, tenant isolation, cache
  test_duplicate_eval.py    metrics, set integrity, threshold, comparison
  test_independent_eval.py  the second set: loader, split, the shipped set
  test_embeddings.py        hash checks, the blend, fallback to TF-IDF
  test_telemetry.py         log lines and spans
  test_planner_*.py         catalogue, models, schedule, plan, evaluation, POST /plan
  test_sample_similar.py    POST /sample/similar: auth, limits, cache, no kept query
```

`compose_text` is shared by the corpus and the query on purpose. They were two
implementations that happened to agree, which is train/serve skew waiting for
somebody to edit one of them.
