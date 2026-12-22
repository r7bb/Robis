"""A whole plan, from a description and the people on it."""

from __future__ import annotations

import pytest

from robis_ml.planner.plan import (
    MAX_QUESTIONS,
    Extra,
    Person,
    Plan,
    Planner,
    PlanRequest,
    app_name,
)
from robis_ml.planner.schedule import Task, Wait, topological_order

MIA = Person(id="mia", name="Mia", roles=("frontend",))
BEN = Person(id="ben", name="Ben", roles=("backend",))


@pytest.fixture(scope="module")
def planner() -> Planner:
    return Planner.trained()


def keys(plan: Plan) -> set[str]:
    return {t.key for t in plan.tasks}


def by_key(plan: Plan) -> dict:
    return {t.key: t for t in plan.tasks}


def as_tasks(plan: Plan) -> list[Task]:
    return [
        Task(t.key, t.title, t.role, t.days, tuple(Wait(w.key, w.reason) for w in t.waits_for))
        for t in plan.tasks
    ]


def test_a_calculator_for_two_people(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="I want to build a calculator app.", platform="web", people=(MIA, BEN)
        )
    )
    tasks = by_key(plan)
    assert {"contract", "core-api", "core-ui", "connect", "deploy-web"} <= keys(plan)
    assert tasks["core-api"].title == "Build the calculator core logic and endpoints"
    assert tasks["core-api"].assignee == "ben"
    assert tasks["core-ui"].assignee == "mia"
    # Nobody designs or tests: the frontend person does.
    assert tasks["design-screens"].assignee == "mia"
    assert tasks["ui-tests"].assignee == "mia"
    assert plan.critical_path and plan.finish_day > 0
    assert len(plan.questions) <= MAX_QUESTIONS
    # Listed in an order they can be done in.
    assert topological_order(as_tasks(plan)) == [t.key for t in plan.tasks]


def test_side_by_side_the_screen_starts_before_the_backend_is_done(planner: Planner) -> None:
    plan = planner.plan(PlanRequest(description="A calculator.", platform="web", people=(MIA, BEN)))
    tasks = by_key(plan)
    assert tasks["core-ui"].start < tasks["core-api"].end


def test_an_answer_decides_a_feature(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="A calculator.",
            platform="web",
            answers={"history": True},
            people=(MIA, BEN),
        )
    )
    assert {"data-model", "save-api", "history-ui"} <= keys(plan)
    history = next(f for f in plan.features if f.id == "history")
    assert history.included and history.source == "answer"
    assert all(q.id != "history" for q in plan.questions)


def test_an_answer_of_no_removes_a_feature_the_model_wanted(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="An online shop that takes card payments.",
            platform="web",
            answers={"payments": False},
        )
    )
    assert "payments-api" not in keys(plan)


def test_an_api_has_only_backend_work(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(description="A currency rates service.", platform="api", people=(MIA, BEN))
    )
    assert {t.role for t in plan.tasks} == {"backend"}
    assert {t.assignee for t in plan.tasks} == {"ben"}


def test_unsure_where_it_runs_asks(planner: Planner) -> None:
    plan = planner.plan(PlanRequest(description="A habit tracker."))
    assert plan.questions[0].id == "platform"


def test_said_where_it_runs_does_not_ask(planner: Planner) -> None:
    plan = planner.plan(PlanRequest(description="A habit tracker app for iPhone and Android."))
    assert plan.platform == "phone"
    assert all(q.id != "platform" for q in plan.questions)


def test_an_added_task_joins_the_plan_without_a_loop(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="A calculator.",
            platform="web",
            people=(MIA, BEN),
            extras=(Extra(title="Dark mode toggle", role="frontend"),),
        )
    )
    added = by_key(plan)["extra-1"]
    assert added.extra and added.assignee == "mia" and added.title == "Dark mode toggle"
    assert topological_order(as_tasks(plan)) == [t.key for t in plan.tasks]


def test_an_added_task_waits_for_the_feature_its_title_is_about(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="A shop.",
            platform="web",
            answers={"payments": True, "search": True},
            extras=(
                Extra(title="Filters on the search results", role="frontend"),
                Extra(title="Discount codes for payments", role="backend"),
            ),
        )
    )
    tasks = by_key(plan)
    assert {w.key for w in tasks["extra-1"].waits_for} == {"search-ui"}
    assert {w.key for w in tasks["extra-2"].waits_for} == {"payments-api"}
    assert all(w.reason == "needs-feature" for w in tasks["extra-1"].waits_for)
    assert "extra-1" in {w.key for w in tasks["connect"].waits_for}
    assert "extra-2" in {w.key for w in tasks["api-tests"].waits_for}


def test_an_added_task_about_no_feature_gets_its_roles_arrows(planner: Planner) -> None:
    plan = planner.plan(
        PlanRequest(
            description="A calculator.",
            platform="web",
            extras=(Extra(title="Logo and colour scheme", role="design"),),
        )
    )
    tasks = by_key(plan)
    assert tasks["extra-1"].waits_for == ()
    assert "extra-1" in {w.key for w in tasks["core-ui"].waits_for}


def test_an_added_task_with_an_unknown_role_is_refused(planner: Planner) -> None:
    with pytest.raises(ValueError, match="chef"):
        planner.plan(PlanRequest(description="A shop.", extras=(Extra("Cook", "chef"),)))


def test_nobody_named_nobody_assigned(planner: Planner) -> None:
    plan = planner.plan(PlanRequest(description="A calculator.", platform="web"))
    assert {t.assignee for t in plan.tasks} == {None}


def test_two_backend_people_share_the_backend_work(planner: Planner) -> None:
    ada = Person(id="ada", name="Ada", roles=("backend",))
    plan = planner.plan(
        PlanRequest(
            description="An online shop with accounts, search and payments.",
            platform="web",
            people=(MIA, BEN, ada),
        )
    )
    backend = {t.assignee for t in plan.tasks if t.role == "backend"}
    assert backend == {"ben", "ada"}


def test_one_person_does_everything(planner: Planner) -> None:
    solo = Person(id="sam", name="Sam", roles=("frontend",))
    plan = planner.plan(PlanRequest(description="A calculator.", platform="web", people=(solo,)))
    assert {t.assignee for t in plan.tasks} == {"sam"}


@pytest.mark.parametrize(
    ("text", "name"),
    [
        ("I want to build a calculator app.", "calculator"),
        ("We need a recipe sharing site where people upload photos.", "recipe sharing"),
        ("Build a simple to-do list.", "to-do list"),
        ("An online shop, with payments", "online shop"),
        ("Plan the thing", "app"),
        ("", "app"),
    ],
)
def test_the_app_is_named_from_the_description(text: str, name: str) -> None:
    assert app_name(text) == name


def test_a_pasted_wall_of_text_is_not_a_name() -> None:
    assert app_name("a " + "x" * 300 + " app") == "app"
