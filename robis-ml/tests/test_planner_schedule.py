"""The planner's scheduling: plain graph algorithms, no model.

Waits-for arrows form a graph. These check the order work can be done in,
that loops are refused, that an arrow already implied by a longer chain is
dropped, the longest chain of waiting (the critical path), and the days each
task starts and ends when one person does one thing at a time.
"""

from __future__ import annotations

import pytest

from robis_ml.planner.schedule import (
    CycleError,
    Task,
    Wait,
    critical_path,
    reduce_waits,
    schedule,
    topological_order,
    would_cycle,
)


def task(key: str, days: float = 1, *waits: str, role: str = "backend") -> Task:
    return Task(
        key=key,
        title=key,
        role=role,
        days=days,
        waits_for=tuple(Wait(key=w, reason="needs-feature") for w in waits),
    )


def test_order_puts_every_task_after_what_it_waits_for() -> None:
    tasks = [task("ui", 1, "contract"), task("api", 1, "contract"), task("contract")]
    order = topological_order(tasks)
    assert order.index("contract") < order.index("ui")
    assert order.index("contract") < order.index("api")


def test_order_keeps_the_given_order_where_nothing_waits() -> None:
    assert topological_order([task("a"), task("b"), task("c")]) == ["a", "b", "c"]


def test_a_loop_is_refused_naming_its_tasks() -> None:
    with pytest.raises(CycleError) as raised:
        topological_order([task("a", 1, "b"), task("b", 1, "a"), task("c")])
    assert set(raised.value.keys) == {"a", "b"}


def test_an_arrow_to_a_task_not_in_the_plan_is_ignored() -> None:
    assert topological_order([task("a", 1, "gone")]) == ["a"]


def test_would_cycle_sees_a_loop_through_a_longer_chain() -> None:
    tasks = [task("a"), task("b", 1, "a"), task("c", 1, "b")]
    # a waiting for c would close a -> c -> b -> a.
    assert would_cycle(tasks, waiting="a", on="c")
    assert not would_cycle(tasks, waiting="c", on="a")


def test_an_arrow_implied_by_a_longer_chain_is_dropped() -> None:
    # deploy waits for tests and for api; tests already waits for api.
    tasks = [task("api"), task("tests", 1, "api"), task("deploy", 1, "tests", "api")]
    reduced = {t.key: [w.key for w in t.waits_for] for t in reduce_waits(tasks)}
    assert reduced == {"api": [], "tests": ["api"], "deploy": ["tests"]}


def test_reducing_keeps_the_reason_on_the_arrow_that_stays() -> None:
    kept = Task("ui", "ui", "frontend", 1, (Wait("contract", "needs-contract"),))
    reduced = reduce_waits([task("contract"), kept])
    assert reduced[1].waits_for == (Wait("contract", "needs-contract"),)


def test_the_critical_path_is_the_longest_chain_of_waiting_in_days() -> None:
    tasks = [
        task("contract", 1),
        task("api", 3, "contract"),
        task("ui", 2, "contract"),
        task("connect", 1, "api", "ui"),
    ]
    assert critical_path(tasks) == ["contract", "api", "connect"]


def test_no_tasks_no_path() -> None:
    assert critical_path([]) == []


def test_two_people_work_side_by_side_once_the_contract_is_agreed() -> None:
    tasks = [
        task("contract", 1, role="backend"),
        task("api", 3, "contract", role="backend"),
        task("ui", 2, "contract", role="frontend"),
        task("connect", 1, "api", "ui", role="frontend"),
    ]
    days = schedule(tasks, {"contract": "ben", "api": "ben", "ui": "mia", "connect": "mia"})
    assert days["contract"] == (0, 1)
    assert days["api"] == (1, 4)
    assert days["ui"] == (1, 3)
    # Mia is free on day 3, but connecting waits for the API until day 4.
    assert days["connect"] == (4, 5)


def test_one_person_does_one_thing_at_a_time_longest_chain_first() -> None:
    tasks = [task("short", 1), task("long", 3), task("after", 2, "long")]
    days = schedule(tasks, dict.fromkeys(("short", "long", "after"), "ada"))
    # The task heading the longer chain goes first, so the plan ends sooner.
    assert days["long"] == (0, 3)
    assert max(end for _, end in days.values()) == 6


def test_a_task_with_nobody_on_it_waits_only_for_its_arrows() -> None:
    tasks = [task("a", 2), task("b", 1)]
    days = schedule(tasks, {"a": "ada", "b": None})
    assert days == {"a": (0, 2), "b": (0, 1)}
