"""The planner's scheduling: plain graph algorithms over waits-for arrows.

No model here. Once the plan's tasks and their arrows are known, the order,
the critical path and the days are exact: the arrows form a directed graph,
and a loop in it is refused rather than guessed around.

An arrow is "this task waits for that one". A task whose arrow names a task
not in the plan simply does not wait for it, so a plan can lose a task
without its neighbours breaking.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class Wait:
    """One arrow: wait for task `key`, for `reason` (a short kind, see plan.py)."""

    key: str
    reason: str


@dataclass(frozen=True)
class Task:
    key: str
    title: str
    #: design, frontend, backend or testing.
    role: str
    #: Rough working days.
    days: float
    waits_for: tuple[Wait, ...] = ()


class CycleError(ValueError):
    """The arrows go round in a loop: nothing on it could ever start."""

    def __init__(self, keys: Sequence[str]) -> None:
        super().__init__(f"tasks wait for each other in a loop: {' -> '.join(keys)}")
        self.keys = tuple(keys)


def _waits_in_plan(tasks: Sequence[Task]) -> dict[str, list[str]]:
    known = {t.key for t in tasks}
    return {t.key: [w.key for w in t.waits_for if w.key in known] for t in tasks}


def _loop_among(left: set[str], waits: Mapping[str, list[str]]) -> list[str]:
    """A loop inside tasks that could not be ordered.

    Each of them still waits for one of the others, so following waits from
    any of them must come back round: the part from the first repeat is the
    loop itself, without tasks that only wait on it.
    """
    seen: list[str] = []
    at = min(left)
    while at not in seen:
        seen.append(at)
        at = next(w for w in waits[at] if w in left)
    return seen[seen.index(at) :]


def topological_order(tasks: Sequence[Task]) -> list[str]:
    """Keys so that every task comes after what it waits for.

    Kahn's algorithm, taking ready tasks in the order given, so a plan with
    few arrows reads in the order it was written.
    """
    waits = _waits_in_plan(tasks)
    done: list[str] = []
    placed: set[str] = set()
    left = [t.key for t in tasks]
    while left:
        ready = [k for k in left if all(w in placed for w in waits[k])]
        if not ready:
            raise CycleError(_loop_among(set(left), waits))
        done.extend(ready)
        placed.update(ready)
        left = [k for k in left if k not in placed]
    return done


def _reaches(waits: Mapping[str, Iterable[str]], start: str, target: str) -> bool:
    """Whether `start` waits for `target`, directly or along a chain."""
    stack = list(waits.get(start, ()))
    seen: set[str] = set()
    while stack:
        at = stack.pop()
        if at == target:
            return True
        if at in seen:
            continue
        seen.add(at)
        stack.extend(waits.get(at, ()))
    return False


def would_cycle(tasks: Sequence[Task], *, waiting: str, on: str) -> bool:
    """Whether a new arrow "`waiting` waits for `on`" would close a loop."""
    return waiting == on or _reaches(_waits_in_plan(tasks), on, waiting)


def reduce_waits(tasks: Sequence[Task]) -> list[Task]:
    """Drop an arrow another chain already implies (a transitive reduction).

    "Deploy waits for tests and for the API" says no more than "deploy waits
    for tests" when tests already wait for the API, and the extra arrow only
    clutters the drawing. Kept arrows keep their reasons.
    """
    waits = _waits_in_plan(tasks)
    reduced: list[Task] = []
    for t in tasks:
        direct = [w for w in t.waits_for if w.key in waits]
        kept = tuple(
            w
            for w in direct
            if not any(o.key != w.key and _reaches(waits, o.key, w.key) for o in direct)
        )
        reduced.append(Task(t.key, t.title, t.role, t.days, kept))
    return reduced


def _finishes(tasks: Sequence[Task]) -> tuple[dict[str, float], dict[str, list[str]]]:
    """Earliest finish of each task with unlimited people, and its arrows."""
    by_key = {t.key: t for t in tasks}
    waits = _waits_in_plan(tasks)
    finish: dict[str, float] = {}
    for key in topological_order(tasks):
        before = max((finish[w] for w in waits[key]), default=0.0)
        finish[key] = before + by_key[key].days
    return finish, waits


def critical_path(tasks: Sequence[Task]) -> list[str]:
    """The longest chain of waiting, in days: it sets the earliest finish.

    Shortening any task on it brings the end closer; shortening one off it
    does not.
    """
    if not tasks:
        return []
    finish, waits = _finishes(tasks)
    at: str | None = max(finish, key=lambda k: finish[k])
    path: list[str] = []
    while at is not None:
        path.append(at)
        at = max(waits[at], key=lambda k: finish[k], default=None)
    return path[::-1]


def _ranks(tasks: Sequence[Task]) -> dict[str, float]:
    """Days from a task's start to the end of the longest chain after it."""
    by_key = {t.key: t for t in tasks}
    waits = _waits_in_plan(tasks)
    after: dict[str, list[str]] = {t.key: [] for t in tasks}
    for key, before in waits.items():
        for w in before:
            after[w].append(key)
    rank: dict[str, float] = {}
    for key in reversed(topological_order(tasks)):
        rank[key] = by_key[key].days + max((rank[a] for a in after[key]), default=0.0)
    return rank


def schedule(
    tasks: Sequence[Task], people: Mapping[str, str | None]
) -> dict[str, tuple[float, float]]:
    """The day each task starts and ends, one task at a time per person.

    List scheduling: of the tasks whose arrows are all done, start the one
    that can start soonest, and on a tie the one heading the longest chain
    (so the critical path is never kept waiting for short work). A task with
    nobody on it waits only for its arrows. Not always the best possible
    plan, which is a hard problem, but a good one, and always the same for
    the same input.
    """
    by_key = {t.key: t for t in tasks}
    waits = _waits_in_plan(tasks)
    rank = _ranks(tasks)
    position = {t.key: i for i, t in enumerate(tasks)}
    free: dict[str, float] = {}
    days: dict[str, tuple[float, float]] = {}
    while len(days) < len(tasks):
        ready = [k for k in by_key if k not in days and all(w in days for w in waits[k])]

        def start_of(key: str) -> float:
            person = people.get(key)
            arrows = max((days[w][1] for w in waits[key]), default=0.0)
            return max(arrows, free.get(person, 0.0)) if person else arrows

        chosen = min(ready, key=lambda k: (start_of(k), -rank[k], position[k]))
        start = start_of(chosen)
        end = start + by_key[chosen].days
        days[chosen] = (start, end)
        person = people.get(chosen)
        if person:
            free[person] = end
    return days
