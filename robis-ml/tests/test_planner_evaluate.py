"""The planner's evaluation: the labelled sets hold together and the scoring
counts what it says it counts."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from robis_ml.planner.catalogue import Catalogue, load_catalogue
from robis_ml.planner.evaluate import (
    TEMPLATE_ONLY,
    ancestors,
    arrow_counts,
    keyword_features,
    keyword_platform,
    load_descriptions,
    load_extras,
    resampled_f1,
    score_description,
    score_extra,
    set_counts,
    total,
)
from robis_ml.planner.plan import ANCHOR_SURE, Planner
from robis_ml.planner.schedule import Task, Wait

# A chain: setup <- screen <- connect.
CHAIN = [
    Task("setup", "Set up", "frontend", 1.0),
    Task("screen", "Screen", "frontend", 1.0, (Wait("setup", "needs-setup"),)),
    Task("connect", "Connect", "frontend", 1.0, (Wait("screen", "needs-feature"),)),
]


@pytest.fixture(scope="module")
def catalogue() -> Catalogue:
    return load_catalogue()


def test_both_sets_load_and_have_dev_and_test(catalogue: Catalogue) -> None:
    descriptions = load_descriptions(catalogue)
    extras = load_extras(catalogue)
    for items in (descriptions, extras):
        splits = [i.split for i in items]
        assert splits.count("dev") >= 10 and splits.count("test") >= 10
    assert any(d.platform is None for d in descriptions)
    assert len({d.text for d in descriptions}) == len(descriptions)


def test_a_set_naming_a_task_outside_its_plan_is_refused(
    catalogue: Catalogue, tmp_path: Path
) -> None:
    bad = {
        "items": [
            {
                "split": "dev",
                "platform": "web",
                "features": [],
                "title": "X",
                "role": "frontend",
                "waits_for": [{"key": "payments-api", "reason": "needs-feature"}],
                "waited_by": [],
            }
        ]
    }
    path = tmp_path / "extras.json"
    path.write_text(json.dumps(bad))
    with pytest.raises(ValueError, match="payments-api"):
        load_extras(catalogue, path)


def test_set_counts() -> None:
    c = set_counts({"a", "b", "c"}, {"b", "c", "d", "e"})
    assert (c.right, c.predicted, c.found, c.labelled) == (2, 3, 2, 4)
    assert total([c, c]).labelled == 8
    assert set_counts(set(), set()).f1 == 0.0


def test_waiting_for_something_earlier_in_the_chain_is_right_but_finds_nothing() -> None:
    above = ancestors(CHAIN)
    assert above["connect"] == {"screen", "setup"}

    # Label: waits for screen. Predicting setup is in the right order, and
    # redundant: it does not stand in for waiting on the screen.
    c = arrow_counts({"setup"}, {"screen"}, above, before=True)
    assert (c.right, c.found) == (1, 0)
    # Predicting connect, which waits for the screen, covers the label.
    c = arrow_counts({"connect"}, {"screen"}, above, before=True)
    assert (c.right, c.found) == (0, 1)


def test_being_waited_for_from_further_down_the_chain_counts_the_other_way() -> None:
    above = ancestors(CHAIN)
    # Label: connect waits for the new task. The screen waiting for it means
    # connect does too.
    c = arrow_counts({"screen"}, {"connect"}, above, before=False)
    assert (c.right, c.found) == (0, 1)
    c = arrow_counts({"connect"}, {"screen"}, above, before=False)
    assert (c.right, c.found) == (1, 0)


def test_keyword_baselines() -> None:
    assert keyword_features("Users sign up and pay by card") == {"accounts", "payments"}
    assert keyword_platform("An app for iPhone") == "phone"
    assert keyword_platform("A habit tracker") is None


def test_the_anchor_adds_what_the_template_misses(catalogue: Catalogue) -> None:
    planner = Planner.trained()
    item = next(i for i in load_extras(catalogue) if i.title == "Filters on the search results")
    anchored = score_extra(planner, item, sure=ANCHOR_SURE)
    template = score_extra(planner, item, sure=TEMPLATE_ONLY)
    assert anchored.waits_for.found == 1
    assert template.waits_for.found == 0


def test_the_resampled_interval_holds_the_f1_and_is_repeatable() -> None:
    per_item = [set_counts({"a"}, {"a"}), set_counts({"b"}, {"c"}), set_counts({"d"}, {"d", "e"})]
    low, high = resampled_f1(per_item, rounds=500)
    assert low <= total(per_item).f1 <= high
    assert resampled_f1(per_item, rounds=500) == (low, high)


def test_answering_its_questions_never_makes_a_description_worse(catalogue: Catalogue) -> None:
    planner = Planner.trained()
    for item in load_descriptions(catalogue)[:10]:
        score = score_description(planner, item)
        assert score.answered.f1 >= score.draft.f1 - 1e-9 or score.platform_asked, item.text
