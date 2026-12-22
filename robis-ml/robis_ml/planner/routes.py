"""POST /plan: a project plan from a description of an app and its people.

Reads no workspace data: the plan comes from the description, the answers
and the people sent, so there is no workspace id and nothing to keep apart.
It is advisory like the rest of this service. The answer is a draft for a
person to edit, and every arrow carries its reason so they can disagree.

The planner is fitted once per process, on first use (about a second), under
a lock so two first requests do not both fit it.
"""

from __future__ import annotations

from collections.abc import Collection
from functools import lru_cache
from threading import Lock
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ..auth import require_service_token
from .catalogue import Catalogue, load_catalogue
from .plan import Extra, Person, Plan, Planner, PlanRequest

MAX_DESCRIPTION = 2000
MAX_PEOPLE = 20
MAX_EXTRAS = 30
MAX_TITLE = 200
MAX_NAME = 120
MAX_ID = 64
MAX_EXTRA_DAYS = 60.0
#: Roles, platforms and feature ids are short words from the catalogue.
MAX_WORD = 32
#: Strict types (no "yes" for true), unknown fields refused, text trimmed.
STRICT = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

router = APIRouter()
_planner_lock = Lock()


@lru_cache(maxsize=1)
def _catalogue() -> Catalogue:
    return load_catalogue()


def _planner() -> Planner:
    with _planner_lock:
        return Planner.trained()


def _known(value: str, allowed: Collection[str], what: str) -> str:
    if value not in allowed:
        raise ValueError(f"unknown {what}; expected one of {sorted(allowed)}")
    return value


class PersonIn(BaseModel):
    model_config = STRICT

    id: str = Field(min_length=1, max_length=MAX_ID)
    name: str = Field(min_length=1, max_length=MAX_NAME)
    roles: list[Annotated[str, Field(max_length=MAX_WORD)]] = Field(
        default_factory=list, max_length=4
    )

    @field_validator("roles")
    @classmethod
    def _roles(cls, roles: list[str]) -> list[str]:
        return [_known(r, _catalogue().roles, "role") for r in roles]


class ExtraIn(BaseModel):
    model_config = STRICT

    title: str = Field(min_length=1, max_length=MAX_TITLE)
    role: str = Field(max_length=MAX_WORD)
    days: float = Field(default=1.0, gt=0, le=MAX_EXTRA_DAYS)

    @field_validator("role")
    @classmethod
    def _role(cls, role: str) -> str:
        return _known(role, _catalogue().roles, "role")


class PlanIn(BaseModel):
    model_config = STRICT

    description: str = Field(min_length=1, max_length=MAX_DESCRIPTION)
    platform: str | None = Field(default=None, max_length=MAX_WORD)
    answers: dict[Annotated[str, Field(max_length=MAX_WORD)], bool] = Field(
        default_factory=dict, max_length=MAX_WORD
    )
    people: list[PersonIn] = Field(default_factory=list, max_length=MAX_PEOPLE)
    extras: list[ExtraIn] = Field(default_factory=list, max_length=MAX_EXTRAS)

    @field_validator("platform")
    @classmethod
    def _platform(cls, platform: str | None) -> str | None:
        return None if platform is None else _known(platform, _catalogue().platforms, "platform")

    @field_validator("answers")
    @classmethod
    def _answers(cls, answers: dict[str, bool]) -> dict[str, bool]:
        for feature in answers:
            _known(feature, _catalogue().features, "feature")
        return answers

    @model_validator(mode="after")
    def _one_id_each(self) -> PlanIn:
        ids = [p.id for p in self.people]
        if len(ids) != len(set(ids)):
            raise ValueError("each person needs their own id")
        return self

    def request(self) -> PlanRequest:
        return PlanRequest(
            description=self.description,
            platform=self.platform,
            answers=dict(self.answers),
            people=tuple(Person(p.id, p.name, tuple(p.roles)) for p in self.people),
            extras=tuple(Extra(e.title, e.role, e.days) for e in self.extras),
        )


class FeatureOut(BaseModel):
    id: str
    label: str
    score: float
    included: bool
    #: "answer", "model" (sure without asking) or "unsure" (asked; the draft
    #: follows the model's lean until answered).
    source: str


class QuestionOut(BaseModel):
    #: "platform", or a feature id.
    id: str
    text: str
    score: float


class WaitOut(BaseModel):
    key: str
    reason: str
    because: str


class TaskOut(BaseModel):
    key: str
    title: str
    role: str = Field(max_length=MAX_WORD)
    days: float
    assignee: str | None
    waits_for: list[WaitOut]
    start: float
    end: float
    critical: bool
    extra: bool


class PlanOut(BaseModel):
    app: str
    platform: str
    platform_label: str
    features: list[FeatureOut]
    questions: list[QuestionOut]
    #: In an order they can be done in.
    tasks: list[TaskOut]
    #: The longest chain of waits by days, ignoring who does what. With few
    #: people the schedule can run longer than it, because one person does
    #: one task at a time; finish_day and each start and end include that.
    critical_path: list[str]
    #: Working days to the end of the last task, one task at a time each.
    finish_day: float


def _out(plan: Plan) -> PlanOut:
    return PlanOut(
        app=plan.app,
        platform=plan.platform,
        platform_label=plan.platform_label,
        features=[FeatureOut(**vars(f)) for f in plan.features],
        questions=[QuestionOut(**vars(q)) for q in plan.questions],
        tasks=[
            TaskOut(**{**vars(t), "waits_for": [WaitOut(**vars(w)) for w in t.waits_for]})
            for t in plan.tasks
        ],
        critical_path=list(plan.critical_path),
        finish_day=plan.finish_day,
    )


@router.post("/plan", response_model=PlanOut, dependencies=[Depends(require_service_token)])
def plan(body: PlanIn) -> PlanOut:
    """A draft project plan: tasks, who does each, what waits for what, and when."""
    return _out(_planner().plan(body.request()))
