"""Training data for the planner's feature model, written for Robis.

Nothing here comes from anyone's workspace. The model learns from app
descriptions composed from the lists below: an app (which brings the
features it usually needs: a shop takes payments), how it is put, where it
runs, and features said outright, sometimes said *not* to be wanted.

Composed text is regular in a way people's writing is not, so the model is
measured on a separate set written by hand in other words, about other apps
(`datasets/planner/eval_*.json`, see evaluate.py). Both were written by the
same author as this file; the README says so beside the numbers.
"""

from __future__ import annotations

import random
from dataclasses import dataclass

#: An app, and the features someone asking for it usually means without saying.
APPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("calculator", ()),
    ("scientific calculator", ()),
    ("tip calculator", ()),
    ("BMI calculator", ()),
    ("unit converter", ()),
    ("currency converter", ()),
    ("password generator", ()),
    ("countdown timer", ()),
    ("tic-tac-toe game", ()),
    ("portfolio website", ()),
    ("landing page for a bakery", ()),
    ("weather dashboard", ()),
    ("pomodoro timer", ("notifications",)),
    ("meditation timer", ("offline",)),
    ("to-do list", ("history",)),
    ("note taking app", ("history", "search", "accounts")),
    ("habit tracker", ("history", "notifications", "reports")),
    ("fitness tracker", ("history", "reports", "accounts")),
    ("budget planner", ("history", "reports")),
    ("expense tracker", ("history", "reports", "uploads")),
    ("invoice generator", ("history", "reports")),
    ("language flashcards app", ("history", "offline")),
    ("shared shopping list", ("realtime", "offline", "accounts")),
    ("chat app", ("accounts", "realtime", "notifications")),
    ("team messaging tool", ("accounts", "realtime", "notifications", "search")),
    ("kanban board", ("accounts", "realtime")),
    ("multiplayer trivia game", ("realtime", "accounts")),
    ("online shop", ("payments", "search", "accounts", "admin", "uploads")),
    ("e-commerce store for handmade jewellery", ("payments", "search", "admin", "uploads")),
    ("marketplace for second-hand furniture", ("accounts", "search", "uploads", "payments")),
    ("restaurant ordering app", ("payments", "notifications", "admin")),
    ("event ticketing site", ("payments", "notifications", "accounts")),
    ("salon booking system", ("accounts", "notifications", "payments", "admin")),
    ("gym class booking app", ("accounts", "notifications", "payments")),
    ("dog walking booking app", ("accounts", "payments", "notifications")),
    ("learning platform with video courses", ("accounts", "payments", "history", "uploads")),
    ("recipe sharing site", ("accounts", "search", "uploads")),
    ("photo gallery", ("uploads", "accounts")),
    ("blog", ("admin", "search")),
    ("news site", ("search", "admin")),
    ("forum", ("accounts", "search", "admin", "notifications")),
    ("job board", ("search", "accounts", "admin")),
    ("inventory system for a warehouse", ("search", "reports", "accounts")),
    ("CRM for small businesses", ("accounts", "search", "reports")),
    ("survey tool", ("accounts", "reports")),
    ("URL shortener", ("reports",)),
    ("parking finder", ("search",)),
    ("music playlist sharing app", ("accounts", "search")),
)

OPENERS = (
    "I want to build a {app}",
    "We need a {app}",
    "Build a {app}",
    "A {app}",
    "Make a simple {app}",
    "We're making a {app}",
    "Looking to create a {app}",
    "Help me plan a {app}",
    "Our team is building a {app}",
    "Plan a {app}",
)

PLATFORM_PHRASES: dict[str, tuple[str, ...]] = {
    "web": (
        "website",
        "web app",
        "that runs in the browser",
        "for the web",
        "as a web page",
        "site people open in Chrome",
        "browser-based",
        "online, on a website",
        "browser app",
        "app that runs in the browser",
        "web application",
    ),
    "phone": (
        "mobile app",
        "for iPhone and Android",
        "phone app",
        "app for phones",
        "iOS app",
        "Android app",
        "on mobile",
        "app people install from the app store",
        "for iPhone",
        "for Android phones",
        "on phones and tablets",
    ),
    "api": (
        "API",
        "REST API with no front end",
        "backend service other apps call",
        "API only, no screens",
        "headless service",
        "JSON API for our partners",
        "microservice",
        "server-side API",
    ),
}

#: How often a name gets "app" on the end ("a calculator app"), whatever the
#: platform: people say app for websites and phone apps alike, so the word
#: alone must not settle where it runs.
SAYS_APP = 0.4

FEATURE_PHRASES: dict[str, tuple[str, ...]] = {
    "accounts": (
        "users can sign up and log in",
        "with user accounts",
        "people log in with their email",
        "each person has their own profile",
        "login with Google",
        "for members only",
        "sign in to see your own things",
        "registration and login",
    ),
    "history": (
        "it saves your past results",
        "keeps a history",
        "people can save favourites",
        "remembers previous entries",
        "stores everything you add",
        "save drafts to come back to",
        "keeps a log of what you did",
        "a list of saved items",
    ),
    "payments": (
        "it takes payments",
        "people pay by card",
        "with monthly subscriptions",
        "checkout with Stripe",
        "sell tickets",
        "paid plans",
        "in-app purchases",
        "accept donations",
    ),
    "notifications": (
        "it sends reminder emails",
        "push notifications",
        "email alerts",
        "notify people when something happens",
        "daily reminders",
        "text message alerts",
        "a weekly summary email",
        "alerts when something changes",
    ),
    "search": (
        "with search",
        "find things by keyword",
        "filter and search the listings",
        "a search bar",
        "look things up quickly",
        "full text search",
        "browse and filter",
        "search by name or tag",
    ),
    "realtime": (
        "live chat",
        "see changes as others make them",
        "collaborate in real time",
        "live scores",
        "updates instantly for everyone",
        "multiplayer",
        "a live dashboard that updates by itself",
        "real-time updates",
    ),
    "uploads": (
        "upload photos",
        "attach files",
        "profile pictures",
        "upload documents",
        "share images",
        "upload receipts",
        "attach a PDF",
        "video uploads",
    ),
    "admin": (
        "an admin panel",
        "moderators can remove posts",
        "a staff dashboard to manage everything",
        "a back office",
        "admins approve new entries",
        "manage users from a dashboard",
        "content management for the team",
        "an owner dashboard",
    ),
    "offline": (
        "works offline",
        "without internet",
        "an offline mode",
        "usable on a plane",
        "syncs when back online",
        "no connection needed",
        "saves locally and syncs later",
        "available offline",
    ),
    "reports": (
        "charts of spending",
        "monthly reports",
        "totals and graphs",
        "analytics",
        "statistics",
        "export reports",
        "progress charts",
        "a summary of results",
    ),
}

#: Said not to be wanted: the label is no, whatever the app usually needs.
FEATURE_NOT_WANTED: dict[str, tuple[str, ...]] = {
    "accounts": ("no login needed", "no accounts, anyone can use it", "without sign-up"),
    "payments": ("free, no payments", "nothing to pay for", "no checkout"),
    "history": ("nothing needs saving", "it does not store anything", "no history"),
    "notifications": ("no emails or notifications",),
    "offline": ("it only needs to work online",),
}

JOINERS = (" where ", " with ", ", ", " and ", ". ", "; ")


@dataclass(frozen=True)
class Description:
    text: str
    #: Feature ids it needs.
    features: frozenset[str]
    platform: str
    #: Whether the text says where it runs.
    platform_said: bool


#: Where the next description runs, in turn: each platform said outright as
#: often as the others, and one in four left unsaid. Taking them in turn, not
#: at random, gives every app every platform equally, so an app's name says
#: nothing about where it runs and only the platform words can.
SLOTS = ("web", "phone", "api", None)
#: Unsaid descriptions, labelled in turn in these shares (web 10, phone 7,
#: api 3 of 20) so the model learns to be unsure there, and the planner asks.
UNSAID_TURNS = (
    "web",
    "phone",
    "web",
    "api",
    "phone",
    "web",
    "phone",
    "web",
    "web",
    "phone",
    "web",
    "api",
    "phone",
    "web",
    "phone",
    "web",
    "web",
    "phone",
    "api",
    "web",
)
#: How often the platform is in the name itself ("a recipe website").
NAMED_PLATFORM = 0.3
NAME_ENDINGS = {
    "web": (" website", " site", " web app"),
    "phone": (" mobile app", " for iPhone", " for Android"),
    "api": (" API",),
}


def _name(rng: random.Random, app: str, platform: str | None) -> tuple[str, bool]:
    """The app's name as someone might say it, and whether it says the platform."""
    if platform is not None and rng.random() < NAMED_PLATFORM:
        return app.removesuffix(" app") + rng.choice(NAME_ENDINGS[platform]), True
    if not app.endswith(" app") and rng.random() < SAYS_APP:
        return f"{app} app", False
    return app, False


def describe(rng: random.Random, app_at: int, slot: str | None, unsaid: str = "web") -> Description:
    """One composed description of APPS[app_at], with what it needs.

    slot is the platform said outright, or None for one left unsaid (labelled
    unsaid)."""
    app, implied = APPS[app_at % len(APPS)]
    features = set(implied) if rng.random() < 0.85 else set()
    name, named = _name(rng, app, slot)
    text = rng.choice(OPENERS).format(app=name)
    if slot is not None and not named:
        phrase = rng.choice(PLATFORM_PHRASES[slot])
        text = f"{text} {phrase}" if rng.random() < 0.5 else f"{text}, as a {phrase}"
    extra = rng.sample(tuple(FEATURE_PHRASES), k=rng.choice((0, 1, 1, 2, 2, 3)))
    for feature in extra:
        text += rng.choice(JOINERS) + rng.choice(FEATURE_PHRASES[feature])
        features.add(feature)
    if rng.random() < 0.15:
        feature = rng.choice(tuple(FEATURE_NOT_WANTED))
        text += rng.choice(JOINERS) + rng.choice(FEATURE_NOT_WANTED[feature])
        features.discard(feature)
    platform = slot or unsaid
    if platform == "api":
        features.discard("offline")
    return Description(
        text=text + ".",
        features=frozenset(features),
        platform=platform,
        platform_said=slot is not None,
    )


def descriptions(count: int = 3000, seed: int = 7) -> list[Description]:
    """count descriptions: apps in turn, and for each app the slots in turn."""
    rng = random.Random(seed)
    made: list[Description] = []
    for n in range(count):
        app_at, turn = n % len(APPS), n // len(APPS)
        slot = SLOTS[turn % len(SLOTS)]
        unsaid = UNSAID_TURNS[(turn // len(SLOTS) + app_at) % len(UNSAID_TURNS)]
        made.append(describe(rng, app_at, slot, unsaid))
    return made
