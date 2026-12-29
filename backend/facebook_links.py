"""What a Facebook link points to: a post, a photo, an album or a video.

The answer decides who reads the link: photos are collected by
facebook_photos.py, videos stay with yt-dlp (/video-info). Nothing here
touches the network.

Every address is rebuilt from cleaned parts on www.facebook.com. Whatever
somebody pastes, the photo reader only ever opens pages of Facebook itself.
"""

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, quote, unquote, urlencode, urljoin, urlsplit

import security

SITE = "https://www.facebook.com"

# Sets that hold the media of one post. Every other set is an album or a
# whole timeline.
_POST_SET_RE = re.compile(r"(?:pcb|gm|pob)\.", re.ASCII)
_SET_RE = re.compile(r"[a-z]+\.[\w.-]+", re.ASCII | re.IGNORECASE)
_ID_RE = re.compile(r"\d{3,}|pfbid\w+", re.ASCII | re.IGNORECASE)
# A page, profile or group in a link: its name or its number.
_NAME_RE = re.compile(r"[\w.-]{1,100}", re.ASCII)

# Links wrapped in links: sign-in redirects, "you are leaving Facebook"
# pages and embeds. Deeper nesting than this is not a real link.
_MAX_WRAPPERS = 3


@dataclass(frozen=True)
class Target:
    """What a link points to. `kind` is one of

    post    url, id          one post, with whatever it holds
    set     media_set, id    a photo or video of a post with several
    photo   id, media_set    one photo (its album or timeline is the set)
    album   media_set        a whole album
    video   url, id          one video or reel (no id for short links)
    share   url              a short link that has to be opened to know
    other                    a profile, feed or story: nothing specific
    """

    kind: str
    url: str = ""
    id: str | None = None
    media_set: str | None = None
    # `idorvanity` names the group a photo belongs to; its pages need it.
    group: str | None = None


OTHER = Target("other")
# What facebook_photos.py can open; a short link may still lead to a video.
PHOTO_KINDS = ("post", "set", "photo", "album", "share")


def is_post_set(media_set: str | None) -> bool:
    return bool(media_set and _POST_SET_RE.match(media_set))


def _address(parts: list[str], params: dict | None = None, *, slash: bool = True) -> str:
    """An address on www.facebook.com from path parts and query values."""
    path = "/".join(quote(part, safe="@:.,~-_") for part in parts)
    url = f"{SITE}/{path}{'/' if slash and path else ''}"
    query = urlencode([(key, value) for key, value in (params or {}).items() if value])
    return f"{url}?{query}" if query else url


def photo_page_url(photo_id: str, media_set: str | None = None, group: str | None = None) -> str:
    """The viewer page of one photo, inside the given set."""
    return _address(["photo"], {"fbid": photo_id, "set": media_set, "idorvanity": group})


def set_page_url(media_set: str) -> str:
    """The page that lists a set's photos and videos."""
    return _address(["media", "set"], {"set": media_set, "type": "3"})


def post_page_url(post_id: str, owner_id: str | None = None) -> str:
    """The page of one post, by its number and its author's."""
    return _address(["permalink.php"], {"story_fbid": post_id, "id": owner_id}, slash=False)


def video_page_url(video_id: str) -> str:
    """The page of one video, whoever posted it."""
    return _address(["watch"], {"v": video_id})


def _unwrap(url: str) -> str | None:
    """The real link behind a sign-in redirect, an outgoing-link page or an
    embed; None when the link is not one of those."""
    parts = urlsplit(url)
    path = parts.path.lower()
    if re.match(r"/(?:login|checkpoint)(?:[/.]|$)", path):
        name = "next"
    elif re.match(r"/(?:l\.php|flx/warn)(?:/|$)", path):
        name = "u"
    elif path.startswith("/plugins/"):
        name = "href"
    else:
        return None
    inner = (parse_qs(parts.query).get(name) or [None])[0]
    if not inner:
        return None
    try:
        return urljoin(url, inner.strip())
    except ValueError:
        return None


def classify(url: str) -> Target:
    """What the link points to; OTHER for anything that is not on Facebook."""
    for _ in range(_MAX_WRAPPERS):
        if security.detect_platform(url) != "facebook":
            return OTHER
        inner = _unwrap(url)
        if inner is None:
            break
        url = inner
    if security.detect_platform(url) != "facebook":
        return OTHER
    return _target(url)


def _target(url: str) -> Target:
    parts = urlsplit(url.strip())
    query = parse_qs(parts.query)
    path = [unquote(part) for part in parts.path.split("/")]
    path = [part for part in path if part not in ("", ".", "..")]
    lower = [part.lower() for part in path]
    first = lower[0] if lower else ""

    def after(word: str) -> list[str] | None:
        return path[lower.index(word) + 1:] if word in lower else None

    def last_id(values: list[str]) -> str | None:
        return next((value for value in reversed(values) if _ID_RE.fullmatch(value)), None)

    def value(key: str) -> str | None:
        return (query.get(key) or [None])[0]

    def param(key: str) -> str | None:
        found = value(key)
        return found if found and _ID_RE.fullmatch(found) else None

    def name(key: str) -> str | None:
        found = value(key)
        return found if found and _NAME_RE.fullmatch(found) else None

    def media(media_id: str, media_set: str | None) -> Target:
        kind = "set" if is_post_set(media_set) else "photo"
        return Target(kind, id=media_id, media_set=media_set or None, group=name("idorvanity"))

    host = (parts.hostname or "").lower().rstrip(".")
    if host == "fb.watch" or host.endswith(".fb.watch"):
        return Target("video", url=url) if path else OTHER

    if first == "share":
        if len(path) < 2:
            return OTHER
        kind = "video" if len(path) > 2 and lower[1] in ("v", "r") else "share"
        return Target(kind, url=_address(path))

    if first == "media" and lower[1:2] == ["set"]:
        media_set = value("set")
        if not media_set or not _SET_RE.fullmatch(media_set):
            return OTHER
        return Target("set" if is_post_set(media_set) else "album", media_set=media_set)

    if first in ("photo", "photo.php"):
        if param("v"):
            return Target("video", url=video_page_url(param("v")), id=param("v"))
        media_id = param("fbid") or last_id(path[1:])
        media_set = value("set")
        if not media_id:
            return OTHER
        return media(media_id, media_set if media_set and _SET_RE.fullmatch(media_set) else None)

    if first in ("watch", "video.php"):
        video_id = param("v")
        return Target("video", url=video_page_url(video_id), id=video_id) if video_id else OTHER

    if first in ("permalink.php", "story.php"):
        story = (value("story_fbid") or "").split(":")[0]
        if not _ID_RE.fullmatch(story):
            return OTHER
        return Target("post", url=post_page_url(story, name("id")), id=story)

    if first == "stories":
        return OTHER

    reel = last_id(after("reel") or [])
    if reel:
        return Target("video", url=_address(["reel", reel]), id=reel)

    post = after("posts")
    post = last_id(post if post is not None else after("permalink") or [])
    if post:
        return Target("post", url=_address(path, slash=False), id=post)

    videos = after("videos") or []
    video_id = last_id(videos)
    if video_id:
        media_set = next((part for part in videos if _POST_SET_RE.match(part)), None)
        if media_set and _SET_RE.fullmatch(media_set):
            return media(video_id, media_set)
        return Target("video", url=_address(path), id=video_id)

    photos = after("photos") or []
    photo_id = last_id(photos)
    if photo_id:
        sets = (part for part in photos if _SET_RE.fullmatch(part) and not _ID_RE.fullmatch(part))
        return media(photo_id, next(sets, None))

    if first == "groups" and len(path) > 1:
        linked = (value("multi_permalinks") or "").split(",")[0]
        if _ID_RE.fullmatch(linked):
            return Target("post", url=_address(["groups", path[1], "posts", linked]), id=linked)

    return OTHER
