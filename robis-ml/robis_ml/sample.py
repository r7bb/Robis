"""POST /sample/similar: the duplicate finder over a small corpus the caller sends.

The landing page lets a visitor try the duplicate finder without an account.
The API sends their title with a fixed sample of made-up issues, so this
route reads no workspace and no database: the corpus is the request's own,
capped small, and the answer comes from the same `DuplicateFinder` and the
same threshold as the workspace route, so the demo shows what the composer
would.

A sample is fitted once and kept, a handful at most, keyed by its rows. The
visitor's title is never kept: with sentence embeddings the shared model
caches vectors by text, so the query goes through `QueryUncached`, which
encodes it without remembering it. Nothing here logs the title.
"""

from __future__ import annotations

from collections import OrderedDict
from threading import Lock
from typing import Annotated, Any, Protocol

import numpy as np
from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .auth import require_service_token
from .embeddings import EMBEDDING_DUPLICATE_THRESHOLD, serving, shared_vectorizer
from .model import (
    DEFAULT_DUPLICATE_THRESHOLD,
    DEFAULT_SIMILAR_LIMIT,
    DuplicateFinder,
    Issue,
    compose_text,
)

#: A sample is a demo, not a workspace: a few dozen titles at most.
MAX_CORPUS = 50
MAX_TITLE = 200
MAX_ID = 64
#: Fitted samples kept. The API always sends the same one; this bounds the rest.
MAX_SAMPLES = 4
STRICT = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

router = APIRouter()

Rows = tuple[tuple[str, str], ...]

_fitted: OrderedDict[tuple[str, Rows], DuplicateFinder] = OrderedDict()
_fitted_lock = Lock()


class _Encoder(Protocol):
    def encode(self, texts: list[str]) -> np.ndarray: ...


class QueryUncached:
    """The shared sentence model, used without its cache for the sample and the query.

    `DuplicateFinder` fits on the corpus and transforms the query; the shared
    model's own `fit_transform` and `transform` cache by text, which is right
    for a workspace's issues and wrong here: a query is a stranger's words,
    and a corpus sent to this endpoint must not push a workspace's vectors
    out. The fitted sample is kept by `_finder` instead, at most `MAX_SAMPLES`.
    """

    def __init__(self, shared: _Encoder) -> None:
        self._shared = shared

    def fit_transform(self, raw_documents: list[str]) -> Any:
        return self._shared.encode(raw_documents)

    def transform(self, raw_documents: list[str]) -> np.ndarray:
        return self._shared.encode(raw_documents)


def _representation() -> str:
    """Sentence embeddings where the model is here and verifies; word TF-IDF otherwise."""
    return "minilm" if serving() else "tfidf"


def _threshold(representation: str) -> float:
    return (
        EMBEDDING_DUPLICATE_THRESHOLD if representation == "minilm" else DEFAULT_DUPLICATE_THRESHOLD
    )


def _fit(rows: Rows, representation: str) -> DuplicateFinder:
    issues = [Issue(issue_id, title, None) for issue_id, title in rows]
    if representation == "minilm":
        return DuplicateFinder(issues, vectorizer=lambda: QueryUncached(shared_vectorizer()))
    return DuplicateFinder(issues)


def _finder(rows: Rows, representation: str) -> DuplicateFinder:
    key = (representation, rows)
    with _fitted_lock:
        found = _fitted.get(key)
        if found is not None:
            _fitted.move_to_end(key)
            return found
    # Fitted outside the lock: two first requests may both fit, which costs
    # a few milliseconds and keeps one slow fit from queueing the rest.
    finder = _fit(rows, representation)
    with _fitted_lock:
        _fitted[key] = finder
        _fitted.move_to_end(key)
        while len(_fitted) > MAX_SAMPLES:
            _fitted.popitem(last=False)
    return finder


class SampleIssue(BaseModel):
    model_config = STRICT

    id: str = Field(min_length=1, max_length=MAX_ID)
    title: str = Field(min_length=1, max_length=MAX_TITLE)


class SampleRequest(BaseModel):
    model_config = STRICT

    title: str = Field(min_length=1, max_length=MAX_TITLE)
    corpus: Annotated[list[SampleIssue], Field(min_length=1, max_length=MAX_CORPUS)]

    @model_validator(mode="after")
    def _one_id_each(self) -> SampleRequest:
        ids = [issue.id for issue in self.corpus]
        if len(ids) != len(set(ids)):
            raise ValueError("each sample issue needs its own id")
        return self


class SampleMatch(BaseModel):
    id: str
    title: str
    score: float


class SampleResponse(BaseModel):
    similar: list[SampleMatch]
    corpus_size: int
    #: The score a match had to reach: the serving representation's measured one.
    threshold: float
    #: "minilm" or "tfidf", so the caller can quote the right measurement.
    model: str


@router.post(
    "/sample/similar",
    response_model=SampleResponse,
    dependencies=[Depends(require_service_token)],
)
def sample_similar(body: SampleRequest) -> SampleResponse:
    """Issues in the sent corpus that look like the title, best first."""
    representation = _representation()
    threshold = _threshold(representation)
    rows: Rows = tuple((issue.id, issue.title) for issue in body.corpus)
    matches = _finder(rows, representation).query(
        compose_text(body.title, None), limit=DEFAULT_SIMILAR_LIMIT, threshold=threshold
    )
    return SampleResponse(
        similar=[SampleMatch(id=m.id, title=m.title, score=round(m.score, 4)) for m in matches],
        corpus_size=len(rows),
        threshold=threshold,
        model=representation,
    )
