"""What things cost, and who can afford them.

One taka buys a number of credits; a video costs credits by its length and
photos by their number (a PDF has one page per photo). The admin sets every
figure in the panel (app_settings.credit_rules, one JSON value), and can turn
the whole system off: then the older daily download limits apply instead.

A download is paid for when it is complete, so a failed one costs nothing.
Until then its price is held back in memory, which keeps two downloads that
run side by side from spending the same credits.
"""

import json
import logging
import math
import threading
from dataclasses import asdict, dataclass, fields

import credit_store
import storage
from credit_store import NotEnoughCredits

logger = logging.getLogger(__name__)

SETTING = "credit_rules"
# Lengths are rounded: a video of 2:03 still counts as two minutes.
GRACE_SECONDS = 5
MAX_NUMBER = 100_000


@dataclass(frozen=True)
class CreditRules:
    enabled: bool = True
    free_credits: int = 100
    credits_per_taka: int = 10
    # A video or MP3 of this many minutes costs this many credits; longer and
    # shorter ones cost in proportion, counted by the started minute.
    video_minutes: int = 5
    video_credits: int = 10
    # Photos, also as ZIP or PDF: this many credits for each started block.
    photo_pages: int = 50
    photo_credits: int = 10
    min_topup_taka: int = 10
    # Where the money goes. Empty: top-ups are not offered yet.
    bkash_number: str = ""

    def video_cost(self, seconds: float | None) -> int:
        """In proportion to the length; one of unknown length costs one minute."""
        length = seconds if isinstance(seconds, (int, float)) and math.isfinite(seconds) else 0
        minutes = max(1, math.ceil((length - GRACE_SECONDS) / 60))
        # Whole numbers, rounded up.
        return -(-minutes * self.video_credits // self.video_minutes)

    def photo_cost(self, count: int) -> int:
        return max(1, math.ceil(count / self.photo_pages)) * self.photo_credits if count > 0 else 0

    def public(self) -> dict:
        """What the pages need to show prices (nothing here is secret)."""
        return asdict(self)


_MINIMUM = {
    "free_credits": 0, "credits_per_taka": 1, "video_minutes": 1, "video_credits": 0,
    "photo_pages": 1, "photo_credits": 0, "min_topup_taka": 1,
}


def rules() -> CreditRules:
    """The admin's figures; anything missing or damaged falls back to the default."""
    try:
        saved = json.loads(storage.get_setting(SETTING) or "{}")
    except (TypeError, ValueError):
        logger.warning("The saved credit rules are not valid JSON; using the defaults")
        saved = {}
    if not isinstance(saved, dict):
        saved = {}
    values = {}
    for field in fields(CreditRules):
        value = saved.get(field.name)
        if field.name in _MINIMUM:
            if isinstance(value, int) and not isinstance(value, bool) and _MINIMUM[field.name] <= value <= MAX_NUMBER:
                values[field.name] = value
        elif isinstance(value, type(field.default)):
            values[field.name] = value
    return CreditRules(**values)


def save_rules(new: CreditRules) -> None:
    storage.set_setting(SETTING, json.dumps(asdict(new)))


def ensure_welcome(user: dict, current: CreditRules | None = None) -> dict:
    """The account with its free credits, given once, when it is approved.

    Also covers accounts from before credits existed: they get theirs the
    next time they use the site.
    """
    if user.get("status") != "approved" or user.get("welcome_credits_at"):
        return user
    current = current or rules()
    if not current.enabled:
        return user
    try:
        credit_store.give_welcome_credits(user["id"], current.free_credits)
    except credit_store.UnknownAccount:
        return user
    return storage.get_user_by_id(user["id"]) or user


def not_enough_message(cost: int, balance: int) -> str:
    return f"This costs {cost} credits and you have {balance}. Top up to continue."


class Holds:
    """Credits set aside for downloads in progress, for this process."""

    def __init__(self):
        self._guard = threading.Lock()
        self._held: dict[str, dict[str, int]] = {}

    def total(self, user_id: str) -> int:
        with self._guard:
            return sum(self._held.get(str(user_id), {}).values())

    def put(self, user_id: str, key: str, cost: int, balance: int) -> None:
        """Hold `cost` under `key` (replacing its earlier hold), or raise NotEnoughCredits."""
        with self._guard:
            held = self._held.setdefault(str(user_id), {})
            others = sum(amount for name, amount in held.items() if name != key)
            if cost > balance - others:
                if not held:
                    self._held.pop(str(user_id), None)
                raise NotEnoughCredits(max(0, balance - others))
            held[key] = cost

    def drop(self, user_id: str, key: str) -> None:
        with self._guard:
            held = self._held.get(str(user_id))
            if held is not None:
                held.pop(key, None)
                if not held:
                    self._held.pop(str(user_id), None)

    def reset(self) -> None:
        """Forget every hold (tests)."""
        with self._guard:
            self._held.clear()


holds = Holds()


def available(user: dict) -> int:
    """What the account can still spend: its balance minus what is held."""
    return max(0, int(user.get("credits") or 0) - holds.total(user["id"]))
