"""Measure the project planner against hand-written labelled sets.

    python -m robis_ml.planner.evaluate

Two sets ship in ``datasets/planner``, both written by the same person who
wrote the training data. That is the largest caveat on every number here: the
models were never shown these sentences, but their author's habits are in
both. Treat the figures as a check that the models learned the task they were
given, not as a measure of how they do on what real people type.

**What is measured is what the planner does,** not the raw model. Features
and platform are scored through ``Planner.plan``, with its thresholds, its
question cap and its per-platform feature list. The arrows for a task someone
adds are scored through ``arrows_for_extras`` and ``reduce_waits``, as a plan
gets them.

**A question is not a mistake.** When the planner is unsure it asks, and the
person answers. So features are scored three ways: the draft before any answer,
the choices it made without asking, and the plan once the questions it asked
were answered correctly. How many questions that took is reported beside it.

**An implied arrow is a right arrow.** If a new task should wait for "Build
the main screen", waiting for "Design the screens" (which that already waits
for) is redundant, not wrong, and waiting for "Build the main screen" when the
label says "Design the screens" is still in the right order. Arrows the wrong
way round, or to unrelated tasks, are wrong.

**Thresholds are chosen on dev and reported on test.** Every item was put in
one split when it was written, before any score existed.

**Each is set beside a baseline** of plain rules, so a number means
something: keyword matching for features and platform, and for added tasks
the catalogue's contract-first template on its own, without the anchor the
feature model reads from the title.
"""

from __future__ import annotations

import json
import random
import sys
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, NoReturn

from ..duplicate_eval import wilson_interval
from .catalogue import Catalogue
from .plan import ANCHOR_SURE, Extra, Planner, PlanRequest, arrows_for_extras
from .schedule import Task, reduce_waits
from .training import APPS

DATASETS = Path(__file__).resolve().parent.parent / "datasets" / "planner"
DESCRIPTIONS = DATASETS / "eval_descriptions.json"
EXTRAS = DATASETS / "eval_extras.json"
SPLITS = ("dev", "test")
EXTRA_KEY = "extra-1"
#: Candidate anchor thresholds, swept on dev.
ANCHOR_THRESHOLDS = (0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8)
#: Past any probability: the anchor never fires, leaving the template alone.
TEMPLATE_ONLY = 1.01

#: The keyword baseline for features: a feature is wanted when any word appears.
FEATURE_WORDS: dict[str, tuple[str, ...]] = {
    "accounts": ("log in", "login", "sign up", "sign-up", "account", "profile", "members"),
    "history": ("save", "saved", "history", "past", "log ", "track", "keep"),
    "payments": ("pay", "card", "checkout", "deposit", "buy"),
    "notifications": ("remind", "notif", "email", "ping", "text", "sms"),
    "search": ("search", "find", "filter"),
    "realtime": ("live", "instantly", "real-time", "realtime", "chat", "at once"),
    "uploads": ("upload", "photo", "image", "pdf", "attach", "camera", "cv"),
    "admin": ("admin", "moderat", "manager", "staff"),
    "offline": ("offline", "no signal", "without internet"),
    "reports": ("chart", "report", "export", "csv", "summary", "totals"),
}
#: The prior baseline: the two features most apps in the sets need.
PRIOR = frozenset({"history", "accounts"})
PLATFORM_WORDS: dict[str, tuple[str, ...]] = {
    "api": ("api", "backend service", "microservice", "server-side"),
    "phone": ("iphone", "android", "ios", "phone", "mobile", "app store"),
    "web": ("website", "web", "browser", "site", "online"),
}


# --- The labelled sets -------------------------------------------------------


@dataclass(frozen=True)
class LabelledDescription:
    split: str
    text: str
    features: frozenset[str]
    #: None when the text does not say; the right answer is then to ask.
    platform: str | None


@dataclass(frozen=True)
class Arrow:
    key: str
    reason: str


@dataclass(frozen=True)
class LabelledExtra:
    split: str
    platform: str
    features: frozenset[str]
    title: str
    role: str
    waits_for: tuple[Arrow, ...]
    waited_by: tuple[str, ...]


def _fail(message: str) -> NoReturn:
    raise ValueError(message)


def _items(path: Path) -> list[dict[str, Any]]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    items = raw.get("items") if isinstance(raw, dict) else None
    if not isinstance(items, list) or not items:
        _fail(f"{path.name}: expected an object with a non-empty items list")
    return items


def _split(raw: Mapping[str, Any], where: str) -> str:
    split = raw.get("split")
    if split not in SPLITS:
        _fail(f"{where}: split must be one of {SPLITS}, not {split!r}")
    return str(split)


def _known(values: Iterable[str], allowed: Iterable[str], what: str, where: str) -> frozenset[str]:
    found, known = frozenset(values), frozenset(allowed)
    if found - known:
        _fail(f"{where}: unknown {what} {sorted(found - known)}")
    return found


def load_descriptions(catalogue: Catalogue, path: Path = DESCRIPTIONS) -> list[LabelledDescription]:
    made = []
    for n, raw in enumerate(_items(path)):
        where = f"{path.name} item {n}"
        platform = raw.get("platform")
        if platform is not None and platform not in catalogue.platforms:
            _fail(f"{where}: unknown platform {platform!r}")
        text = raw.get("text")
        if not isinstance(text, str) or not text.strip():
            _fail(f"{where}: text must be a non-empty string")
        features = _known(raw.get("features", []), catalogue.features, "features", where)
        made.append(LabelledDescription(_split(raw, where), text, features, platform))
    return made


def load_extras(catalogue: Catalogue, path: Path = EXTRAS) -> list[LabelledExtra]:
    made = []
    for n, raw in enumerate(_items(path)):
        where = f"{path.name} item {n}"
        platform = raw.get("platform")
        if not isinstance(platform, str) or platform not in catalogue.platforms:
            _fail(f"{where}: unknown platform {platform!r}")
        features = _known(raw.get("features", []), catalogue.features, "features", where)
        keys = {t.key for t in catalogue.tasks_for(platform, features, app="")}
        waits = tuple(Arrow(w["key"], w["reason"]) for w in raw.get("waits_for", []))
        _known((w.key for w in waits), keys, "waits_for keys (not in this plan)", where)
        _known((w.reason for w in waits), catalogue.reasons, "reasons", where)
        waited_by = tuple(raw.get("waited_by", []))
        _known(waited_by, keys, "waited_by keys (not in this plan)", where)
        if raw.get("role") not in catalogue.roles:
            _fail(f"{where}: unknown role {raw.get('role')!r}")
        made.append(
            LabelledExtra(
                _split(raw, where), platform, features, raw["title"], raw["role"], waits, waited_by
            )
        )
    return made


# --- Counting ----------------------------------------------------------------


@dataclass(frozen=True)
class Counts:
    """Hits against what was predicted and what was labelled."""

    right: int = 0
    predicted: int = 0
    #: Labels that were found, out of ``labelled``. Differs from ``right``
    #: when one prediction covers two labels, or two predictions one label.
    found: int = 0
    labelled: int = 0

    def __add__(self, other: Counts) -> Counts:
        return Counts(
            self.right + other.right,
            self.predicted + other.predicted,
            self.found + other.found,
            self.labelled + other.labelled,
        )

    @property
    def precision(self) -> float | None:
        return self.right / self.predicted if self.predicted else None

    @property
    def recall(self) -> float | None:
        return self.found / self.labelled if self.labelled else None

    @property
    def f1(self) -> float:
        p, r = self.precision, self.recall
        return 2 * p * r / (p + r) if p and r else 0.0


def set_counts(predicted: Iterable[str], labelled: Iterable[str]) -> Counts:
    p, t = set(predicted), set(labelled)
    return Counts(len(p & t), len(p), len(p & t), len(t))


def total(counts: Iterable[Counts]) -> Counts:
    return sum(counts, Counts())


# --- Features and platform -------------------------------------------------


@dataclass(frozen=True)
class FeatureScore:
    draft: Counts
    #: Features settled without asking: how many were right, of how many,
    #: and of how many the plan could have settled.
    decided_right: int
    decided: int
    decidable: int
    #: The planner run again with every question it asked answered
    #: correctly, platform included: an upper bound, since people err.
    answered: Counts
    #: Keyword matching given as many feature questions, at random.
    keyword_asked: Counts
    questions: int
    #: The platform it would use, asked or not, and whether it asked.
    platform_guess: str
    platform_asked: bool
    #: The text names an app from the training lists.
    known_app: bool


def _answered(
    planner: Planner, item: LabelledDescription, asked: set[str], platform: str
) -> set[str]:
    answers = {f: f in item.features for f in asked if f in planner.catalogue.features}
    again = planner.plan(
        PlanRequest(description=item.text, platform=item.platform or platform, answers=answers)
    )
    return {f.id for f in again.features if f.included}


def _keyword_asked(item: LabelledDescription, catalogue: Catalogue, count: int) -> set[str]:
    """Keyword matching, with ``count`` features chosen at random answered right."""
    rng = random.Random(item.text)
    asked = set(rng.sample(sorted(catalogue.features), k=count))
    return (keyword_features(item.text) - asked) | (item.features & asked)


def score_description(planner: Planner, item: LabelledDescription) -> FeatureScore:
    plan = planner.plan(PlanRequest(description=item.text))
    asked = {q.id for q in plan.questions}
    feature_questions = len(asked - {"platform"})
    sure = [f for f in plan.features if f.source == "model"]
    return FeatureScore(
        draft=set_counts({f.id for f in plan.features if f.included}, item.features),
        decided_right=sum(f.included == (f.id in item.features) for f in sure),
        decided=len(sure),
        decidable=len(plan.features),
        answered=set_counts(_answered(planner, item, asked, plan.platform), item.features),
        keyword_asked=set_counts(
            _keyword_asked(item, planner.catalogue, feature_questions), item.features
        ),
        questions=len(asked),
        platform_guess=plan.platform,
        platform_asked="platform" in asked,
        known_app=any(app.lower() in item.text.lower() for app, _ in APPS),
    )


def resampled_f1(per_item: Sequence[Counts], rounds: int = 2000) -> tuple[float, float]:
    """A 95% interval for F1, resampling whole descriptions or tasks.

    The Wilson intervals beside precision and recall treat every feature or
    arrow as independent; they are not (one description's are read
    together), so this is the wider and more honest of the two.
    """
    rng = random.Random(0)
    scores = sorted(total(rng.choices(per_item, k=len(per_item))).f1 for _ in range(rounds))
    return scores[int(rounds * 0.025)], scores[int(rounds * 0.975) - 1]


def keyword_features(text: str) -> set[str]:
    lowered = text.lower()
    return {f for f, words in FEATURE_WORDS.items() if any(w in lowered for w in words)}


def keyword_platform(text: str) -> str | None:
    lowered = text.lower()
    for platform, words in PLATFORM_WORDS.items():
        if any(w in lowered for w in words):
            return platform
    return None


# --- Added tasks -------------------------------------------------------------


def ancestors(tasks: Sequence[Task]) -> dict[str, frozenset[str]]:
    """Every task each one waits for, directly or further up the chain."""
    direct = {t.key: {w.key for w in t.waits_for} for t in tasks}
    found: dict[str, frozenset[str]] = {}

    def up(key: str) -> frozenset[str]:
        if key not in found:
            seen = set(direct.get(key, ()))
            for parent in direct.get(key, ()):
                seen |= up(parent)
            found[key] = frozenset(seen)
        return found[key]

    for task in tasks:
        up(task.key)
    return found


def arrow_counts(
    predicted: Iterable[str],
    labelled: Iterable[str],
    above: Mapping[str, frozenset[str]],
    *,
    before: bool,
) -> Counts:
    """Score arrows on one side of the new task, implied ones counting.

    before: the arrows are tasks the new one waits for. A prediction is right
    when it is a label or anything a label waits for (it must come first
    anyway); a label is found when a prediction is it or waits for it.
    Otherwise the arrows are tasks that wait for the new one, and the same
    holds the other way up the chain.
    """
    p, t = set(predicted), set(labelled)

    def covers(earlier: str, later: str) -> bool:
        return earlier == later or earlier in above.get(later, frozenset())

    if before:
        right = sum(any(covers(x, label) for label in t) for x in p)
        found = sum(any(covers(label, x) for x in p) for label in t)
    else:
        right = sum(any(covers(label, x) for label in t) for x in p)
        found = sum(any(covers(x, label) for x in p) for label in t)
    return Counts(right, len(p), found, len(t))


@dataclass(frozen=True)
class ArrowScore:
    waits_for: Counts
    waited_by: Counts
    #: Exact matches with the right reason, out of exact matches.
    reasons_right: int
    reasons_checked: int

    @property
    def both(self) -> Counts:
        return self.waits_for + self.waited_by


def _plan_tasks(catalogue: Catalogue, item: LabelledExtra) -> list[Task]:
    return catalogue.tasks_for(item.platform, item.features, app="the app")


def score_extra(planner: Planner, item: LabelledExtra, *, sure: float = ANCHOR_SURE) -> ArrowScore:
    """The arrows the planner gives the task, scored against its labels.

    sure above 1 leaves out the anchor: the catalogue's template alone.
    """
    tasks = _plan_tasks(planner.catalogue, item)
    above = ancestors(tasks)
    extra = Extra(item.title, item.role)
    placed = reduce_waits(
        arrows_for_extras(
            tasks, [extra], planner.catalogue, planner.features, item.features, sure=sure
        )
    )
    new = next(t for t in placed if t.key == EXTRA_KEY)
    waiting_on_it = {t.key for t in placed if any(w.key == EXTRA_KEY for w in t.waits_for)}
    reasons = {w.key: w.reason for w in new.waits_for}
    exact = [a for a in item.waits_for if a.key in reasons]
    return ArrowScore(
        waits_for=arrow_counts(reasons, (a.key for a in item.waits_for), above, before=True),
        waited_by=arrow_counts(waiting_on_it, item.waited_by, above, before=False),
        reasons_right=sum(reasons[a.key] == a.reason for a in exact),
        reasons_checked=len(exact),
    )


# --- Report ------------------------------------------------------------------


def _rate(successes: int, trials: int) -> str:
    interval = wilson_interval(successes, trials)
    if interval is None:
        return "n/a"
    low, high = interval
    return f"{successes / trials:.2f} [{low:.2f}-{high:.2f}] ({successes}/{trials})"


def _counts_line(name: str, c: Counts) -> str:
    return (
        f"  {name:<26} precision {_rate(c.right, c.predicted):<26} "
        f"recall {_rate(c.found, c.labelled):<26} F1 {c.f1:.2f}"
    )


def _f1_line(name: str, per_item: Sequence[Counts]) -> str:
    low, high = resampled_f1(per_item) if per_item else (0.0, 0.0)
    return f"{_counts_line(name, total(per_item))} [{low:.2f}-{high:.2f}]"


def _feature_lines(planner: Planner, chosen: Sequence[LabelledDescription]) -> None:
    scores = [score_description(planner, i) for i in chosen]
    print(_f1_line("draft, before answers", [s.draft for s in scores]))
    print(
        _f1_line(
            "keyword matching", [set_counts(keyword_features(i.text), i.features) for i in chosen]
        )
    )
    print(_f1_line("always saving + accounts", [set_counts(PRIOR, i.features) for i in chosen]))
    print(_f1_line("after answers (upper bound)", [s.answered for s in scores]))
    print(_f1_line("keywords + as many questions", [s.keyword_asked for s in scores]))
    right, made, could = (
        sum(getattr(s, k) for s in scores) for k in ("decided_right", "decided", "decidable")
    )
    print(f"  settled without asking: {_rate(right, made)} right, {made} of {could} settled")
    questions = sum(s.questions for s in scores)
    print(f"  questions asked: {questions} ({questions / max(len(chosen), 1):.1f} a description)")


def report_features(planner: Planner, items: Sequence[LabelledDescription], split: str) -> None:
    chosen = [i for i in items if i.split == split]
    scores = {i.text: score_description(planner, i) for i in chosen}
    new = [i for i in chosen if not scores[i.text].known_app]
    print(f"\nFeatures ({split}, {len(chosen)} descriptions; F1 interval resamples descriptions)")
    _feature_lines(planner, chosen)
    print(f"Features, only the {len(new)} naming no app from the training lists")
    _feature_lines(planner, new)
    said = [i for i in chosen if i.platform is not None]
    unsaid = [i for i in chosen if i.platform is None]
    settled = [i for i in said if not scores[i.text].platform_asked]
    right = sum(scores[i.text].platform_guess == i.platform for i in settled)
    print(f"Platform ({len(said)} say where it runs, {len(unsaid)} do not)")
    print(f"  said: right {right}, wrong {len(settled) - right}, asked {len(said) - len(settled)}")
    guessed = sum(scores[i.text].platform_guess == i.platform for i in said)
    print(f"  said, its best guess even where it asked: {_rate(guessed, len(said))}")
    asked = sum(scores[i.text].platform_asked for i in unsaid)
    print(f"  unsaid, asked: {_rate(asked, len(unsaid))}")
    rule = sum(keyword_platform(i.text) == i.platform for i in said)
    print(f"  keyword matching, right: {_rate(rule, len(said))}")


def choose_anchor_threshold(planner: Planner, items: Sequence[LabelledExtra]) -> float:
    """The anchor threshold with the best F1 on dev; on a tie, the stricter."""
    dev = [i for i in items if i.split == "dev"]
    print("\nAdded tasks, anchor threshold sweep (dev)")
    best: tuple[float, float] = (-1.0, 0.0)
    for sure in ANCHOR_THRESHOLDS:
        both = total(score_extra(planner, i, sure=sure).both for i in dev)
        print(f"  {sure:.1f}  F1 {both.f1:.2f}  arrows {both.predicted}")
        best = max(best, (round(both.f1, 9), sure))
    return best[1]


def report_arrows(
    planner: Planner, items: Sequence[LabelledExtra], split: str, sure: float
) -> None:
    chosen = [i for i in items if i.split == split]
    scores = [score_extra(planner, i, sure=sure) for i in chosen]
    template = [score_extra(planner, i, sure=TEMPLATE_ONLY) for i in chosen]
    print(f"\nAdded tasks, arrows ({split}, {len(chosen)} tasks, anchor threshold {sure:.1f})")
    print(_counts_line("waits for", total(s.waits_for for s in scores)))
    print(_counts_line("waited for by", total(s.waited_by for s in scores)))
    print(_counts_line("both", total(s.both for s in scores)))
    print(_counts_line("template alone", total(t.both for t in template)))
    can = [n for n, i in enumerate(chosen) if i.features]
    print(f"  only the {len(can)} in plans with features, where the anchor can fire:")
    print(_counts_line("  template plus anchor", total(scores[n].both for n in can)))
    print(_counts_line("  template alone", total(template[n].both for n in can)))
    checked = sum(s.reasons_checked for s in scores)
    print(f"  reason, on exact arrows:   {_rate(sum(s.reasons_right for s in scores), checked)}")


def evaluate() -> int:
    planner = Planner.trained()
    descriptions = load_descriptions(planner.catalogue)
    extras = load_extras(planner.catalogue)
    for split in SPLITS:
        report_features(planner, descriptions, split)
    sure = choose_anchor_threshold(planner, extras)
    for split in SPLITS:
        report_arrows(planner, extras, split, sure)
    if sure != ANCHOR_SURE:
        print(
            f"\nDev prefers an anchor threshold of {sure:.1f}; the planner uses {ANCHOR_SURE:.1f}."
        )
    return 0


def main() -> int:
    try:
        return evaluate()
    except ValueError as error:
        print(f"planner evaluation: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
