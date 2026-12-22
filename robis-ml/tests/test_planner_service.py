"""POST /plan: a project plan from a description, behind the service token.

The planner reads no workspace data, so nothing here needs a database or a
workspace id. What matters is that it is closed without a token, that bad
input is refused before the models run, and that the answer carries what the
screen needs.
"""

from __future__ import annotations

import importlib

import pytest
from fastapi.testclient import TestClient

from robis_ml import auth

TOKEN = "test-service-token"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
CALCULATOR = {
    "description": "I want to build a calculator app.",
    "platform": "web",
    "people": [
        {"id": "mia", "name": "Mia", "roles": ["frontend"]},
        {"id": "ben", "name": "Ben", "roles": ["backend"]},
    ],
}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv(auth.TOKEN_ENV, TOKEN)
    monkeypatch.delenv(auth.ALLOW_ANONYMOUS_ENV, raising=False)
    service = importlib.reload(importlib.import_module("robis_ml.service"))
    return TestClient(service.app)


def test_a_plan_needs_the_token(client: TestClient) -> None:
    assert client.post("/plan", json=CALCULATOR).status_code == 401


def test_a_calculator_for_two_people(client: TestClient) -> None:
    response = client.post("/plan", json=CALCULATOR, headers=HEADERS)

    assert response.status_code == 200
    plan = response.json()
    assert plan["app"] == "calculator"
    assert plan["platform"] == "web"
    tasks = {t["key"]: t for t in plan["tasks"]}
    assert tasks["core-api"]["assignee"] == "ben"
    assert tasks["core-ui"]["assignee"] == "mia"
    assert {w["key"] for w in tasks["core-api"]["waits_for"]} == {"setup-backend", "contract"}
    assert all(w["because"] for t in plan["tasks"] for w in t["waits_for"])
    assert plan["finish_day"] == max(t["end"] for t in plan["tasks"])
    assert plan["critical_path"] and all(tasks[k]["critical"] for k in plan["critical_path"])


def test_answers_and_added_tasks_shape_the_plan(client: TestClient) -> None:
    body = {
        **CALCULATOR,
        "answers": {"history": True},
        "extras": [{"title": "History filters", "role": "frontend", "days": 2}],
    }
    plan = client.post("/plan", json=body, headers=HEADERS).json()

    tasks = {t["key"]: t for t in plan["tasks"]}
    assert "history-ui" in tasks
    assert tasks["extra-1"]["extra"] is True
    assert tasks["extra-1"]["days"] == 2
    assert {w["key"] for w in tasks["extra-1"]["waits_for"]} == {"history-ui"}


def test_an_unsaid_platform_is_asked(client: TestClient) -> None:
    plan = client.post("/plan", json={"description": "A habit tracker."}, headers=HEADERS).json()

    assert plan["questions"][0]["id"] == "platform"
    assert plan["questions"][0]["text"]


@pytest.mark.parametrize(
    "body",
    [
        {"description": ""},
        {"description": "x" * 2001},
        {"description": "A shop", "platform": "desktop"},
        {"description": "A shop", "answers": {"teleport": True}},
        {"description": "A shop", "people": [{"id": "a", "name": "A", "roles": ["chef"]}]},
        {
            "description": "A shop",
            "people": [{"id": "a", "name": "A"}, {"id": "a", "name": "B"}],
        },
        {"description": "A shop", "extras": [{"title": "", "role": "frontend"}]},
        {"description": "A shop", "extras": [{"title": "X", "role": "frontend", "days": 0}]},
        {"description": "A shop", "people": [{"id": str(n), "name": "P"} for n in range(21)]},
        {"description": "A shop", "extras": [{"title": "X", "role": "design"}] * 31},
    ],
)
def test_bad_input_is_refused_before_planning(client: TestClient, body: dict) -> None:
    assert client.post("/plan", json=body, headers=HEADERS).status_code == 422


@pytest.mark.parametrize(
    "body",
    [
        {"description": "   "},
        {"description": "A shop", "answers": {"payments": "yes"}},
        {"description": "A shop", "colour": "blue"},
        {"description": "A shop", "extras": [{"title": "X", "role": "r" * 33}]},
    ],
)
def test_loose_input_is_refused(client: TestClient, body: dict) -> None:
    assert client.post("/plan", json=body, headers=HEADERS).status_code == 422


def test_an_unknown_value_is_not_echoed_back(client: TestClient) -> None:
    body = {"description": "A shop", "platform": "desktop"}
    response = client.post("/plan", json=body, headers=HEADERS)
    assert response.status_code == 422
    assert "desktop" not in str(response.json()["detail"][0]["msg"])
