"""The planner's catalogue of building blocks holds together.

Every arrow names a block that exists, for a reason the planner knows; no
platform's full plan can loop; and a block only belongs to features and
platforms the catalogue defines.
"""

from __future__ import annotations

import pytest

from robis_ml.planner.catalogue import Catalogue, load_catalogue
from robis_ml.planner.schedule import topological_order


@pytest.fixture(scope="module")
def catalogue() -> Catalogue:
    return load_catalogue()


def test_ids_are_unique(catalogue: Catalogue) -> None:
    ids = [b.id for b in catalogue.blocks]
    assert len(ids) == len(set(ids))


def test_every_arrow_names_a_block_and_a_known_reason(catalogue: Catalogue) -> None:
    ids = {b.id for b in catalogue.blocks}
    for block in catalogue.blocks:
        for wait in block.waits:
            assert wait.key in ids, (block.id, wait.key)
            assert wait.reason in catalogue.reasons, (block.id, wait.reason)


def test_added_task_arrows_name_blocks_and_known_reasons(catalogue: Catalogue) -> None:
    ids = {b.id for b in catalogue.blocks}
    assert set(catalogue.added_tasks) == set(catalogue.roles)
    for role, added in catalogue.added_tasks.items():
        for wait in (*added.waits_for, *added.waited_by):
            assert wait.key in ids, (role, wait.key)
            assert wait.reason in catalogue.reasons, (role, wait.reason)


def test_a_feature_block_is_found_by_role_within_the_plan(catalogue: Catalogue) -> None:
    keys = {t.key for t in catalogue.tasks_for("web", {"payments"}, app="x")}
    assert catalogue.feature_block("payments", "backend", keys) == "payments-api"
    assert catalogue.feature_block("payments", "frontend", keys) == "checkout-ui"
    assert catalogue.feature_block("search", "frontend", keys) is None


def test_blocks_use_only_known_roles_features_and_platforms(catalogue: Catalogue) -> None:
    for block in catalogue.blocks:
        assert block.role in catalogue.roles
        assert block.feature is None or block.feature in catalogue.features
        assert set(block.platforms) <= set(catalogue.platforms)


@pytest.mark.parametrize("platform", ["web", "phone", "api"])
def test_no_platform_loops_even_with_every_feature(catalogue: Catalogue, platform: str) -> None:
    tasks = catalogue.tasks_for(platform, set(catalogue.features), app="shop")
    assert len(topological_order(tasks)) == len(tasks)


def test_every_feature_adds_work_on_every_platform(catalogue: Catalogue) -> None:
    for platform in catalogue.platforms:
        base = {t.key for t in catalogue.tasks_for(platform, set(), app="x")}
        for feature in catalogue.features:
            more = {t.key for t in catalogue.tasks_for(platform, {feature}, app="x")}
            if platform == "api" and feature == "offline":
                continue  # Working offline is about screens; an API has none.
            assert more > base, (platform, feature)


def test_titles_take_the_app_name_and_the_platform(catalogue: Catalogue) -> None:
    web = {t.key: t.title for t in catalogue.tasks_for("web", set(), app="calculator")}
    phone = {t.key: t.title for t in catalogue.tasks_for("phone", set(), app="calculator")}
    assert web["core-api"] == "Build the calculator core logic and endpoints"
    assert web["setup-frontend"] == "Set up the frontend project"
    assert phone["setup-frontend"] == "Set up the phone app project"


def test_an_api_has_no_screens(catalogue: Catalogue) -> None:
    roles = {t.role for t in catalogue.tasks_for("api", set(catalogue.features), app="x")}
    assert roles == {"backend"}


def test_screens_wait_only_for_the_contract_until_connecting(catalogue: Catalogue) -> None:
    """Contract first: no screen waits for backend work except 'connect'."""
    tasks = catalogue.tasks_for("web", set(catalogue.features), app="x")
    backend = {t.key for t in tasks if t.role == "backend"} - {"contract"}
    for t in tasks:
        if t.role in {"frontend", "design"} and t.key not in {"connect", "deploy-web"}:
            assert not {w.key for w in t.waits_for} & backend, t.key


def test_features_are_distinct_questions(catalogue: Catalogue) -> None:
    questions = [f.question for f in catalogue.features.values()]
    assert len(questions) == len(set(questions))
