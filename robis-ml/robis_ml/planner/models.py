"""The planner's model, fitted on the training data in training.py.

`FeatureModel` reads an app's description and gives, for each feature in
the catalogue, how likely the app needs it, and for each platform, how
likely it runs there. The planner decides a feature itself only when the
model is sure either way, and asks about the rest. It also reads the title
of a task someone adds, to tell which of the plan's features it belongs to.

Features are word and letter n-gram TF-IDF into one logistic regression
each; the platform is single words into one more. Small, quick to fit
(about a second on a laptop processor), and the same answer for the same
input. Scores are probabilities from a regularised linear model, not
calibrated certainties; the evaluation measures how the planner's choices
built on them hold up.

A second model, for whether one task waits for another, was built, measured
against plain rules and removed: see the README.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion

from .training import Description


def _text_features() -> FeatureUnion:
    """Words and word pairs, and letter runs inside words, so a typo or a
    plural still lands near the word it means."""
    return FeatureUnion(
        [
            ("words", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)),
            (
                "letters",
                TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True),
            ),
        ]
    )


def _platform_words() -> TfidfVectorizer:
    """Single words, common ones dropped. Word pairs and letter runs let the
    platform model learn an app's name or a word like "for" as a platform cue;
    on single content words only "website", "iPhone" or "API" can decide."""
    return TfidfVectorizer(stop_words="english", sublinear_tf=True)


@dataclass(frozen=True)
class Reading:
    #: Feature id -> probability the app needs it.
    features: dict[str, float]
    #: Platform id -> probability it runs there.
    platforms: dict[str, float]

    @property
    def platform_best(self) -> str:
        return max(self.platforms, key=lambda p: self.platforms[p])


class FeatureModel:
    """A description's features (one yes/no model each) and platform."""

    def __init__(self, strength: float = 4.0) -> None:
        #: Inverse regularisation, C in scikit-learn: higher fits the
        #: training text more closely.
        self.strength = strength
        self._text: FeatureUnion | None = None
        self._features: dict[str, LogisticRegression | float] = {}
        self._platform_text: TfidfVectorizer | None = None
        self._platform: LogisticRegression | None = None
        self._baseline: dict[str, float] = {}

    def fit(self, examples: Sequence[Description], feature_ids: Sequence[str]) -> FeatureModel:
        """Fit one model per feature id, and the platform model."""
        self._text = _text_features()
        x = self._text.fit_transform([e.text for e in examples])
        for feature in feature_ids:
            y = np.array([feature in e.features for e in examples])
            if y.all() or not y.any():
                # Never or always seen: no model can learn a difference.
                self._features[feature] = float(y.mean())
                continue
            self._features[feature] = LogisticRegression(C=self.strength, max_iter=2000).fit(x, y)
        self._platform_text = _platform_words()
        self._platform = LogisticRegression(C=self.strength, max_iter=2000).fit(
            self._platform_text.fit_transform([e.text for e in examples]),
            [e.platform for e in examples],
        )
        self._baseline = self.read("").features
        return self

    def read(self, text: str) -> Reading:
        if self._text is None or self._platform_text is None or self._platform is None:
            raise RuntimeError("the feature model is not fitted")
        x = self._text.transform([text])
        features = {
            feature: model if isinstance(model, float) else float(model.predict_proba(x)[0, 1])
            for feature, model in self._features.items()
        }
        sure = self._platform.predict_proba(self._platform_text.transform([text]))[0]
        platforms = {str(name): float(p) for name, p in zip(self._platform.classes_, sure)}
        return Reading(features=features, platforms=platforms)

    def lift(self, text: str) -> dict[str, float]:
        """How far a text raises each feature above what an empty one reads.

        Some features lean yes on any text (most apps have accounts), so on a
        short title the raw score favours them; the rise is what the words
        themselves say.
        """
        return {f: p - self._baseline.get(f, 0.0) for f, p in self.read(text).features.items()}
