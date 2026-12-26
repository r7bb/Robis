"""POST /similar-pairs: which of a list of titles are alike, for Signals.

The API groups customer requests into themes from these pairs, so what
matters is that the route is closed without a token, refuses an oversized
or malformed list, answers by index with the duplicate finder's own
threshold, and never pairs a title with itself.
"""

from __future__ import annotations

import importlib

import pytest
from fastapi.testclient import TestClient

from robis_ml import auth, model, pairs

TOKEN = "test-service-token"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}

TITLES = [
    "Export to CSV times out on large boards",
    "Export to CSV times out on big boards",
    "Dark mode for the board",
    "Order more coffee for the office",
]


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv(auth.TOKEN_ENV, TOKEN)
    monkeypatch.delenv(auth.ALLOW_ANONYMOUS_ENV, raising=False)
    service = importlib.reload(importlib.import_module("robis_ml.service"))
    return TestClient(service.app)


def ask(client: TestClient, texts: list[str]):
    return client.post("/similar-pairs", json={"texts": texts}, headers=HEADERS)


def test_it_needs_the_token(client: TestClient) -> None:
    assert client.post("/similar-pairs", json={"texts": TITLES}).status_code == 401


def test_alike_titles_pair_by_index_at_the_finder_threshold(client: TestClient) -> None:
    response = ask(client, TITLES)

    assert response.status_code == 200
    body = response.json()
    assert body["model"] == "tfidf"
    assert body["threshold"] == model.DEFAULT_DUPLICATE_THRESHOLD
    assert [(p["a"], p["b"]) for p in body["pairs"]] == [(0, 1)]
    assert body["pairs"][0]["score"] >= body["threshold"]


def test_a_title_is_never_paired_with_itself_but_a_copy_is(client: TestClient) -> None:
    body = ask(client, ["Dark mode", "Dark mode"]).json()
    assert body["pairs"] == [{"a": 0, "b": 1, "score": 1.0}]


def test_titles_with_no_words_left_pair_with_nothing(client: TestClient) -> None:
    assert ask(client, ["the", "and the"]).json()["pairs"] == []


def test_each_title_keeps_at_most_its_best_neighbours() -> None:
    texts = ["Dark mode"] * (pairs.MAX_NEIGHBOURS + 10)
    found = pairs.alike_pairs(texts, "tfidf", 0.4)
    for index in range(len(texts)):
        # Its own best, plus any that kept it among theirs.
        assert len([p for p in found if index in (p.a, p.b)]) >= pairs.MAX_NEIGHBOURS
    every = len(texts) * (len(texts) - 1) // 2
    assert len(found) < every
    assert all(p.a < p.b for p in found)


@pytest.mark.parametrize(
    "body",
    [
        {"texts": []},
        {"texts": ["x"] * (pairs.MAX_TEXTS + 1)},
        {"texts": ["x" * (pairs.MAX_TEXT + 1)]},
        {"texts": [1, 2]},
        {"texts": ["a"], "extra": True},
    ],
)
def test_it_refuses_a_list_it_was_not_built_for(client: TestClient, body: dict) -> None:
    assert client.post("/similar-pairs", json=body, headers=HEADERS).status_code == 422
