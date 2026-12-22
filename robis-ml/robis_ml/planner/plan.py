"""A whole plan: from an app's description and the people on it to tasks,
who does each, what waits for what, and the days.

The models suggest; the plan says where each choice came from. A feature is
decided by an answer when there is one, else by the model when it is sure
either way, and asked about when it is not. Arrows between catalogue tasks
are the catalogue's own. A task someone adds gets its role's arrows from the
catalogue, plus one to the block of the feature its title is about, as the
feature model reads it; never one that would close a loop.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from functools import lru_cache

from .catalogue import Catalogue, load_catalogue
from .models import FeatureModel, Reading
from .schedule import (
    Task,
    Wait,
    critical_path,
    reduce_waits,
    schedule,
    topological_order,
    would_cycle,
)
from .training import descriptions

#: Sure enough a feature is needed to include it without asking.
DECIDE_YES = 0.75
#: Sure enough it is not, to leave it out without asking.
DECIDE_NO = 0.25
#: Between the two, the draft includes a feature from this score until answered.
DRAFT_CUT = 0.5
#: Sure enough of the platform not to ask where it runs.
PLATFORM_SURE = 0.7
#: At most this many questions at once, the least sure first.
MAX_QUESTIONS = 5
#: How far an added task's title must raise a feature's score (over an empty
#: text's) for the task to wait for that feature's own block. Chosen on the dev half of the
#: labelled added tasks (see evaluate.py). Low, because only features the plan
#: already has are candidates.
ANCHOR_SURE = 0.2
#: The reason an added task waits for its feature's block.
ANCHOR_REASON = "needs-feature"
#: Days an added task is given until someone says otherwise.
EXTRA_DAYS = 1.0
DEFAULT_PLATFORM = "web"


@dataclass(frozen=True)
class Person:
    id: str
    name: str
    roles: tuple[str, ...] = ()


@dataclass(frozen=True)
class Extra:
    """A task someone added to the plan themselves."""

    title: str
    role: str
    days: float = EXTRA_DAYS


@dataclass(frozen=True)
class PlanRequest:
    description: str
    #: Given when known (asked, or chosen); else read from the description.
    platform: str | None = None
    #: Feature id -> wanted, from answered questions.
    answers: Mapping[str, bool] = field(default_factory=dict)
    people: tuple[Person, ...] = ()
    extras: tuple[Extra, ...] = ()


@dataclass(frozen=True)
class FeatureChoice:
    id: str
    label: str
    #: The model's probability that the app needs it.
    score: float
    included: bool
    #: "answer" when someone said so, "model" when the model was sure,
    #: "unsure" when it was not and the draft follows its lean until answered.
    source: str


@dataclass(frozen=True)
class Question:
    #: "platform", or a feature id.
    id: str
    text: str
    #: The model's lean: for a feature, the probability it is needed.
    score: float


@dataclass(frozen=True)
class PlanWait:
    key: str
    reason: str
    #: How the reason reads ("needs the agreed API contract").
    because: str


@dataclass(frozen=True)
class PlanTask:
    key: str
    title: str
    role: str
    days: float
    assignee: str | None
    waits_for: tuple[PlanWait, ...]
    start: float
    end: float
    critical: bool
    #: Added by someone, not from the catalogue.
    extra: bool = False


@dataclass(frozen=True)
class Plan:
    app: str
    platform: str
    platform_label: str
    features: tuple[FeatureChoice, ...]
    questions: tuple[Question, ...]
    #: In an order they can be done in.
    tasks: tuple[PlanTask, ...]
    critical_path: tuple[str, ...]
    #: Working days until the last task ends, with each person doing one thing at a time.
    finish_day: float


_ARTICLE = re.compile(
    r"\b(?:a|an)\s+(.+?)(?=[,.;:!?]|\s+(?:that|where|which|with|for|and|so|to|as|on|in)\s|$)",
    re.IGNORECASE,
)
_PLAIN = {"simple", "small", "basic", "new", "little", "quick", "tiny"}
_KIND = {"app", "application", "website", "site", "web app", "mobile app", "tool", "service", "api"}
_MAX_NAME_WORDS = 5
#: Longer than this and it is not a name but a sentence, or something pasted.
_MAX_NAME_CHARS = 40


def _without_kind(words: list[str]) -> list[str]:
    """Drop trailing words that say what kind of thing it is: "app", "web app"."""
    while words:
        if len(words) > 1 and " ".join(words[-2:]).lower() in _KIND:
            words = words[:-2]
        elif words[-1].lower() in _KIND:
            words = words[:-1]
        else:
            break
    return words


def app_name(description: str) -> str:
    """What the app is called in task titles: "a calculator app" -> "calculator"."""
    found = _ARTICLE.search(description.strip())
    if not found:
        return "app"
    words = found.group(1).split()
    while words and words[0].lower() in _PLAIN:
        words = words[1:]
    words = _without_kind(words)
    name = " ".join(words)
    if not words or len(words) > _MAX_NAME_WORDS or len(name) > _MAX_NAME_CHARS:
        return "app"
    return name


def _choose_platform(
    request: PlanRequest, reading: Reading, catalogue: Catalogue
) -> tuple[str, Question | None]:
    given = request.platform
    if given is not None and given in catalogue.platforms:
        return given, None
    best = reading.platform_best
    sure = reading.platforms[best]
    if sure >= PLATFORM_SURE:
        return best, None
    return best or DEFAULT_PLATFORM, Question("platform", catalogue.platform_question, sure)


def _choose_features(
    request: PlanRequest, reading: Reading, catalogue: Catalogue, platform: str
) -> tuple[list[FeatureChoice], list[Question]]:
    choices: list[FeatureChoice] = []
    questions: list[Question] = []
    base = len(catalogue.tasks_for(platform, set(), app=""))
    for feature in catalogue.features.values():
        score = reading.features.get(feature.id, 0.0)
        if len(catalogue.tasks_for(platform, {feature.id}, app="")) == base:
            # No work on this platform (offline, for an API): not a choice.
            continue
        if feature.id in request.answers:
            choices.append(
                FeatureChoice(
                    feature.id, feature.label, score, request.answers[feature.id], "answer"
                )
            )
        elif score >= DECIDE_YES or score <= DECIDE_NO:
            choices.append(
                FeatureChoice(feature.id, feature.label, score, score >= DECIDE_YES, "model")
            )
        else:
            choices.append(
                FeatureChoice(feature.id, feature.label, score, score >= DRAFT_CUT, "unsure")
            )
            questions.append(Question(feature.id, feature.question, score))
    return choices, questions


def anchor_for(
    extra: Extra,
    keys: Collection[str],
    plan_features: Collection[str],
    catalogue: Catalogue,
    features: FeatureModel,
    *,
    sure: float = ANCHOR_SURE,
) -> Wait | None:
    """The block of the plan's feature an added task's title is about, if any."""
    added = catalogue.added_tasks.get(extra.role)
    if added is None or not added.anchors or not plan_features:
        return None
    scores = features.lift(extra.title)
    score, feature = max((scores.get(f, 0.0), f) for f in plan_features)
    if score < sure:
        return None
    block = catalogue.feature_block(feature, extra.role, keys)
    return Wait(block, ANCHOR_REASON) if block else None


def arrows_for_extras(
    tasks: list[Task],
    extras: Sequence[Extra],
    catalogue: Catalogue,
    features: FeatureModel,
    plan_features: Collection[str],
    *,
    sure: float = ANCHOR_SURE,
) -> list[Task]:
    """Add each extra task with its role's arrows and its feature's, never a loop."""
    keys = {t.key for t in tasks}
    for n, extra in enumerate(extras, start=1):
        key = f"extra-{n}"
        tasks = [*tasks, Task(key=key, title=extra.title, role=extra.role, days=extra.days)]
        added = catalogue.added_tasks.get(extra.role)
        if added is None:
            continue
        anchor = anchor_for(extra, keys, plan_features, catalogue, features, sure=sure)
        for wait in (*added.waits_for, *((anchor,) if anchor else ())):
            if wait.key in keys and not would_cycle(tasks, waiting=key, on=wait.key):
                tasks = _with_wait(tasks, key, wait)
        for wait in added.waited_by:
            if wait.key in keys and not would_cycle(tasks, waiting=wait.key, on=key):
                tasks = _with_wait(tasks, wait.key, Wait(key, wait.reason))
    return tasks


def _with_wait(tasks: list[Task], key: str, wait: Wait) -> list[Task]:
    return [
        Task(t.key, t.title, t.role, t.days, (*t.waits_for, wait)) if t.key == key else t
        for t in tasks
    ]


def _candidates(role: str, people: Sequence[Person], catalogue: Catalogue) -> list[Person]:
    having = [p for p in people if role in p.roles]
    if having:
        return having
    fallback = catalogue.fallback_roles.get(role)
    if fallback:
        having = [p for p in people if fallback in p.roles]
        if having:
            return having
    return list(people) if len(people) == 1 else []


def assign(
    tasks: Sequence[Task], people: Sequence[Person], catalogue: Catalogue
) -> dict[str, str | None]:
    """Each task to someone with its role, sharing the days evenly among them."""
    load = {p.id: 0.0 for p in people}
    by_key = {t.key: t for t in tasks}
    who: dict[str, str | None] = {}
    for key in topological_order(tasks):
        task = by_key[key]
        candidates = _candidates(task.role, people, catalogue)
        if not candidates:
            who[key] = None
            continue
        chosen = min(candidates, key=lambda p: load[p.id])
        who[key] = chosen.id
        load[chosen.id] += task.days
    return who


def _plan_task(
    task: Task,
    assignee: str | None,
    days: tuple[float, float],
    critical: bool,
    catalogue: Catalogue,
) -> PlanTask:
    return PlanTask(
        key=task.key,
        title=task.title,
        role=task.role,
        days=task.days,
        assignee=assignee,
        waits_for=tuple(
            PlanWait(w.key, w.reason, catalogue.reasons.get(w.reason, w.reason))
            for w in task.waits_for
        ),
        start=days[0],
        end=days[1],
        critical=critical,
        extra=task.key.startswith("extra-"),
    )


class Planner:
    def __init__(self, catalogue: Catalogue, features: FeatureModel) -> None:
        self.catalogue = catalogue
        self.features = features

    @classmethod
    def trained(cls) -> Planner:
        """The catalogue and the feature model fitted on the training data (about a second)."""
        return _trained()

    def plan(self, request: PlanRequest) -> Plan:
        catalogue = self.catalogue
        reading = self.features.read(request.description)
        platform, platform_question = _choose_platform(request, reading, catalogue)
        choices, feature_questions = _choose_features(request, reading, catalogue, platform)
        app = app_name(request.description)
        included = {c.id for c in choices if c.included}
        tasks = catalogue.tasks_for(platform, included, app=app)
        unknown = {e.role for e in request.extras} - set(catalogue.roles)
        if unknown:
            raise ValueError(f"unknown roles for added tasks: {sorted(unknown)}")
        extras = request.extras
        tasks = reduce_waits(arrows_for_extras(tasks, extras, catalogue, self.features, included))
        order = topological_order(tasks)
        by_key = {t.key: t for t in tasks}
        tasks = [by_key[k] for k in order]
        who = assign(tasks, request.people, catalogue)
        days = schedule(tasks, who)
        path = critical_path(tasks)
        questions = sorted(feature_questions, key=lambda q: abs(q.score - DRAFT_CUT))
        if platform_question:
            questions = [platform_question, *questions]
        return Plan(
            app=app,
            platform=platform,
            platform_label=catalogue.platforms[platform],
            features=tuple(choices),
            questions=tuple(questions[:MAX_QUESTIONS]),
            tasks=tuple(
                _plan_task(t, who[t.key], days[t.key], t.key in path, catalogue) for t in tasks
            ),
            critical_path=tuple(path),
            finish_day=max((end for _, end in days.values()), default=0.0),
        )


@lru_cache(maxsize=1)
def _trained() -> Planner:
    catalogue = load_catalogue()
    return Planner(catalogue, FeatureModel().fit(descriptions(), tuple(catalogue.features)))
