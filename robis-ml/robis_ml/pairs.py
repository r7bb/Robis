"""POST /similar-pairs: which of a list of titles are alike, for Signals.

The API sends the titles of the issues a workspace's customers asked for
and groups them into themes itself; this route only says which pairs are
alike and how much, with the same representation and threshold as the
duplicate finder, so a theme means what a duplicate hint means.

Stateless: nothing is fitted or kept but the shared sentence model's
vectors by text, which are a workspace's own issue titles, as the
duplicate finder keeps them. Nothing here logs a title.
"""

from __future__ import annotations

from typing import Annotated

import numpy as np
from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from .auth import require_service_token
from .embeddings import EMBEDDING_DUPLICATE_THRESHOLD, serving, shared_vectorizer
from .model import DEFAULT_DUPLICATE_THRESHOLD, compose_text, word_vectorizer

#: The most titles one request may send; the API caps its own list at this.
MAX_TEXTS = 3000
MAX_TEXT = 500
#: The most alike others kept for each title, best first, so an answer stays
#: bounded however alike a workspace's titles are. As many as a theme lists
#: (SIGNAL_THEME_ISSUES_MAX in the API), because the API groups around the
#: most asked-for title and needs its pair with every member: a smaller cap
#: would split one large theme into several.
MAX_NEIGHBOURS = 200
#: Rows compared at a time, so the similarities never fill memory at once.
CHUNK = 256
STRICT = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

router = APIRouter()


class PairsRequest(BaseModel):
    model_config = STRICT

    texts: Annotated[
        list[Annotated[str, Field(max_length=MAX_TEXT)]],
        Field(min_length=1, max_length=MAX_TEXTS),
    ]


class Pair(BaseModel):
    #: Indices into the texts sent, the lower first.
    a: int
    b: int
    score: float


class PairsResponse(BaseModel):
    pairs: list[Pair]
    #: The score a pair had to reach: the serving representation's measured one.
    threshold: float
    #: "minilm" or "tfidf".
    model: str


def _vectors(texts: list[str], representation: str):
    """Unit-length rows, or None when no text has a word left to compare.

    Each title is composed as the duplicate finder composes one, so the
    threshold measured there holds here.
    """
    documents = [compose_text(text, None) for text in texts]
    if representation == "minilm":
        return shared_vectorizer().transform(documents)
    try:
        return word_vectorizer().fit_transform(documents)
    except ValueError:
        return None


def alike_pairs(texts: list[str], representation: str, threshold: float) -> list[Pair]:
    """Each pair at or above ``threshold``, at most ``MAX_NEIGHBOURS`` per title, best first."""
    rows = _vectors(texts, representation)
    if rows is None:
        return []
    kept: dict[tuple[int, int], float] = {}
    for start in range(0, len(texts), CHUNK):
        block = rows[start : start + CHUNK] @ rows.T
        scores = block.toarray() if hasattr(block, "toarray") else np.array(block)
        for offset, row in enumerate(scores):
            index = start + offset
            row[index] = -1.0
            near = np.flatnonzero(row >= threshold)
            best = near[np.argsort(-row[near], kind="stable")][:MAX_NEIGHBOURS]
            for other in best:
                pair = (min(index, int(other)), max(index, int(other)))
                kept[pair] = round(min(1.0, float(row[other])), 4)
    return [Pair(a=a, b=b, score=score) for (a, b), score in sorted(kept.items())]


@router.post(
    "/similar-pairs",
    response_model=PairsResponse,
    dependencies=[Depends(require_service_token)],
)
def similar_pairs(body: PairsRequest) -> PairsResponse:
    """Which of the sent titles are alike, by index, with the bar they cleared."""
    representation = "minilm" if serving() else "tfidf"
    threshold = (
        EMBEDDING_DUPLICATE_THRESHOLD if representation == "minilm" else DEFAULT_DUPLICATE_THRESHOLD
    )
    return PairsResponse(
        pairs=alike_pairs(list(body.texts), representation, threshold),
        threshold=threshold,
        model=representation,
    )
