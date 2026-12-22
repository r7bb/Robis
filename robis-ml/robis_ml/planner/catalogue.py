"""The planner's catalogue: the building blocks a plan is made from.

Written for Robis, in `datasets/planner/catalogue.json`. A block is one task:
who usually does it, roughly how many days, which feature and platforms it
belongs to, and what it waits for and why. The models choose which features
a description needs; the catalogue turns that choice into tasks.
"""

from __future__ import annotations

import json
from collections.abc import Collection
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .schedule import Task, Wait

CATALOGUE = Path(__file__).parent.parent / "datasets" / "planner" / "catalogue.json"


@dataclass(frozen=True)
class Feature:
    id: str
    label: str
    #: Asked when the model is unsure whether the app needs it.
    question: str


@dataclass(frozen=True)
class Block:
    id: str
    title: str
    role: str
    days: float
    waits: tuple[Wait, ...]
    #: None for work every plan on its platforms has.
    feature: str | None = None
    #: The platforms it belongs to; every one when the catalogue names none.
    platforms: tuple[str, ...] = ()
    #: A title for a particular platform, in place of `title`.
    titles: dict[str, str] = field(default_factory=dict)

    def title_for(self, platform: str, app: str) -> str:
        return self.titles.get(platform, self.title).replace("{app}", app)


@dataclass(frozen=True)
class AddedTask:
    """The arrows a hand-added task of one role gets."""

    #: Plan tasks it waits for; any not in the plan are skipped.
    waits_for: tuple[Wait, ...]
    #: Plan tasks that wait for it, each with that wait's reason.
    waited_by: tuple[Wait, ...]
    #: Whether it also waits for the block of the feature its title is about.
    anchors: bool


@dataclass(frozen=True)
class Catalogue:
    roles: tuple[str, ...]
    #: Who does a role's work when nobody in the plan has that role.
    fallback_roles: dict[str, str]
    #: Reason kind -> how it reads ("needs the agreed API contract").
    reasons: dict[str, str]
    #: Platform id -> label.
    platforms: dict[str, str]
    platform_question: str
    features: dict[str, Feature]
    blocks: tuple[Block, ...]
    #: Role -> the arrows a task of that role gets when someone adds it.
    added_tasks: dict[str, AddedTask]

    def feature_block(self, feature: str, role: str, keys: Collection[str]) -> str | None:
        """The first block in the plan for a feature, done by a role."""
        for block in self.blocks:
            if block.feature == feature and block.role == role and block.id in keys:
                return block.id
        return None

    def tasks_for(self, platform: str, features: Collection[str], *, app: str) -> list[Task]:
        """The plan's tasks for a platform and the features it needs, in catalogue order."""
        chosen = [
            b
            for b in self.blocks
            if (not b.platforms or platform in b.platforms)
            and (b.feature is None or b.feature in features)
        ]
        return [
            Task(
                key=b.id,
                title=b.title_for(platform, app),
                role=b.role,
                days=b.days,
                waits_for=b.waits,
            )
            for b in chosen
        ]


def _block(raw: dict[str, Any]) -> Block:
    return Block(
        id=raw["id"],
        title=raw["title"],
        role=raw["role"],
        days=float(raw["days"]),
        waits=_waits(raw.get("waits", [])),
        feature=raw.get("feature"),
        platforms=tuple(raw.get("platforms", [])),
        titles=dict(raw.get("titles", {})),
    )


def _waits(pairs: list[list[str]]) -> tuple[Wait, ...]:
    return tuple(Wait(key=key, reason=reason) for key, reason in pairs)


def _added(raw: dict[str, Any]) -> dict[str, AddedTask]:
    return {
        role: AddedTask(
            waits_for=_waits(value["waits_for"]),
            waited_by=_waits(value["waited_by"]),
            anchors=bool(value["anchors"]),
        )
        for role, value in raw.items()
        if role != "about"
    }


def load_catalogue(path: Path = CATALOGUE) -> Catalogue:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return Catalogue(
        roles=tuple(raw["roles"]),
        fallback_roles=dict(raw["fallback_roles"]),
        reasons=dict(raw["reasons"]),
        platforms={key: value["label"] for key, value in raw["platforms"].items()},
        platform_question=raw["platform_question"],
        features={
            key: Feature(id=key, label=value["label"], question=value["question"])
            for key, value in raw["features"].items()
        },
        blocks=tuple(_block(b) for b in raw["blocks"]),
        added_tasks=_added(raw["added_tasks"]),
    )
