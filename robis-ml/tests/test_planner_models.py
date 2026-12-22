"""The planner's feature model learns what its training data says.

These check behaviour on clear cases, not accuracy: accuracy is measured on
the hand-written sets by `python -m robis_ml.planner.evaluate`, and the
numbers are in the README.
"""

from __future__ import annotations

import pytest

from robis_ml.planner.catalogue import load_catalogue
from robis_ml.planner.models import FeatureModel
from robis_ml.planner.training import APPS, SLOTS, descriptions


@pytest.fixture(scope="module")
def features() -> FeatureModel:
    return FeatureModel().fit(descriptions(count=1500), tuple(load_catalogue().features))


def test_training_data_is_the_same_every_time() -> None:
    assert descriptions(count=50) == descriptions(count=50)


def test_every_app_is_said_to_run_everywhere_equally_often() -> None:
    """Taking slots in turn keeps an app's name from becoming a platform cue."""
    made = descriptions(count=len(APPS) * len(SLOTS) * 2)
    for at, (app, _) in enumerate(APPS):
        said = [d.platform for d in made[at :: len(APPS)] if d.platform_said]
        assert sorted(said) == ["api", "api", "phone", "phone", "web", "web"], app


def test_the_word_app_alone_does_not_settle_where_it_runs(features: FeatureModel) -> None:
    assert max(features.read("I want to build a calculator app.").platforms.values()) < 0.7


def test_a_feature_said_outright_is_read(features: FeatureModel) -> None:
    reading = features.read("A recipe website where people upload photos and pay by card.")
    assert reading.features["uploads"] > 0.7
    assert reading.features["payments"] > 0.7
    assert reading.features["offline"] < 0.3


def test_a_plain_calculator_needs_little(features: FeatureModel) -> None:
    reading = features.read("I want to build a calculator app.")
    assert all(score < 0.5 for score in reading.features.values())


def test_where_it_runs_is_read_when_said(features: FeatureModel) -> None:
    assert features.read("A budget planner for iPhone and Android.").platform_best == "phone"
    assert features.read("A REST API for currency rates, no front end.").platform_best == "api"


def test_where_it_runs_is_unsure_when_unsaid(features: FeatureModel) -> None:
    reading = features.read("A habit tracker.")
    assert max(reading.platforms.values()) < 0.7


def test_lift_is_the_rise_over_an_empty_text(features: FeatureModel) -> None:
    lift = features.lift("Discount codes for card payments")
    assert max(lift, key=lambda f: lift[f]) == "payments"
    assert abs(features.lift("")["accounts"]) < 1e-9


def test_reading_before_fitting_is_refused() -> None:
    with pytest.raises(RuntimeError):
        FeatureModel().read("anything")
