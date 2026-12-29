"""Finds every photo of a public Facebook post or album.

A web page may not read facebook.com (browsers forbid it), so this server
opens the post for the visitor and returns the addresses of the photo files.
The files never pass through here: the visitor's browser loads them straight
from Facebook's file servers.

A post page shows at most its first five photos, and the listing of a set at
most its first 24, as small pictures whose addresses also lead to the full
size. Most posts therefore take two pages. Beyond that, each photo's own page
names the photo before and after it, and following those reaches the rest.

Only what everyone can see is returned. Pages are opened as a stranger; the
session in FACEBOOK_COOKIES_BASE64, when there is one, is used only after
Facebook has turned the stranger away, and then every post and photo must
also carry Facebook's own "Public" label. So nothing that is shared with
that account alone can get out through this website.
"""

import asyncio
import copy
import functools
import logging
import random
import threading
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx

import facebook_links as links
import facebook_pages as pages
import link_resolver
import security
from facebook_links import Target

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)  # how long lookups take belongs in the host's logs

# More photos than this are left out: every one costs a page of Facebook,
# and an album can have thousands.
MAX_PHOTOS = 100
# Give what was found after this long. The page keeps showing progress.
MAX_SECONDS = 170

# Facebook is asked at the pace of someone paging quickly, two pages at a time.
_PARALLEL = 2
_PAUSE_SECONDS = 0.25
_RETRY_SECONDS = 1.5
# Now and then Facebook sends a post's page without the post (3 of 8 visits
# measured, December 2026); one of the next visits has it.
_HOLLOW_SECONDS = 0.6
_HOLLOW_RETRIES = 4
_PAGE_SECONDS = 30
_MAX_PAGE_BYTES = 40 * 1024 * 1024
_MAX_REDIRECTS = 6
# Links that keep pointing to each other must end somewhere.
_MAX_STEPS = 5
# This many photos in a row without an answer: Facebook has stopped answering.
_MAX_FAILURES = 4

_CACHE_SECONDS = 20 * 60
_CACHE_MAX = 48

MESSAGES = {
    "unspecific": (
        "This link doesn't point to a post, photo or album. "
        "Open the post itself and copy its link."
    ),
    "empty": "This post has no photos or videos.",
    "private": "This isn't public, or it was removed. Only photos everyone can see can be saved here.",
    "login": (
        "Facebook wants a sign-in for this page. It may be private; if everyone can "
        "see it, try the link of the whole post, or try again in a few minutes."
    ),
    # The same words as for videos (yt_dlp_config.youtube_error_message).
    "blocked": (
        "Facebook is limiting requests from our server right now. "
        "Please try again in a few minutes."
    ),
    "offline": "We couldn't reach Facebook right now. Please try again in a moment.",
    "unreadable": "We couldn't read this Facebook page. Please try again in a moment.",
}

# After one of these the configured session may still be shown the page.
_RETRY_SIGNED_IN = ("login", "blocked", "private", "unreadable")
# After one of these it makes no sense to open the next photo.
_FATAL = ("login", "blocked", "offline")


class PhotoError(Exception):
    """There is nothing to show. `code` is a key of MESSAGES; the message is
    written for the visitor."""

    def __init__(self, code: str):
        super().__init__(MESSAGES[code])
        self.code = code


Progress = Callable[[dict], None]


async def collect(
    url: str, *, whole_album: bool = False, on_progress: Progress | None = None,
    trace: list[str] | None = None,
) -> dict:
    """What a Facebook link shows. One of

        {"kind": "gallery", "source", "items", "expected", "complete",
         "reason", "missing", "is_album", "has_album"}
        {"kind": "video", "url"}    one video and nothing else: for /video-info

    `items` are described in facebook_pages.py. When not `complete`, `reason`
    says why: "limit", "time", "missing" (fewer than expected), "unconfirmed"
    (Facebook did not say where the set ends) or a PhotoError code.
    `whole_album` turns a link to one photo into the album it sits in. `trace`
    is for the admin's check: it receives one line per page opened, and
    nothing comes from the cache.

    Raises PhotoError when there is nothing to show.
    """
    target = links.classify(url)
    if target.kind == "other":
        raise PhotoError("unspecific")
    if target.kind == "video":
        return {"kind": "video", "url": target.url}

    key = _cache_key(target, whole_album)
    cached = _cached(key) if trace is None else None
    if cached is not None:
        return cached

    started = time.monotonic()
    best: dict | None = None
    errors: list[PhotoError] = []
    trace = [] if trace is None else trace
    for signed_in in (False, True):
        cookies = await asyncio.to_thread(link_resolver.session_cookies, links.SITE) if signed_in else None
        if signed_in and cookies is None:
            break
        async with _Browser(cookies) as browser:
            opener = _Opener(browser, on_progress or (lambda _progress: None), started + MAX_SECONDS)
            try:
                result = await opener.open(target, whole_album)
            except PhotoError as error:
                errors.append(error)
                if error.code not in _RETRY_SIGNED_IN:
                    break
                continue
            finally:
                trace += browser.trace
        if best is None or len(result.get("items", ())) > len(best["items"]):
            best = result
        if result["kind"] == "video" or result["reason"] not in _RETRY_SIGNED_IN:
            break

    if best is None:
        # "It is private" says more than "Facebook wants a sign-in".
        error = next((error for error in errors if error.code == "private"), errors[-1])
        logger.info("Photos: %s after %.1fs, %d pages", error.code, time.monotonic() - started, len(trace))
        raise error
    if best["kind"] == "gallery":
        logger.info(
            "Photos: %d of %s (%s) in %.1fs, %d pages",
            len(best["items"]), best["expected"] or "?", best["reason"], time.monotonic() - started, len(trace),
        )
    _store(key, best)
    return best


# ── Cache ─────────────────────────────────────────────────────────────────────
# Repeats are common: a page reload, the "whole album" button, a link shared
# in a class group. The file addresses stay valid for days.

_lock = threading.Lock()
_entries: "OrderedDict[tuple, tuple[float, dict]]" = OrderedDict()


def _cache_key(target: Target, whole_album: bool) -> tuple:
    return (target.kind, target.id or target.url, target.media_set, whole_album)


def _entry(key: tuple) -> dict | None:
    with _lock:
        entry = _entries.get(key)
        if entry is None:
            return None
        if time.monotonic() - entry[0] > _CACHE_SECONDS:
            del _entries[key]
            return None
        _entries.move_to_end(key)
        return entry[1]


def _cached(key: tuple) -> dict | None:
    """An earlier answer that is as good as a new one. An incomplete one is
    not: asking again may find the rest."""
    result = _entry(key)
    if result is None or (result["kind"] == "gallery" and result["reason"] not in ("complete", "limit")):
        return None
    return copy.deepcopy(result)


def _store(key: tuple, result: dict) -> None:
    with _lock:
        _entries[key] = (time.monotonic(), copy.deepcopy(result))
        _entries.move_to_end(key)
        while len(_entries) > _CACHE_MAX:
            _entries.popitem(last=False)


def known_source(url: str, *, whole_album: bool = False) -> dict | None:
    """The `source` collect() last found for this link, if that was recent."""
    result = _entry(_cache_key(links.classify(url), whole_album))
    return copy.deepcopy(result.get("source")) if result else None


def clear_cache() -> None:
    with _lock:
        _entries.clear()


# ── Opening pages ─────────────────────────────────────────────────────────────

@functools.lru_cache(maxsize=1)
def _tls_context():
    """Loading the certificate list takes a while; once is enough."""
    return httpx.create_ssl_context()


class _Browser:
    """Opens Facebook pages for one visitor. No other site is ever contacted
    (besides Facebook's own file servers): every address, and every redirect,
    is checked first."""

    def __init__(self, cookies=None):
        self.signed_in = cookies is not None
        # One line per page for the admin's check: what Facebook answered.
        self.trace: list[str] = []
        self._client = httpx.AsyncClient(
            headers=link_resolver.PAGE_HEADERS,
            cookies=cookies,
            follow_redirects=False,
            timeout=httpx.Timeout(15, connect=8),
            verify=_tls_context(),
        )
        # Never with the session's cookies.
        self._files = httpx.AsyncClient(timeout=8, verify=_tls_context())

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc):
        await self._client.aclose()
        await self._files.aclose()

    async def has_file(self, url: str) -> bool:
        """Facebook's file server has this file (only its headers are asked for)."""
        if not pages.is_photo_file(url):
            return False
        try:
            response = await self._files.head(url)
        except httpx.HTTPError as exc:
            logger.warning("Facebook file check failed: %r", exc)
            return False
        return response.status_code == 200 and response.headers.get("content-type", "").startswith("image/")

    async def page(
        self,
        url: str,
        *,
        found: Callable[[pages.Page], bool],
        until: Callable[[pages.Page], bool] | None = None,
        lands: Callable[[str], bool] | None = None,
        retries: int = _HOLLOW_RETRIES,
    ) -> pages.Page:
        """Open and read one page.

        found: the page has what we came for; one that has not, and does not
               say why, is opened again
        until: enough has arrived, the rest of the page is not needed
        lands: a redirect to this address is the answer; do not open it
        retries: how often a page without its content is opened again
        """
        error = "offline"
        failures = hollow = 0
        while failures < 2:
            try:
                async with asyncio.timeout(_PAGE_SECONDS):
                    page = await self._open(url, until, lands)
            except (httpx.HTTPError, httpx.InvalidURL, TimeoutError) as exc:
                logger.warning("Facebook page failed: %r", exc)
                self.trace.append(type(exc).__name__)
                failures += 1
            else:
                if page.status in (400, 403, 429) or page.status >= 500:
                    # The first three are how Facebook answers when it does
                    # not want this server.
                    error = "offline" if page.status >= 500 else "blocked"
                    failures += 1
                elif page.is_refused or page.redirect or found(page) or (lands is not None and lands(page.url)):
                    return page
                elif hollow >= (retries if page.route else 1):
                    # (Not even a route: how a broken share link looks.)
                    return page
                else:
                    hollow += 1
                    await asyncio.sleep(_HOLLOW_SECONDS * hollow)
                    continue
            if failures < 2:
                await asyncio.sleep(_RETRY_SECONDS)
        raise PhotoError(error)

    async def _open(self, url, until, lands) -> pages.Page:
        for _ in range(_MAX_REDIRECTS):
            if security.detect_platform(url) != "facebook":
                raise PhotoError("unreadable")
            async with self._client.stream("GET", url) as response:
                line = f"{response.status_code} {urlsplit(url).path[:60]}"
                location = response.headers.get("location")
                if 300 <= response.status_code < 400 and location:
                    self.trace.append(line)
                    url = urljoin(url, location)
                    page = pages.Page(url=url)
                    if page.problem or (lands is not None and lands(url)):
                        return page
                    continue
                page = await self._read(response, url, until)
                self.trace.append(f"{line} {page.route.rsplit('.', 1)[-1] or 'no route'}, {len(page.data)} blocks")
                return page
        raise PhotoError("unreadable")

    @staticmethod
    async def _read(response, url, until) -> pages.Page:
        reader = pages.PageReader(url, response.status_code)
        async for chunk in response.aiter_bytes():
            if reader.feed(chunk):
                if until is not None and until(reader.page):
                    return reader.page
                # Reading a block takes a few milliseconds: let others go first.
                await asyncio.sleep(0)
            if reader.size > _MAX_PAGE_BYTES:
                break
        return reader.close()


def _problem_of(page: pages.Page) -> PhotoError:
    """Why a page has nothing to show."""
    if page.problem in ("login", "checkpoint"):
        return PhotoError("login")
    if page.problem == "hidden" or page.signed_in is False or page.status in (404, 410):
        # A stranger is not told more than "not available".
        return PhotoError("private")
    return PhotoError("unreadable")


# ── From a link to its photos ─────────────────────────────────────────────────

@dataclass
class _Loaded:
    """One photo's page: the photo (None when it may not be shown) and what
    sits next to it in the set."""

    item: dict | None
    next: str | None = None
    prev: str | None = None


def _source(target_id: str | None, url: str, author: str = "", when: int | None = None,
            text: str = "", title: str = "") -> dict:
    """Where the photos come from, as the page shows it and names the files."""
    # (Facebook's own links, but they end up in our page: nothing else may.)
    url = url if security.detect_platform(url) == "facebook" else links.SITE
    return {"id": target_id, "url": url, "author": author, "time": when, "text": text[:2000], "title": title[:300]}


def _gallery(source: dict, items: list[dict], *, expected: int | None, reason: str = "complete",
             missing: int = 0, is_album: bool = False, has_album: bool = False) -> dict:
    for item in items:
        if item["type"] == "video" and not item["page"]:
            item["page"] = links.video_page_url(item["id"])
    return {
        "kind": "gallery",
        "source": source,
        "items": items,
        "expected": expected,
        "complete": reason == "complete",
        "reason": reason,
        "missing": missing,
        "is_album": is_album,
        # One photo that sits in an album: `whole_album` would open it.
        "has_album": has_album,
    }


class _Opener:
    """Follows one link, page by page.

    `vouched`, below, means that Facebook itself has called the post these
    photos belong to public. Without that, whatever the configured session is
    shown is checked photo by photo.
    """

    def __init__(self, browser: _Browser, on_progress: Progress, deadline: float):
        self.browser = browser
        self.on_progress = on_progress
        self.deadline = deadline
        self.steps = 0

    async def open(self, target: Target, whole_album: bool = False) -> dict:
        self.steps += 1
        if self.steps > _MAX_STEPS:
            raise PhotoError("unreadable")
        match target.kind:
            case "share":
                return await self._open_share(target, whole_album)
            case "post":
                page = await self._post_page(target.url, target.id)
                return await self._from_post_page(page, target)
            case "set":
                return await self._open_set(target)
            case "photo":
                return await self._open_photo(target, whole_album)
            case "album":
                return await self._collect(target.media_set, [], None, is_album=True)
            case "video":
                return {"kind": "video", "url": target.url}
        raise PhotoError("unspecific")

    def _check_public(self, public: bool) -> None:
        """What a stranger is shown is public. What the session is shown must
        say so itself."""
        if self.browser.signed_in and not public:
            raise PhotoError("private")

    # ── One entry per kind of page ────────────────────────────────────────────

    async def _post_page(self, url: str, post_id: str | None) -> pages.Page:
        """`post_id` None: whatever post the address turns out to lead to."""

        def asked(page: pages.Page) -> str | None:
            return post_id or links.classify(page.url).id

        def found(page: pages.Page) -> bool:
            return pages.parse_post(page) is not None or links.classify(page.url).kind == "other"

        return await self.browser.page(
            url, found=found, until=lambda page: _has_post(page, asked(page)), lands=_is_media,
        )

    @staticmethod
    def _post_of(page: pages.Page, post_id: str | None = None) -> pages.Post | None:
        """The post this page is about, not one of a profile's or a feed's."""
        post = pages.parse_post(page, post_id)
        return post if post is not None and (post.certain or page.is_post) else None

    async def _photo_page(self, photo_id: str, media_set: str | None, group: str | None) -> pages.Page:
        def found(page: pages.Page) -> bool:
            return pages.parse_viewer(page, photo_id) is not None or pages.find_video(page, photo_id) is not None

        return await self.browser.page(
            links.photo_page_url(photo_id, media_set, group), found=found, retries=1,
        )

    async def _with_files(self, items: list[dict]) -> list[dict]:
        """The same photos with their full-size files, where a small picture's
        address leads to one. One of them is checked, for the day Facebook
        changes how that works: then every photo's own page is opened."""
        larger = {
            item["id"]: file for item in items
            if not pages.is_ready(item) and (file := pages.full_size(item["thumb"]))
        }
        if not larger or not await self.browser.has_file(next(iter(larger.values()))["uri"]):
            return items
        return [
            {**item, "src": file["uri"], "width": file["width"], "height": file["height"]}
            if (file := larger.get(item["id"])) else item
            for item in items
        ]

    # ── One entry per kind of link ────────────────────────────────────────────

    async def _open_share(self, target: Target, whole_album: bool) -> dict:
        page = await self._post_page(target.url, None)
        if page.problem == "hidden":
            raise _problem_of(page)
        # Also behind a sign-in page: that one names the real address.
        landing = links.classify(page.redirect or page.url)
        if landing.kind == "post" and page.data and not page.problem:
            return await self._from_post_page(page, landing)
        if landing.kind not in ("share", "other"):
            return await self.open(landing, whole_album)
        post = self._post_of(page)
        if post is not None:
            return await self._from_post(post)
        raise PhotoError("unspecific") if landing.kind == "other" and not page.problem else _problem_of(page)

    async def _from_post_page(self, page: pages.Page, target: Target) -> dict:
        post = self._post_of(page, target.id)
        if post is not None:
            return await self._from_post(post)
        # Some post addresses lead to the video or photo itself.
        landing = links.classify(page.redirect or page.url)
        if landing.kind in ("video", "photo", "set", "album") and not page.problem:
            return await self.open(landing)
        raise _problem_of(page)

    async def _from_post(self, post: pages.Post, known: dict | None = None, group: str | None = None) -> dict:
        """`known`: a photo read on the way here, with its file."""
        self._check_public(post.public)
        seeds = [
            pages.merge_items(item, known) if known and item["id"] == known["id"] else item
            for item in post.items
        ]
        if not seeds:
            raise PhotoError("empty")
        source = _source(post.id, post.url, post.author, post.time, post.text)
        # Never an album: that would bring photos of other posts.
        media_set = post.media_set if links.is_post_set(post.media_set) else post.id and f"pcb.{post.id}"

        if post.count <= 1:
            only = (await self._with_files(seeds))[0]
            if not pages.is_ready(only):
                loaded = await self._load(
                    only["id"], only, post.media_set, group, needs_neighbours=False, vouched=True,
                )
                only = pages.merge_items(only, loaded.item if loaded else None)
            if not pages.is_ready(only):
                raise PhotoError("unreadable")
            if only["type"] == "video":
                return {"kind": "video", "url": only["page"] or links.video_page_url(only["id"])}
            return _gallery(source, [only], expected=1)
        return await self._collect(
            media_set, seeds, post.count, group=group, source=source, starts_at_first=True, vouched=True,
        )

    async def _open_set(self, target: Target) -> dict:
        """A photo of a post with several: the whole post is wanted."""
        media_set, group = target.media_set, target.group
        post_id = media_set.split(".", 1)[1]
        known = None
        if target.id:
            page = await self._photo_page(target.id, media_set, group)
            viewer = pages.parse_viewer(page, target.id)
            origin = pages.photo_origin(page, target.id)
            link = links.OTHER
            if viewer is not None and viewer.item is not None:
                self._check_public(viewer.public)
                known = viewer.item
                asked = viewer.post_id or post_id
                link = links.classify(viewer.post_url or "")
            elif page.problem in ("login", "checkpoint"):
                if self.browser.signed_in:
                    raise _problem_of(page)
                # Facebook can want a sign-in for single photos and still show
                # everyone the set they are in, which is read below.
            elif origin is not None:
                asked = origin[0]
                link = links.classify(links.post_page_url(*origin))
            if link.kind == "post":
                # The post's own page knows how many there are, who posted
                # them and when.
                page = await self._post_page(link.url, asked)
                post = self._post_of(page, asked)
                if post is not None and post.items and (
                    post.media_set == media_set or post.id == post_id
                    or any(item["id"] == target.id for item in post.items)
                ):
                    post.media_set = media_set
                    return await self._from_post(post, known, group)
        url = links.photo_page_url(known["id"], media_set, group) if known else links.set_page_url(media_set)
        return await self._collect(
            media_set, [known] if known else [], None, group=group, source=_source(post_id, url),
        )

    async def _open_photo(self, target: Target, whole_album: bool) -> dict:
        page = await self._photo_page(target.id, target.media_set, target.group)
        viewer = pages.parse_viewer(page, target.id)
        if viewer is None or viewer.item is None:
            video = pages.find_video(page, target.id)
            if video is not None:
                return {"kind": "video", "url": video["page"] or links.video_page_url(video["id"])}
            landing = links.classify(page.redirect or page.url)
            if landing.kind == "video" and not page.problem:
                return await self.open(landing)
            if page.problem in ("login", "checkpoint") and target.media_set and not self.browser.signed_in:
                return await self._from_set(target, whole_album)
            origin = pages.photo_origin(page, target.id)
            if origin is not None:
                return await self._from_origin(target.id, *origin)
            raise _problem_of(page)
        self._check_public(viewer.public)
        item = viewer.item
        if item["type"] == "video":
            return {"kind": "video", "url": item["page"] or links.video_page_url(item["id"])}
        if not pages.is_ready(item):
            raise PhotoError("unreadable")

        media_set = target.media_set or page.media_set
        in_album = bool(media_set) and not links.is_post_set(media_set)
        if whole_album and in_album:
            source = _source(media_set.split(".", 1)[-1], links.set_page_url(media_set), viewer.author)
            return await self._collect(media_set, [item], None, group=target.group, source=source, is_album=True)
        url = links.photo_page_url(item["id"], media_set, target.group)
        source = _source(viewer.post_id or item["id"], url, viewer.author, viewer.time, viewer.text)
        return _gallery(source, [item], expected=1, has_album=in_album)

    async def _from_origin(self, photo_id: str, post_id: str, owner_id: str) -> dict:
        """One photo by way of its post, when its own page does not show it."""
        page = await self._post_page(links.post_page_url(post_id, owner_id), post_id)
        post = self._post_of(page, post_id)
        if post is None:
            raise _problem_of(page)
        self._check_public(post.public)
        found = [item for item in post.items if item["id"] == photo_id]
        if not found:
            # Not among the first five, which are all a post page shows.
            found = await self._listed(f"pcb.{post_id}", photo_id)
        found = await self._with_files(found)
        if not found or not pages.is_ready(found[0]):
            raise PhotoError("unreadable")
        if found[0]["type"] == "video":
            return {"kind": "video", "url": found[0]["page"] or links.video_page_url(photo_id)}
        return _gallery(_source(post.id, post.url, post.author, post.time, post.text), found, expected=1)

    async def _from_set(self, target: Target, whole_album: bool) -> dict:
        """One photo by way of the set it is in, when Facebook wants a sign-in
        for its own page but shows everyone the set."""
        media_set, group = target.media_set, target.group
        if whole_album:
            return await self._collect(media_set, [], None, group=group, is_album=True)
        found = await self._with_files(await self._listed(media_set, target.id))
        if not found or not pages.is_ready(found[0]):
            raise PhotoError("login")
        if found[0]["type"] == "video":
            return {"kind": "video", "url": found[0]["page"] or links.video_page_url(target.id)}
        source = _source(target.id, links.photo_page_url(target.id, media_set, group))
        return _gallery(source, found, expected=1, has_album=True)

    async def _listed(self, media_set: str, photo_id: str) -> list[dict]:
        """The photo as the page of its set lists it. Of a long set that page
        shows only the first ones: then there is none."""
        page = await self.browser.page(
            links.set_page_url(media_set), found=lambda page: pages.parse_listing(page) is not None,
        )
        listing = pages.parse_listing(page)
        return [item for item in listing.items if item["id"] == photo_id] if listing else []

    # ── Collecting a set ──────────────────────────────────────────────────────

    async def _collect(self, media_set: str | None, seeds: list[dict], expected: int | None, *,
                       group: str | None = None, source: dict | None = None, is_album: bool = False,
                       starts_at_first: bool = False, vouched: bool = False) -> dict:
        """The whole set. `starts_at_first`: the seeds are its first photos."""
        source = source or _source(media_set.split(".", 1)[-1], links.set_page_url(media_set))
        # An album holds more than one post, each with an audience of its own.
        vouched = vouched and links.is_post_set(media_set)
        known, estimate = seeds, None
        if media_set and (expected is None or len(known) < expected):
            page = await self.browser.page(
                links.set_page_url(media_set), found=lambda page: pages.parse_listing(page) is not None,
            )
            listing = pages.parse_listing(page)
            if listing is not None:
                starts_at_first = True
                estimate = listing.count
                if is_album:
                    source["title"] = listing.title
                    source["author"] = source["author"] or listing.author
                by_id = {item["id"]: item for item in seeds}
                known = [pages.merge_items(by_id.pop(item["id"], None), item) for item in listing.items]
                if not is_album:
                    known += by_id.values()
                # (In an album the photo at hand can be anywhere: kept as a
                # seed, it would leave a hole between itself and the first ones.)
                if expected is None and not listing.more:
                    expected = len(known)
                if self.browser.signed_in and not vouched:
                    # Every photo's page is opened to see who may see it. A
                    # video would go unchecked.
                    known = [item for item in known if item["type"] == "photo"]
                else:
                    known = await self._with_files(known)
            elif not known:
                raise _problem_of(page)

        async def load(photo_id: str, item: dict | None, needs_neighbours: bool) -> _Loaded | None:
            return await self._load(
                photo_id, item, media_set, group,
                needs_neighbours=needs_neighbours, source=source, vouched=vouched,
            )

        walk = _Walk(known, expected, estimate=estimate, starts_at_first=starts_at_first, limit=MAX_PHOTOS)
        await walk.run(load, self.on_progress, self.deadline)
        result = walk.result()
        if not result["items"]:
            reason = result["reason"]
            raise PhotoError(reason if reason in MESSAGES else "private" if self.browser.signed_in else "unreadable")
        return _gallery(source, is_album=is_album, **result)

    async def _load(self, photo_id: str, item: dict | None, media_set: str | None, group: str | None, *,
                    needs_neighbours: bool, source: dict | None = None, vouched: bool = False) -> _Loaded | None:
        """One photo's file, and what sits before and after it in the set."""
        page = await self._photo_page(photo_id, media_set, group)
        viewer = pages.parse_viewer(page, photo_id)
        if viewer is not None and viewer.item is not None:
            if source is not None:
                source["time"] = source["time"] or viewer.time
                source["author"] = source["author"] or viewer.author
            allowed = vouched or viewer.public or not self.browser.signed_in
            return _Loaded(viewer.item if allowed else None, viewer.next, viewer.prev)
        if page.problem in ("login", "checkpoint"):
            raise _problem_of(page)
        if item is None and (vouched or not self.browser.signed_in):
            # Known only by its number: a video can have no photo page.
            page = await self.browser.page(
                links.video_page_url(photo_id), found=lambda page: pages.find_video(page, photo_id) is not None,
            )
            video = pages.find_video(page, photo_id)
            if video is not None:
                return _Loaded(video)
        elif item is not None and item["type"] == "video" and needs_neighbours:
            # Nothing to learn here about its neighbours; the video itself is known.
            return _Loaded(item)
        return None


def _has_post(page: pages.Page, post_id: str | None) -> bool:
    """The asked post has arrived with its photos. Its block is complete by
    itself: what follows in the page are other posts."""
    post = pages.parse_post(page, post_id)
    return post is not None and post.certain and bool(post.items)


def _is_media(url: str) -> bool:
    """A redirect here says what a link points to; the page itself is opened
    later, in its own way."""
    return links.classify(url).kind in ("video", "photo", "set", "album")


# ── Walking from photo to photo ───────────────────────────────────────────────

@dataclass
class _Node:
    item: dict | None
    state: str = "open"  # then "busy", and at last "loaded" or "failed"
    next: str | None = None
    prev: str | None = None


class _Walk:
    """Gathers one set, starting from the photos already known.

    A post's photos form a circle in Facebook's viewer, an album has two ends.
    The known ones are followed from both ends at once, unless they are the
    first ones of a set too long to finish: then only forwards, so that the
    result has no hole in the middle.

    `expected` is how many a post certainly has. `estimate` is what an album
    says of itself, which can include photos that are not shown to everyone:
    good enough for the progress, not for calling the result incomplete.
    """

    def __init__(self, seeds: list[dict], expected: int | None, *, starts_at_first: bool, limit: int,
                 estimate: int | None = None):
        self.expected = expected
        self.estimate = estimate
        self.limit = limit
        self.order: list[str] = []
        self.nodes: dict[str, _Node] = {}
        self.stopped: str | None = None
        self.is_full = False
        self._first = seeds[0]["id"] if seeds else None
        self._starts_at_first = starts_at_first
        self._failures = 0
        size = self._size()
        self._forwards_only = starts_at_first and (size is None or size > limit)
        for seed in seeds:
            self._add(seed["id"], seed, len(self.order))

    def _add(self, photo_id: str, item: dict | None, index: int) -> None:
        node = self.nodes.get(photo_id)
        if node is not None:
            node.item = pages.merge_items(node.item, item)
        elif len(self.order) >= self.limit:
            self.is_full = True
        else:
            self.nodes[photo_id] = _Node(item)
            self.order.insert(index, photo_id)

    def _size(self) -> int | None:
        """How many there are, as far as Facebook says."""
        return self.expected or self.estimate

    def _is_short(self) -> bool:
        """There may be photos nobody has named yet."""
        return not self.is_full and (self.expected is None or len(self.order) < self.expected)

    def _pick(self) -> str | None:
        """The next page worth opening; None when nothing is left to learn
        right now."""
        is_open = [photo_id for photo_id in self.order if self.nodes[photo_id].state == "open"]
        without_file = next((i for i in is_open if not pages.is_ready(self.nodes[i].item)), None)
        if not self._is_short():
            return without_file
        # The unnamed ones are next to the ends, so look there first.
        if self.order and self.order[-1] in is_open:
            return self.order[-1]
        if self.order and self.order[0] in is_open and not self._forwards_only:
            return self.order[0]
        return without_file or next(iter(is_open), None)

    async def _visit(self, photo_id: str, load) -> None:
        node = self.nodes[photo_id]
        for attempt in range(2):
            base = _RETRY_SECONDS if attempt else _PAUSE_SECONDS
            await asyncio.sleep(base * random.uniform(1, 1.4))
            try:
                loaded = await load(photo_id, node.item, self._is_short())
            except PhotoError as error:
                if error.code in _FATAL:
                    self.stopped = self.stopped or error.code
                    return
                break
            if loaded is None:
                continue
            node.item = pages.merge_items(node.item, loaded.item)
            node.next, node.prev, node.state = loaded.next, loaded.prev, "loaded"
            self._failures = 0
            if loaded.next:
                self._add(loaded.next, None, self.order.index(photo_id) + 1)
            if loaded.prev and not self._forwards_only:
                self._add(loaded.prev, None, self.order.index(photo_id))
            return
        node.state = "failed"
        self._failures += 1
        if self._failures >= _MAX_FAILURES:
            self.stopped = self.stopped or "blocked"

    async def run(
        self,
        load: Callable[[str, dict | None, bool], Awaitable[_Loaded | None]],
        on_progress: Progress,
        deadline: float,
    ) -> None:
        """Open pages until nothing is missing, or something says stop."""
        running: set[asyncio.Task] = set()

        def report() -> None:
            ready = sum(pages.is_ready(node.item) for node in self.nodes.values())
            size = self._size()
            # What this walk will bring, not all a huge album has: it is what
            # "12 of 100" and a progress bar are made of.
            on_progress({"found": len(self.order), "ready": ready, "expected": size and min(size, self.limit)})

        report()
        try:
            while self.stopped is None:
                while len(running) < _PARALLEL and (photo_id := self._pick()) is not None:
                    self.nodes[photo_id].state = "busy"
                    running.add(asyncio.create_task(self._visit(photo_id, load)))
                if not running:
                    return
                left = deadline - time.monotonic()
                done, running = await asyncio.wait(
                    running, timeout=max(0, left), return_when=asyncio.FIRST_COMPLETED,
                )
                if not done:
                    self.stopped = "time"
                for task in done:
                    task.result()  # an unexpected error is not swallowed
                report()
        finally:
            for task in running:
                task.cancel()
            await asyncio.gather(*running, return_exceptions=True)

    def result(self) -> dict:
        """{items, expected, reason, missing}, in Facebook's order."""
        order, nodes = list(self.order), self.nodes
        # A post's viewer goes round in a circle, so what was found before the
        # first photo belongs at the end.
        start = order.index(self._first) if self._first in nodes else 0
        closed = start > 0 and nodes[order[-1]].next == order[0]
        if closed or self._starts_at_first:
            order = order[start:] + order[:start]
        if order and not closed:
            first, last = nodes[order[0]], nodes[order[-1]]
            closed = last.next == order[0] or (
                last.next == pages.END and (first.prev == pages.END or self._forwards_only)
            )
        items = [nodes[photo_id].item for photo_id in order if pages.is_ready(nodes[photo_id].item)]
        missing = max(self.expected or 0, len(order)) - len(items)

        if missing == 0 and (self.expected is not None or closed):
            # Stopping a moment after the last file arrived is still everything.
            reason = "complete"
        elif self.stopped:
            reason = self.stopped
        elif self.is_full:
            reason = "limit"
        elif missing > 0:
            reason = "missing"
        else:
            reason = "unconfirmed"
        return {"items": items, "expected": self._size(), "reason": reason, "missing": missing}
