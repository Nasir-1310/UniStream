"""Reads the photos and videos Facebook puts inside its own pages.

Every page carries its content as JSON in <script type="application/json">
blocks. Reading that instead of the visible page needs no browser, works in
every language, and gives the full-size files. Nothing here touches the
network: facebook_photos.py opens the pages and hands the bytes over.

An item is one photo or video as the website uses it:
    photo  {id, type, src, width, height, thumb, alt}
    video  {id, type, page, duration, thumb, alt}
`src` is a photo's full-size file, None while only a smaller one is known.
A video has no file here: its page goes to yt-dlp like any other video link.
"""

import html
import json
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from urllib.parse import parse_qs, urljoin, urlsplit

_OPENING_RE = re.compile(rb'<script\b[^>]*\btype="application/json"[^>]*>', re.I)
_CLOSING = b"</script>"
_USER_RE = re.compile(rb'"USER_ID":"(\d+)"')
_ROUTE_RE = re.compile(rb'"canonicalRouteName":"([^"]+)"')
_SET_RE = re.compile(rb'"mediasetToken":"([^"]+)"')
_TITLE_RE = re.compile(rb"<title[^>]*>([^<]*)</title>", re.I)
_SCRIPT_REDIRECT_RE = re.compile(
    rb'location\.(?:replace\(|href\s*=\s*|assign\()\s*("(?:[^"\\]|\\.)+")'
)
# A page that only forwards is tiny; a real one never is.
_SCRIPT_REDIRECT_MAX = 60_000

# Photo files may only come from Facebook's own file servers.
_FILE_RE = re.compile(r"https://(?:[\w-]+\.)+fbcdn\.net/[^\s\\\"'<>]*", re.ASCII)
_VIDEO_PAGE_RE = re.compile(r"https://(?:[\w-]+\.)*facebook\.com/[^\s\\\"'<>]*", re.ASCII)

# "The largest there is": the size limit in a picture's address.
_LARGEST_RE = re.compile(r"mx(\d{2,5})x(\d{2,5})", re.ASCII)
# How a whole picture is converted. (The viewer's own files say "cp6" too.)
# Anything more in there cuts or blurs it.
_WHOLE_RE = re.compile(r"(?:cp\d+_)?dst-[a-z]+(?:_tt\d+)?", re.ASCII)

# As `next` or `prev`: the set ends here.
END = ""


# ── Small helpers ─────────────────────────────────────────────────────────────

def _dig(value, *keys):
    """value[key][key]…, or None as soon as one of them is missing."""
    for key in keys:
        if not isinstance(value, dict):
            return None
        value = value.get(key)
    return value


def _list(value) -> list:
    return value if isinstance(value, list) else []


def _text(value) -> str:
    """A string without the half emoji that shortened captions can end in
    (they cannot be stored or sent as UTF-8)."""
    if not isinstance(value, str):
        return ""
    return value.encode("utf-16", "surrogatepass").decode("utf-16", "replace").strip()


def _number(value) -> int | None:
    return int(value) if isinstance(value, (int, float)) and value > 0 else None


def objects(root) -> Iterator[dict]:
    """Every object inside a value, in document order."""
    stack = [root]
    while stack:
        value = stack.pop()
        if isinstance(value, dict):
            yield value
            stack.extend(reversed(value.values()))
        elif isinstance(value, list):
            stack.extend(reversed(value))


# ── Taking a page apart ───────────────────────────────────────────────────────

@dataclass
class Page:
    """What one Facebook page said."""

    url: str
    status: int = 200
    # The answers to the page's own queries, in the order they arrived.
    data: list[dict] = field(default_factory=list)
    user_id: str | None = None
    route: str = ""
    title: str = ""
    media_set: str | None = None
    # Some short links answer with a tiny page whose script goes to the real one.
    redirect: str | None = None

    @property
    def signed_in(self) -> bool | None:
        """None when the page does not say."""
        return None if self.user_id is None else self.user_id != "0"

    @property
    def problem(self) -> str | None:
        """"login" or "checkpoint" (sent there instead), "hidden" (gone, or
        not shown to this visitor), else None."""
        path = urlsplit(self.url).path
        if re.match(r"/login(?:[/.]|$)", path):
            return "login"
        if re.match(r"/checkpoint(?:[/.]|$)", path):
            return "checkpoint"
        return "hidden" if self.route.endswith("CometErrorRoute") else None

    @property
    def is_post(self) -> bool:
        """The page of one post, on a timeline or in a group. (Profiles and
        feeds carry posts too, but are not about one.)"""
        return bool(re.search(r"SinglePost|Permalink", self.route))

    @property
    def is_refused(self) -> bool:
        """Facebook answered the question this page is about with "nothing"."""
        return self.problem is not None or any(
            key in data and data[key] is None for data in self.data for key in _ANSWERS
        )


# Where the page's own subject arrives, by kind of page.
_ANSWERS = ("node_v2", "node", "currMedia", "album", "mediaset")


class PageReader:
    """Reads a page while it arrives.

    Post pages are large (4 to 19 MB measured) because they also carry other
    posts, while the asked one sits in the first few hundred kilobytes. Each
    block is read as soon as it is complete and then dropped, so a page never
    sits in memory as a whole and the caller can stop early.
    """

    def __init__(self, url: str, status: int = 200):
        self.page = Page(url=url, status=status)
        self.size = 0
        self._buffer = bytearray()
        self._searched = 0

    def feed(self, chunk: bytes) -> bool:
        """Take the next bytes; True when they completed a block with data."""
        self.size += len(chunk)
        self._buffer += chunk
        before = len(self.page.data)
        while True:
            end = self._buffer.find(_CLOSING, self._searched)
            if end < 0:
                # The closing tag itself may be cut in two.
                self._searched = max(0, len(self._buffer) - len(_CLOSING))
                break
            segment = bytes(self._buffer[:end])
            del self._buffer[:end + len(_CLOSING)]
            self._searched = 0
            self._read(segment)
        return len(self.page.data) > before

    def close(self) -> Page:
        """The page is over: read what is left and return the result."""
        rest = bytes(self._buffer)
        self._buffer.clear()
        self._read(rest)
        if self.page.data or self.size > _SCRIPT_REDIRECT_MAX:
            self.page.redirect = None
        return self.page

    def _read(self, segment: bytes) -> None:
        page = self.page
        if page.user_id is None and (match := _USER_RE.search(segment)):
            page.user_id = match[1].decode()
        if not page.route and (match := _ROUTE_RE.search(segment)):
            page.route = match[1].decode("utf-8", "replace")
        if page.media_set is None and (match := _SET_RE.search(segment)):
            page.media_set = match[1].decode("utf-8", "replace")
        if not page.title and (match := _TITLE_RE.search(segment)):
            page.title = html.unescape(match[1].decode("utf-8", "replace")).strip()

        opening = _OPENING_RE.search(segment)
        if opening and b'"data"' in segment:
            try:
                block = json.loads(segment[opening.end():])
            except (ValueError, RecursionError):
                return
            for node in objects(block):
                result = node.get("result")
                if isinstance(result, dict) and isinstance(result.get("data"), dict):
                    page.data.append(result["data"])
        elif page.redirect is None and self.size <= _SCRIPT_REDIRECT_MAX:
            page.redirect = _script_redirect(segment, page.url)


def _script_redirect(segment: bytes, base: str) -> str | None:
    match = _SCRIPT_REDIRECT_RE.search(segment)
    if not match:
        return None
    text = re.sub(rb"\\x([0-9a-fA-F]{2})", rb"\\u00\1", match[1])
    try:
        return urljoin(base, json.loads(text))
    except ValueError:
        return None


def read_page(content: bytes, url: str = "", status: int = 200) -> Page:
    """A whole page at once."""
    reader = PageReader(url, status)
    reader.feed(content)
    return reader.close()


# ── Media ─────────────────────────────────────────────────────────────────────

_VIDEO_FILE_KEYS = (
    "browser_native_hd_url", "browser_native_sd_url", "playable_url_quality_hd", "playable_url",
)


def is_photo_file(value) -> bool:
    return isinstance(value, str) and bool(_FILE_RE.fullmatch(value))


def _picture(value) -> dict | None:
    uri = value.get("uri") if isinstance(value, dict) else value
    if not is_photo_file(uri):
        return None
    size = value if isinstance(value, dict) else {}
    return {"uri": uri, "width": _number(size.get("width")), "height": _number(size.get("height"))}


def full_size(uri: str | None) -> dict | None:
    """The full-size file behind a smaller picture: {uri, width, height}.

    A picture's address names the largest size there is (cstp=mx2048x1365) and
    the one that is wanted (ctp=s960x960), and Facebook's file server gives any
    size up to the largest. The result was byte for byte the file the photo
    viewer shows (December 2026). None when the address says nothing about
    this, or belongs to a picture that was cut.
    """
    if not is_photo_file(uri):
        return None
    query = parse_qs(urlsplit(uri).query)
    largest = _LARGEST_RE.fullmatch((query.get("cstp") or [""])[0])
    if not largest or not query.get("ctp") or not _WHOLE_RE.fullmatch((query.get("stp") or [""])[0]):
        return None
    width, height = int(largest[1]), int(largest[2])
    enlarged = re.sub(r"(?<=[?&])ctp=[^&]*", f"ctp=s{width}x{height}", uri)
    return {"uri": enlarged, "width": width, "height": height}


def _has_video_files(node: dict) -> bool:
    legacy = node.get("videoDeliveryLegacyFields")
    sources = [source for source in (legacy, node) if isinstance(source, dict)]
    if any(is_photo_file(source.get(key)) for source in sources for key in _VIDEO_FILE_KEYS):
        return True
    newer = _dig(node, "videoDeliveryResponseFragment", "videoDeliveryResponseResult", "progressive_urls")
    return any(is_photo_file(_dig(entry, "progressive_url")) for entry in _list(newer))


def to_item(node, *, viewer: bool = False) -> dict | None:
    """One photo or video of a page, or None for anything else (link previews,
    for example). `viewer`: the node is a photo page's own photo, whose plain
    `image` is the full-size one."""
    if not isinstance(node, dict):
        return None
    media_id = str(node.get("id") or "")
    if not (media_id.isascii() and media_id.isdigit()):
        return None
    kind = node.get("__typename") or node.get("__isMedia")
    is_video = kind == "Video" or _has_video_files(node)
    if not is_video and kind != "Photo":
        return None

    image = _picture(node.get("image"))
    alt = _text(node.get("accessibility_caption"))
    if is_video:
        thumbs = (
            _dig(node, "preferred_thumbnail", "image"), node.get("thumbnailImage"),
            node.get("first_frame_thumbnail"),
        )
        thumb = next(filter(None, map(_picture, thumbs)), image)
        milliseconds = _number(node.get("playable_duration_in_ms"))
        page = node.get("permalink_url") or node.get("url")
        return {
            "id": media_id,
            "type": "video",
            "page": page if isinstance(page, str) and _VIDEO_PAGE_RE.fullmatch(page) else None,
            "duration": round(milliseconds / 1000) if milliseconds else _number(node.get("length_in_second")),
            "thumb": thumb["uri"] if thumb else None,
            "alt": alt,
        }

    full = node.get("viewer_image")
    large = _picture(full) or (image if viewer else None)
    small = image or _picture(node.get("photo_image")) or large
    size = large or {}
    return {
        "id": media_id,
        "type": "photo",
        "src": size.get("uri"),
        "width": size.get("width") or _number(_dig(full, "width")),
        "height": size.get("height") or _number(_dig(full, "height")),
        "thumb": small["uri"] if small else None,
        "alt": alt,
    }


def merge_items(first: dict | None, second: dict | None) -> dict | None:
    """Two readings of the same media in one: what the first lacks comes from
    the second."""
    if not first or not second:
        return first or second
    merged = {**second, **{key: value for key, value in first.items() if value not in (None, "")}}
    # A size belongs to its file.
    if not first.get("src") and second.get("src"):
        merged["width"], merged["height"] = second.get("width"), second.get("height")
    return merged


def is_ready(item: dict | None) -> bool:
    """Nothing is left to look up: a photo's file is known (a video never
    needs more than its page)."""
    return bool(item) and (item["type"] == "video" or bool(item.get("src")))


# ── Who may see it ────────────────────────────────────────────────────────────

def _story_labels(story) -> list[bool]:
    """A story's audience labels: True for each that says "everyone".

    Facebook shows one globe icon for "Public" and "Public group" alike, and
    other icons (friends, a lock, a private group) for everything else.
    """
    sections = _dig(story, "comet_sections")
    entries = _list(_dig(sections, "metadata")) + _list(
        _dig(sections, "context_layout", "story", "comet_sections", "metadata")
    )
    scopes = [_dig(entry, "story", "privacy_scope") for entry in entries]
    return [_dig(scope, "icon_image", "name") == "everyone" for scope in scopes if scope]


def _is_public(labels: list[bool]) -> bool:
    """Only when Facebook says so: no label at all counts as "not public"."""
    return bool(labels) and all(labels)


# ── Posts ─────────────────────────────────────────────────────────────────────

@dataclass
class Post:
    id: str | None
    url: str
    author: str
    time: int | None
    text: str
    media_set: str | None
    # How many photos and videos Facebook says the post has.
    count: int
    # Those the page shows: at most the first five.
    items: list[dict]
    # A shared post without media of its own: these are the original's.
    shared: bool
    # This is the post that was asked for, not merely the first on the page.
    certain: bool
    public: bool


@dataclass
class _Attachments:
    items: dict[str, dict] = field(default_factory=dict)
    media_set: str | None = None
    count: int = 0

    def add(self, node) -> None:
        item = to_item(node)
        if item:
            self.items[item["id"]] = merge_items(self.items.get(item["id"]), item)


def _is_story(node) -> bool:
    return isinstance(node, dict) and (node.get("__typename") == "Story" or bool(node.get("comet_sections")))


def _story_text(story) -> str:
    content = _dig(story, "comet_sections", "content", "story")
    for path in (("message", "text"), ("comet_sections", "message", "story", "message", "text")):
        text = _text(_dig(story, *path)) or _text(_dig(content, *path))
        if text:
            return text
    return ""


def _read_attachments(attachments: list, found: _Attachments | None = None, depth: int = 0) -> _Attachments:
    """Everything a story's attachments hold, in the order shown."""
    found = found or _Attachments()
    for attachment in attachments:
        if not isinstance(attachment, dict):
            continue
        # A shared memory keeps its photos one level deeper.
        memory = _dig(
            attachment, "throwbackStyles", "attachment_target_renderer", "attachment", "target", "attachments",
        )
        if memory and depth < 2:
            _read_attachments(_list(memory), found, depth + 1)
        blocks = (
            _dig(attachment, "styles", "attachment"),
            _dig(attachment, "style_type_renderer", "attachment"),
            attachment,
        )
        for block in blocks:
            if not isinstance(block, dict):
                continue
            token = block.get("mediaset_token")
            if found.media_set is None and isinstance(token, str):
                found.media_set = token
            groups = [
                (key, value) for key, value in block.items()
                if key.endswith("subattachments") and isinstance(_dig(value, "nodes"), list)
            ]
            # `all_subattachments` first: the others are layouts showing only
            # some of them.
            groups.sort(key=lambda group: group[0] != "all_subattachments")
            for _key, group in groups:
                found.count = max(found.count, _number(group.get("count")) or 0)
                for node in group["nodes"]:
                    found.add(_dig(node, "media"))
            found.add(block.get("media"))
    return found


def _stories(page: Page) -> list[dict]:
    """The posts a page is about. It also lists other recent posts of the same
    author; those sit elsewhere in the data and must never be mixed in."""
    found = []
    for data in page.data:
        found += [data.get("node_v2"), data.get("node"), *_list(data.get("nodes"))]
    return [story for story in found if _is_story(story)]


def parse_post(page: Page, post_id: str | None = None) -> Post | None:
    """The post a permalink page is about, or None."""
    stories = _stories(page)
    if not stories:
        return None

    def is_asked(story: dict) -> bool:
        if not post_id:
            return False
        return str(story.get("post_id") or "") == post_id or post_id in str(story.get("permalink_url") or "")

    story = next(filter(is_asked, stories), stories[0])
    # A "pfbid" is a changing name for a post: the page can use another one
    # than the link did. Then the page's own subject is the post.
    subject = next((data["node_v2"] for data in page.data if _is_story(data.get("node_v2"))), None)
    certain = is_asked(story) or ((post_id or "").startswith("pfbid") and story is subject)
    content = _dig(story, "comet_sections", "content", "story")
    attachments = [story.get("attachments"), _dig(content, "attachments")]
    labels = _story_labels(story)

    shared = False
    found = _read_attachments(_list(attachments[0]) + _list(attachments[1]))
    if not found.items:
        # Reels keep their video deeper inside the attachment.
        for node in objects(attachments):
            if _has_video_files(node):
                media_id = node.get("id") or _dig(node, "videoDeliveryLegacyFields", "id")
                found.add({**node, "__typename": "Video", "id": media_id})
    if not found.items:
        # Nothing of its own: a shared post, whose media sit in the original.
        first = story.get("attached_story")
        for node in objects([first, content]):
            original = node if node is first else node.get("attached_story")
            if not isinstance(original, dict):
                continue
            inside = _read_attachments(
                _list(original.get("attachments"))
                + _list(_dig(original, "comet_sections", "content", "story", "attachments"))
            )
            if inside.items:
                found, shared = inside, True
                labels += _story_labels(original) or [False]
                break

    actor = next(iter(_list(story.get("actors"))), None)
    link = story.get("permalink_url")
    return Post(
        id=str(story["post_id"]) if story.get("post_id") else None,
        url=link if isinstance(link, str) else page.url,
        author=_text(_dig(actor, "name")),
        time=_number(story.get("creation_time")),
        text=_story_text(story),
        media_set=found.media_set,
        count=max(found.count, len(found.items)),
        items=list(found.items.values()),
        shared=shared,
        certain=certain,
        public=_is_public(labels),
    )


# ── The photo viewer ──────────────────────────────────────────────────────────

@dataclass
class Viewer:
    """One photo's own page.

    `next` and `prev` stay inside the set the page was opened with: an id, END,
    or None when the page does not say. The photo's `default_mediaset` also has
    neighbours, but those of its *album*: following them leads out of the post.
    """

    item: dict | None
    next: str | None
    prev: str | None
    author: str
    time: int | None
    text: str
    post_url: str | None
    post_id: str | None
    public: bool


def _edge_node(connection) -> dict | None:
    return _dig(next(iter(_list(_dig(connection, "edges"))), None), "node")


def _node_id(node) -> str:
    return str(_dig(node, "id") or END)


def parse_viewer(page: Page, photo_id: str | None) -> Viewer | None:
    current = media_set = following = previous = None
    for data in page.data:
        media = data.get("currMedia") or _edge_node(_dig(data, "mediaset", "currMedia"))
        if isinstance(media, dict) and current is None:
            if not photo_id or not photo_id.isdigit() or str(media.get("id")) == photo_id:
                current, media_set = media, data.get("mediaset")
        if "nextMediaAfterNodeId" in data:
            following = _node_id(data["nextMediaAfterNodeId"])
        if "prevMediaBeforeNodeId" in data:
            previous = _node_id(data["prevMediaBeforeNodeId"])
    if current is None:
        return None
    if not following and _dig(media_set, "nextMedia"):
        following = _node_id(_edge_node(media_set["nextMedia"]))
    if not previous and _dig(media_set, "prevMedia"):
        previous = _node_id(_edge_node(media_set["prevMedia"]))

    # The caption, the owner's name and the audience come in blocks of their own.
    own = [data for data in page.data if str(data.get("id") or "") == str(current.get("id"))]
    about = next((data for data in own if data.get("__isMedia")), None)
    story = current.get("container_story") or current.get("creation_story")
    labels = _story_labels(current.get("container_story")) + _story_labels(current.get("creation_story"))
    states = [_dig(data, "privacy_scope", "selected_option", "privacy_row_input", "base_state") for data in own]
    labels += [state == "EVERYONE" for state in states if state]
    actor = next(iter(_list(_dig(story, "actors"))), None)
    link = _dig(story, "url")
    return Viewer(
        item=to_item(current, viewer=True),
        next=following,
        prev=previous,
        author=next(filter(None, (
            _text(_dig(source, "name")) for source in (_dig(current, "owner"), _dig(about, "owner"), actor)
        )), ""),
        time=_number(current.get("created_time")),
        text=_text(_dig(about, "message", "text")),
        post_url=link if isinstance(link, str) else None,
        post_id=str(story["post_id"]) if _dig(story, "post_id") else None,
        public=_is_public(labels),
    )


def photo_origin(page: Page, photo_id: str) -> tuple[str, str] | None:
    """(post id, owner id) of a photo whose page came without the photo.

    For some photos Facebook leaves the viewer out of the page every time,
    while the post they belong to opens normally.
    """
    for data in page.data:
        if str(data.get("id") or "") == photo_id:
            post_id = _dig(data, "container_story", "post_id")
            owner_id = _dig(data, "owner", "id")
            if post_id and owner_id:
                return str(post_id), str(owner_id)
    return None


# ── Listings and videos ───────────────────────────────────────────────────────

@dataclass
class Listing:
    """A page listing a set. Its photos are small, and `more` means it shows
    only the first ones."""

    title: str
    author: str
    items: list[dict]
    more: bool
    # How many Facebook says the set has. For an album that can include photos
    # this visitor is not shown.
    count: int | None


def parse_listing(page: Page) -> Listing | None:
    found = title = author = count = None
    for data in page.data:
        for node in objects(data):
            # A post's set lists `media`, an album `grid_media`; an album's
            # name, owner and size come in blocks of their own.
            for name in ("media", "grid_media"):
                connection = node.get(name)
                if found is None:
                    edges = _list(_dig(connection, "edges"))
                    items = [item for item in (to_item(_dig(edge, "node")) for edge in edges) if item]
                    if items:
                        found = (items, _dig(connection, "page_info", "has_next_page") is True)
                        title = title or _text(_dig(node, "title", "text"))
            if node.get("__isMediaSet"):
                title = title or _text(_dig(node, "title", "text"))
                count = count or _number(_dig(node, "media", "count"))
                contributor = next(iter(_list(node.get("contributors"))), None)
                author = author or _text(_dig(contributor, "name"))
    if found is None:
        return None
    items, more = found
    return Listing(title=title or "", author=author or "", items=items, more=more, count=count)


def find_video(page: Page, video_id: str | None = None) -> dict | None:
    """The video a page is about, or None. Video pages also carry the next
    suggested ones, so the wanted id decides; without an id it is the first."""
    for data in page.data:
        for node in objects(data):
            if not _has_video_files(node):
                continue
            media_id = node.get("id") or _dig(node, "videoDeliveryLegacyFields", "id")
            if video_id and str(media_id) != video_id:
                continue
            item = to_item({**node, "__typename": "Video", "id": media_id})
            if item:
                return item
    return None
