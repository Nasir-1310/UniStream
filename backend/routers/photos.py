# backend/routers/photos.py
#
# The photos of a public Facebook post or album (facebook_photos.py finds them):
#
#   POST /photos        — looks the photos up and reports progress on the way
#   POST /photos/charge — pays for some of them, before the page saves them
#   POST /photos/saved  — the page saved some of them: written to the audit log
#
# The photo files never pass through this server. The visitor's browser loads
# them from Facebook's own file servers, so a photo costs no bandwidth here
# and does not count toward the daily limit; lookups have limits of their own.
# Accounts whose downloads are turned off (a limit of 0) get no photos either.
#
# With credits on, photos are paid by their number, as a PDF is by its pages.
# The page pays first and reports what really got saved afterwards; what
# could not be fetched from Facebook is paid back then.

import asyncio
import json
import logging
import threading
import time
import uuid
from collections import OrderedDict
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import credit_store
import credits
import dependencies
import facebook_links
import facebook_photos
import security
import storage
from analysis_gate import AnalysisGate

router = APIRouter(tags=["photos"])
logger = logging.getLogger(__name__)

# A post takes one to three pages of Facebook, as a rule.
PHOTOS_PER_USER = (40, 3600)
# An album can take a hundred.
ALBUMS_PER_USER = (8, 3600)
SAVES_PER_USER = (200, 3600)

BUSY_MESSAGE = "Lots of people are getting photos right now. Please try again in {wait}."
_POSTS = AnalysisGate(slots=3, max_waiting=30, busy_message=BUSY_MESSAGE)
# On their own, so that long albums never hold up somebody's post.
_ALBUMS = AnalysisGate(slots=2, max_waiting=6, busy_message=BUSY_MESSAGE)

# Say something at least this often: proxies cut connections that are silent.
HEARTBEAT_SECONDS = 10

_STREAM_HEADERS = {
    "Cache-Control":     "no-store, no-transform",
    "X-Accel-Buffering": "no",   # disable nginx buffering
}


class PhotosRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: dependencies.RequestedUrl
    # For a link to one photo: the whole album it sits in.
    whole_album: bool = False


class SavedRequest(PhotosRequest):
    """What the page saved from an earlier lookup of the same link."""

    count: int = Field(ge=0, le=facebook_photos.MAX_PHOTOS)
    format: Literal["photo", "files", "zip", "pdf"]
    size: Optional[int] = Field(None, ge=0, le=20 * 1024 ** 3)
    # From /photos/charge, when these photos were paid with credits.
    charge: Optional[str] = Field(None, max_length=64)


class ChargeRequest(PhotosRequest):
    count: int = Field(ge=1, le=facebook_photos.MAX_PHOTOS)
    format: Literal["photo", "files", "zip", "pdf"]
    # An earlier charge that this one finishes: some of its photos could not
    # be fetched, and trying those again must not cost a second block.
    after: Optional[str] = Field(None, max_length=64)


class OpenCharges:
    """Photo payments of the last hour, and what came of them.

    Kept in memory only: after a restart the photos are simply paid for.
    """

    TTL_SECONDS = 3600
    MAX_ENTRIES = 5000

    def __init__(self):
        self._lock = threading.Lock()
        self._open: "OrderedDict[str, dict]" = OrderedDict()
        self._settled: "OrderedDict[str, dict]" = OrderedDict()

    def add(self, charge_id: str, **charge) -> None:
        with self._lock:
            self._open[charge_id] = {**charge, "at": time.monotonic()}
            while len(self._open) > self.MAX_ENTRIES:
                self._open.popitem(last=False)

    def take(self, charge_id: str | None, user_id: str) -> dict | None:
        """The charge, once, and only for the account that paid it."""
        with self._lock:
            charge = self._open.get(charge_id or "")
            if charge is None or charge["user_id"] != user_id:
                return None
            del self._open[charge_id]
        return charge if time.monotonic() - charge["at"] <= self.TTL_SECONDS else None

    def close(self, charge_id: str, charge: dict, saved: int, cost: int) -> None:
        """Remember a settled charge, for a second try at the photos it lacks."""
        with self._lock:
            self._settled[charge_id] = {**charge, "saved": saved, "cost": cost}
            while len(self._settled) > self.MAX_ENTRIES:
                self._settled.popitem(last=False)

    def settled(self, charge_id: str | None, user_id: str, url: str) -> dict | None:
        """The settled charge, for the same account and post."""
        with self._lock:
            charge = self._settled.get(charge_id or "")
        if charge is None or charge["user_id"] != user_id or charge["url"] != url:
            return None
        return charge if time.monotonic() - charge["at"] <= self.TTL_SECONDS else None

    def forget(self, charge_id: str) -> None:
        """A settled charge continues once: a new one carries on from it."""
        with self._lock:
            self._settled.pop(charge_id, None)


open_charges = OpenCharges()
# Photos that "could not be saved" are the page's word only, so an account
# gets a limited number of refunds a day.
REFUNDS_PER_USER = (10, 24 * 3600)


def _photo_user(user: dict = Depends(dependencies.require_user)) -> dict:
    """The signed-in account, unless its downloads are turned off."""
    if credits.rules().enabled:
        return user
    if dependencies.effective_limit(user, dependencies.default_daily_limit()) == 0:
        raise HTTPException(status_code=429, detail=dependencies.limit_message(0, 0))
    return user


def _check_link(url: str) -> facebook_links.Target:
    try:
        security.ensure_supported_url(url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    return facebook_links.classify(url)


def _line(data: dict) -> str:
    return json.dumps(data, separators=(",", ":")) + "\n"


async def _look_up(url: str, whole_album: bool, gate: AnalysisGate):
    """The lookup as JSON lines, until it is over or the visitor leaves."""
    news: asyncio.Queue[dict | None] = asyncio.Queue()  # None: over

    def tell(progress: dict) -> None:
        news.put_nowait({"status": "collecting", **progress})

    async def collect() -> dict:
        async with gate.turn():
            tell({"found": 0, "ready": 0, "expected": None})
            return await facebook_photos.collect(url, whole_album=whole_album, on_progress=tell)

    latest = {"status": "queued"}
    if not gate.is_taken:
        latest = {"status": "collecting", "found": 0, "ready": 0, "expected": None}
    task = asyncio.create_task(collect())
    task.add_done_callback(lambda _task: news.put_nowait(None))
    try:
        # Something to pass on at once, for proxies and browsers that wait for
        # the first kilobytes. Readers skip blank lines.
        yield " " * 2048 + "\n" + _line(latest)
        while True:
            try:
                event = await asyncio.wait_for(news.get(), HEARTBEAT_SECONDS)
            except TimeoutError:
                event = latest  # nothing new: say the same again
            if event is None:
                break
            latest = event
            yield _line(latest)

        try:
            result = task.result()
        except facebook_photos.PhotoError as error:
            yield _line({"status": "error", "error": str(error), "code": error.code})
        except HTTPException as error:
            # The line filled up between the check and our turn.
            yield _line({"status": "error", "error": error.detail, "code": "busy"})
        except Exception:
            logger.exception("Photo lookup failed")
            yield _line({"status": "error", "error": dependencies.INTERNAL_ERROR_MESSAGE, "code": "internal"})
        else:
            yield _line({"status": "complete", "result": result})
    finally:
        # The visitor left: Facebook is not asked for the rest.
        task.cancel()


@router.post("/photos")
async def find_photos(body: PhotosRequest, user: dict = Depends(_photo_user)):
    """
    Everything a Facebook post, photo or album link shows, as a stream of
    JSON lines (application/x-ndjson):

      {"status": "queued"}                                    waiting for a turn
      {"status": "collecting", "found", "ready", "expected"}  repeated
      {"status": "complete", "result"}                        see facebook_photos.collect
      {"status": "error", "error", "code"}

    A link that turns out to be one video gives {"kind": "video", "url"} as
    its result: that address goes to /video-info. Problems known before the
    lookup starts (link, account, limits) are normal HTTP errors.
    """
    target = _check_link(body.url)
    dependencies.limit_rule(
        "photos", user["id"], PHOTOS_PER_USER, "Too many requests, try again in {wait}.",
    )
    is_album = body.whole_album or target.kind == "album"
    if is_album:
        dependencies.limit_rule(
            "photo_albums", user["id"], ALBUMS_PER_USER, "Too many requests, try again in {wait}.",
        )
    gate = _ALBUMS if is_album else _POSTS
    gate.check()
    return StreamingResponse(
        _look_up(body.url, body.whole_album, gate),
        media_type="application/x-ndjson",
        headers=_STREAM_HEADERS,
    )


def _quality_label(count: int, file_format: str) -> str:
    """Audit-log quality, e.g. "Photo", "16 photos" or "16 photos (ZIP)"."""
    if file_format == "photo":
        return "Photo"
    photos = f"{count} photo{'' if count == 1 else 's'}"
    return photos if file_format == "files" else f"{photos} ({file_format.upper()})"


def _title(body: PhotosRequest) -> str:
    source = facebook_photos.known_source(body.url, whole_album=body.whole_album) or {}
    caption = next(iter(source.get("text", "").splitlines()), "")
    return source.get("title") or caption or source.get("author") or ""


@router.post("/photos/charge")
def pay_for_photos(body: ChargeRequest, user: dict = Depends(_photo_user)):
    """Pay for photos about to be saved: {"charge", "charged", "balance"}.

    402 when the credits do not suffice. With credits off: all null.
    """
    if _check_link(body.url).kind == "other":
        raise HTTPException(status_code=400, detail=facebook_photos.MESSAGES["unspecific"])
    rules = credits.rules()
    if not rules.enabled:
        return {"charge": None, "charged": None, "balance": None}
    dependencies.limit_rule(
        "photos_saved", user["id"], SAVES_PER_USER, "Too many requests, try again in {wait}.",
    )
    charge = str(uuid.uuid4())
    with dependencies.user_lock(user["id"]):
        before = open_charges.settled(body.after, user["id"], body.url)
        # Separate files: only the missing ones follow. A ZIP or PDF is made anew, with all of them.
        earlier = before["saved"] if before and body.format in ("photo", "files") else 0
        paid = before["cost"] if before else 0
        cost = max(0, rules.photo_cost(earlier + body.count) - paid)
        user = storage.get_user_by_id(user["id"]) or user
        dependencies.check_credits(user, cost)
        try:
            balance = credit_store.move_credits(
                user["id"], -cost, "download", ref=charge,
                note=f"{_quality_label(body.count, body.format)} · {_title(body) or 'Facebook'}",
            ) if cost else int(user.get("credits") or 0)
        except credits.NotEnoughCredits:
            raise HTTPException(
                status_code=402,
                detail=credits.not_enough_message(cost, int(user.get("credits") or 0)),
            ) from None
        if before:
            open_charges.forget(body.after)
        open_charges.add(
            charge, user_id=user["id"], url=body.url, cost=cost, earlier=earlier, paid=paid,
        )
    return {"charge": charge, "charged": cost, "balance": balance}


def _settle(charge_id: str | None, saved: int, user: dict) -> tuple[int | None, int | None]:
    """What the photos cost in the end, and the balance if some was paid back."""
    charge = open_charges.take(charge_id, user["id"])
    if charge is None:
        return None, None
    total = charge["earlier"] + saved
    cost = min(charge["cost"], max(0, credits.rules().photo_cost(total) - charge["paid"]))
    back = charge["cost"] - cost
    balance = None
    if back > 0:
        allowed, _wait = security.rate_limiter.hit("photo_refunds", user["id"], *REFUNDS_PER_USER)
        if allowed:
            balance = credit_store.move_credits(user["id"], back, "refund", ref=charge_id)
        else:
            cost = charge["cost"]
    open_charges.close(charge_id, charge, saved=total, cost=charge["paid"] + cost)
    return cost, balance


@router.post("/photos/saved")
def photos_saved(body: SavedRequest, user: dict = Depends(dependencies.require_user)):
    """Write saved photos to the audit log, like a completed download.

    This server never sees the files, so the page reports them. What it can
    claim is little: the account is the signed-in one and the title is the
    one found by the lookup, not anything the page sends. A count of 0 (all
    failed) only settles the payment.
    """
    if _check_link(body.url).kind == "other":
        raise HTTPException(status_code=400, detail=facebook_photos.MESSAGES["unspecific"])
    dependencies.limit_rule(
        "photos_saved", user["id"], SAVES_PER_USER, "Too many requests, try again in {wait}.",
    )
    cost, balance = _settle(body.charge, body.count, user)
    if body.count == 0:
        return {"balance": balance}
    storage.add_download_log(
        user_id=user["id"],
        identifier=user.get("identifier") or user.get("email") or "",
        url=body.url,
        title=_title(body),
        platform=security.platform_label("facebook"),
        quality=_quality_label(body.count, body.format),
        file_size=body.size,
        credits=cost,
    )
    return {"balance": balance}
