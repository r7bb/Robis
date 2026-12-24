"""POST /sample/similar: the duplicate finder over a small corpus sent with the request.

This is what the landing page's public demo reaches, through the API: a
visitor's title against a fixed sample of made-up issues. No workspace, no
database. What matters is that it is closed without a token, that it refuses
anything but a small, well-formed corpus, that it answers the way the
workspace route does (same finder, same threshold), and that it keeps no
copy of the visitor's words.
"""

from __future__ import annotations

import importlib

import numpy as np
import pytest
from fastapi.testclient import TestClient

from robis_ml import auth, model, sample

TOKEN = "test-service-token"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}

CORPUS = [
    {"id": "sample-01", "title": "Rate limit the auth endpoints"},
    {"id": "sample-02", "title": "Fix the contact form on small phones"},
    {"id": "sample-03", "title": "Choose the new typeface"},
    {"id": "sample-04", "title": "Cursor pagination for issue lists"},
]


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv(auth.TOKEN_ENV, TOKEN)
    monkeypatch.delenv(auth.ALLOW_ANONYMOUS_ENV, raising=False)
    importlib.reload(sample)
    service = importlib.reload(importlib.import_module("robis_ml.service"))
    return TestClient(service.app)


def ask(client: TestClient, title: str, corpus: list[dict] | None = None, **extra: object):
    body = {"title": title, "corpus": CORPUS if corpus is None else corpus, **extra}
    return client.post("/sample/similar", json=body, headers=HEADERS)


def test_it_needs_the_token(client: TestClient) -> None:
    response = client.post("/sample/similar", json={"title": "x", "corpus": CORPUS})
    assert response.status_code == 401


def test_a_paraphrase_is_found_with_its_score_and_the_threshold(client: TestClient) -> None:
    response = ask(client, "Throttle the auth endpoints against brute force")

    assert response.status_code == 200
    body = response.json()
    assert body["model"] == "tfidf"
    assert body["threshold"] == model.DEFAULT_DUPLICATE_THRESHOLD
    assert body["corpus_size"] == len(CORPUS)
    assert [m["id"] for m in body["similar"]] == ["sample-01"]
    assert body["similar"][0]["title"] == "Rate limit the auth endpoints"
    assert body["similar"][0]["score"] >= body["threshold"]


def test_it_answers_as_the_finder_itself_does(client: TestClient) -> None:
    title = "Contact form is broken on phones"
    finder = model.DuplicateFinder([model.Issue(row["id"], row["title"], None) for row in CORPUS])
    expected = finder.query(model.compose_text(title, None))

    body = ask(client, title).json()

    assert [(m["id"], m["score"]) for m in body["similar"]] == [
        (m.id, round(m.score, 4)) for m in expected
    ]


def test_an_unrelated_title_finds_nothing(client: TestClient) -> None:
    body = ask(client, "Order more coffee for the office").json()
    assert body["similar"] == []


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"title": ""}, "empty title"),
        ({"title": "x" * 201}, "title too long"),
        ({"corpus": []}, "empty corpus"),
        (
            {"corpus": [{"id": f"s{n}", "title": f"Issue {n}"} for n in range(51)]},
            "corpus too large",
        ),
        ({"corpus": [{"id": "a", "title": "One"}, {"id": "a", "title": "Two"}]}, "repeated id"),
        ({"corpus": [{"id": "a", "title": "One", "priority": "HIGH"}]}, "unknown field"),
        ({"corpus": [{"id": "a" * 65, "title": "One"}]}, "id too long"),
        ({"workspace_id": "11111111-1111-4111-8111-111111111111"}, "unknown field"),
    ],
)
def test_it_refuses_what_it_was_not_built_for(client: TestClient, change: dict, why: str) -> None:
    body = {"title": "Rate limit", "corpus": CORPUS, **change}
    response = client.post("/sample/similar", json=body, headers=HEADERS)
    assert response.status_code == 422, why


def test_the_same_corpus_is_fitted_once(client: TestClient, monkeypatch) -> None:
    fits = []
    real = sample._fit

    def counting(rows, representation):
        fits.append(rows)
        return real(rows, representation)

    monkeypatch.setattr(sample, "_fit", counting)
    ask(client, "Rate limit the search endpoint")
    ask(client, "Throttle logins")
    ask(client, "Pick a font", corpus=CORPUS[:2])

    assert len(fits) == 2


def test_the_fitted_samples_kept_are_bounded(client: TestClient) -> None:
    for n in range(sample.MAX_SAMPLES + 3):
        ask(client, "Rate limit", corpus=[{"id": "a", "title": f"Corpus number {n}"}])
    assert len(sample._fitted) == sample.MAX_SAMPLES


class RecordingVectorizer:
    """Stands in for the shared sentence model: remembers every text it keeps."""

    def __init__(self) -> None:
        self.kept: list[str] = []
        self.encoded: list[str] = []

    def transform(self, docs: list[str]) -> np.ndarray:
        self.kept.extend(docs)
        return self.encode(docs)

    def fit_transform(self, docs: list[str]) -> np.ndarray:
        return self.transform(docs)

    def encode(self, docs: list[str]) -> np.ndarray:
        self.encoded.extend(docs)
        return np.array([[1.0, float(len(d) % 3)] for d in docs])


def test_with_embeddings_the_sample_is_cached_but_the_visitor_text_is_not() -> None:
    shared = RecordingVectorizer()
    finder = model.DuplicateFinder(
        [model.Issue(row["id"], row["title"], None) for row in CORPUS],
        vectorizer=lambda: sample.QueryUncached(shared),
    )

    finder.query("a private draft title", threshold=0.0)

    assert "a private draft title" in shared.encoded
    assert "a private draft title" not in shared.kept
    assert len(shared.kept) == len(CORPUS)
