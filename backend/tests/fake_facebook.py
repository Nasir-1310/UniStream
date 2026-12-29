"""A small Facebook for the tests: pages in the shape the real site used in
December 2026, with invented content.

It also has the real site's traps: every photo's `default_mediaset` leads into
the whole album, post pages list other recent posts, a post page can arrive
without its post, some photos have no viewer, and "hidden" looks the same as
"never existed".
"""

import json
import re
from dataclasses import dataclass, field
from urllib.parse import parse_qs, quote, urlsplit

import httpx

SITE = "https://www.facebook.com"
FILES = "https://scontent.test.fbcdn.net"


def photo_file(photo_id: str, wanted: str = "s1080x1350") -> str:
    """A picture's address: the largest size there is, and the wanted one."""
    return f"{FILES}/v/t39/{photo_id}_1_n.png?stp=dst-jpg_tt6&cstp=mx1080x1350&ctp={wanted}&oh=x&oe=y"


def video_file(video_id: str) -> str:
    return f"https://video.test.fbcdn.net/o1/v/{video_id}-hd.mp4?oh=x"


@dataclass
class Media:
    id: str
    post: str
    album: str
    type: str = "photo"
    # A video whose post does not carry its files.
    inline: bool = True


@dataclass
class FakePost:
    id: str
    items: list[Media]
    author: str = "Test Page"
    text: str = "Hello"
    time: int = 1_798_380_026
    album: str = "900"
    # "everyone", or what only friends (here: the session) can see.
    audience: str = "everyone"
    # Public, but Facebook wants strangers to sign in first.
    walled: bool = False
    shared: str | None = None
    token: str = ""

    @property
    def url(self) -> str:
        return f"{SITE}/author/posts/pfbid0{self.id}"


@dataclass
class FakeAlbum:
    title: str = "Timeline photos"
    items: list[Media] = field(default_factory=list)


def _script(value) -> str:
    text = json.dumps(value, separators=(",", ":")).replace("<", "\\u003C")
    return f'<script type="application/json"  data-content-len="1" data-sjs>{text}</script>'


def _embed(data: dict) -> dict:
    result = {"__bbox": {"complete": True, "result": {"data": data, "extensions": {}}}}
    return {"require": [["ScheduledServerJS", "handle", None, [{"__bbox": {"require": [
        ["RelayPrefetchedStreamCache", "next", [], ["adp_test", result]],
    ]}}]]]}


def page_html(data: list[dict], *, route: str = "CometSinglePostRoute", title: str = "Facebook",
              token: str | None = None, user: str = "0") -> str:
    head = {"require": [["CometRoute", "x", [], [{
        "canonicalRouteName": f"comet.fbweb.{route}",
        "expectedPreloaders": [{"variables": {"mediasetToken": token} if token else {}}],
        "USER": {"USER_ID": user},
    }]]]}
    blocks = "\n".join(_script(_embed(entry)) for entry in data)
    return (
        f"<!DOCTYPE html><html><head><title>{title}</title></head><body>\n"
        f'<script>requireLazy(["X"],function(){{}});</script>\n{_script(head)}\n{blocks}</body></html>'
    )


def _privacy(audience: str) -> dict:
    return {"story": {"privacy_scope": {"icon_image": {"name": audience}, "description": "x"}}}


class FakeFacebook:
    def __init__(self):
        self.posts: dict[str, FakePost] = {}
        self.albums: dict[str, FakeAlbum] = {}
        self.media: dict[str, Media] = {}
        self.shares: dict[str, tuple[str, bool]] = {}
        # What was asked for: pages of Facebook, and files of its file server.
        self.requests: list[str] = []
        self.file_requests: list[httpx.Request] = []
        self.signed_in = False
        # The next few post pages arrive without the post.
        self.hollow = 0
        # After this many pages, answers like Facebook does when it wants a break.
        self.block_after = float("inf")
        # Answers every page with this status instead.
        self.status: int | None = None
        # Photos that no longer open, and those whose page never shows them.
        self.removed: set[str] = set()
        self.without_viewer: set[str] = set()
        self.listings = True
        # Strangers may see posts and sets, but not a photo's own page: how
        # Facebook treats some servers.
        self.photos_walled = False
        # The file server gives any size up to the largest.
        self.enlarges = True

    # ── Content ───────────────────────────────────────────────────────────────

    def add_post(self, post_id: str, media, **details) -> FakePost:
        """media: how many photos, or a list of {"type", "inline"}."""
        entries = [{} for _ in range(media)] if isinstance(media, int) else media
        album = details.get("album", "900")
        items = [
            Media(id=f"{post_id}{number:03}", post=post_id, album=album, **entry)
            for number, entry in enumerate(entries, 1)
        ]
        post = FakePost(id=post_id, items=items, **{"token": f"pcb.{post_id}", **details})
        self.posts[post_id] = post
        for item in items:
            self.media[item.id] = item
            if item.type == "photo":
                self.albums.setdefault(album, FakeAlbum()).items.append(item)
        return post

    def add_album(self, album_id: str, posts: int, photos: int = 3, **details) -> list[str]:
        """An album filled by several posts; returns its photo ids in order."""
        for number in range(1, posts + 1):
            self.add_post(f"{album_id}{number:02}", photos, album=album_id, **details)
        return [item.id for item in self.albums[album_id].items]

    # ── Answers ───────────────────────────────────────────────────────────────

    def __call__(self, request: httpx.Request) -> httpx.Response:
        """For httpx.MockTransport."""
        host = request.url.host
        if host.endswith(".fbcdn.net"):
            self.file_requests.append(request)
            return httpx.Response(200 if self.enlarges else 403, headers={"content-type": "image/jpeg"})
        assert host == "www.facebook.com", f"asked {host}"
        self.requests.append(request.url.raw_path.decode())
        self.signed_in = "c_user=" in request.headers.get("cookie", "")
        if self.status is not None:
            return httpx.Response(self.status, text="Sorry, something went wrong.")
        answer = self._route(str(request.url))
        if isinstance(answer, str):
            return httpx.Response(200, html=answer)
        return answer

    def _error(self) -> str:
        return page_html([], route="CometErrorRoute")

    def _html(self, data, **options) -> str:
        return page_html(data, user="77" if self.signed_in else "0", **options)

    def _may_see(self, post: FakePost) -> bool:
        return self.signed_in or (post.audience == "everyone" and not post.walled)

    def _route(self, address: str):
        parts = urlsplit(address)
        query = {key: values[0] for key, values in parse_qs(parts.query).items()}
        if parts.path in self.shares:
            to, by_script = self.shares[parts.path]
            if by_script:
                escaped = to.replace("/", "\\/")
                return f'<html><body><script>window.location.replace("{escaped}");</script></body></html>'
            return httpx.Response(302, headers={"location": to})
        if len(self.requests) > self.block_after:
            return self._error()
        path = [part for part in parts.path.split("/") if part]
        first = path[0] if path else ""

        if first == "login":
            return self._html([], route="CometLoginRoute")
        if first in ("photo", "photo.php") and self.photos_walled and not self.signed_in:
            return httpx.Response(302, headers={"location": f"{SITE}/login/?next={quote(address, safe='')}"})
        if first in ("photo", "photo.php"):
            return self._viewer(query.get("fbid", ""), query.get("set"))
        if first == "media":
            return self._listing(query.get("set", ""))
        if first == "watch":
            return self._video(query.get("v", ""))
        if len(path) == 1 and first != "permalink.php":
            # A profile. Its timeline is full of posts, none of which was asked for.
            timeline = [self.story(post) for post in self.posts.values() if not post.shared]
            return self._html(
                [{"node": story} for story in timeline], route="CometProfilePlusLoggedOutRoute",
            )
        ref = query.get("story_fbid", "") if first == "permalink.php" else path[-1] if path else ""
        post = next((post for post in self.posts.values() if ref in (post.id, f"pfbid0{post.id}")), None)
        if post is None or not self._may_see(post):
            if post is not None and post.walled:
                return httpx.Response(302, headers={"location": f"{SITE}/login/?next={quote(address, safe='')}"})
            return self._error()
        if self.hollow > 0:
            self.hollow -= 1
            return self._html([{"login_data": {}}])
        others = [other for other in self.posts.values() if other is not post and not other.shared]
        return self._html(
            [
                {"profile_logged_out_permalink_cards": [{"recent_posts": [self.story(other) for other in others]}]},
                {"node_v2": self.story(post)},
            ],
            title=f"{post.author} - Post",
        )

    @staticmethod
    def _node(item: Media) -> dict:
        return {
            "__typename": "Video" if item.type == "video" else "Photo", "__isMedia": "Photo", "id": item.id,
            "is_playable": item.type == "video", "owner": {"__typename": "User", "id": "100"},
        }

    def _video_node(self, item: Media, with_files: bool) -> dict:
        node = {
            **self._node(item), "playable_duration_in_ms": 65_000, "width": 1080, "height": 1920,
            "permalink_url": f"{SITE}/author/videos/{item.id}/",
            "preferred_thumbnail": {"image": {"uri": photo_file(item.id, "s600x600")}},
        }
        if with_files:
            node["videoDeliveryLegacyFields"] = {"id": item.id, "browser_native_hd_url": video_file(item.id)}
        return node

    def story(self, post: FakePost) -> dict:
        shell = {
            "__typename": "Story", "post_id": post.id, "permalink_url": post.url, "creation_time": post.time,
            "actors": [{"__typename": "User", "name": post.author}],
        }
        labels = {"metadata": [_privacy(post.audience)]}
        if post.shared:
            original = self.story(self.posts[post.shared])
            content = {"message": {"text": post.text}, "attachments": [], "attached_story": original}
            return {**shell, "attachments": [], "comet_sections": {**labels, "content": {"story": content}}}

        if len(post.items) > 1:
            nodes = [
                {"deduplication_key": item.id, "media": self._video_node(item, item.inline)} if item.type == "video"
                else {"deduplication_key": item.id, "media": {
                    **self._node(item),
                    "image": {"uri": photo_file(item.id, "s590x590"), "width": 590, "height": 393},
                    "viewer_image": {"uri": photo_file(item.id), "width": 1080, "height": 1350},
                    "accessibility_caption": f"Photo {item.id}",
                }}
                for item in post.items[:5]
            ]
            block = {"mediaset_token": post.token, "url": post.url,
                     "all_subattachments": {"count": len(post.items), "nodes": nodes}}
        elif post.items:
            [item] = post.items
            block = {"media": self._video_node(item, item.inline) if item.type == "video" else {
                **self._node(item), "viewer_image": {"width": 1080, "height": 1350},
                "photo_image": {"uri": photo_file(item.id, "s640x640"), "width": 590, "height": 738},
            }}
        else:
            block = {"media": {"__typename": "GenericAttachmentMedia", "id": "55",
                               "image": {"uri": photo_file("55", "s500x500")}}}
        attachments = [{"media": None, "styles": {"attachment": block}, "all_subattachments": {"nodes": []}}]
        content = {"message": {"text": post.text}, "attachments": attachments}
        return {**shell, "attachments": attachments, "comet_sections": {**labels, "content": {"story": content}}}

    def _viewer(self, photo_id: str, media_set: str | None):
        item = self.media.get(photo_id)
        post = self.posts[item.post] if item else None
        if item is None or photo_id in self.removed or not self._may_see(post):
            return self._html([{"node": None}], route="CometPhotoRoute", token=media_set)
        token = media_set or f"a.{item.album}"
        options = {"route": "CometPhotoRoute", "token": token}
        origin = {"id": photo_id, "owner": {"id": "100"}, "container_story": {"post_id": post.id}}
        if item.type == "video" or photo_id in self.without_viewer:
            return self._html([{"login_data": {}}, origin], **options)

        def edges(neighbour: Media | None) -> dict:
            return {"edges": [{"node": self._node(neighbour)}] if neighbour else []}

        album = self.albums[item.album].items
        at = album.index(item)
        neighbours = {
            "prevMedia": edges(album[at - 1] if at > 0 else None),
            "nextMedia": edges(album[at + 1] if at + 1 < len(album) else None),
        }
        circle = None
        if re.match(r"(?:pcb|gm)\.", token):
            circle = post.items if post.token.split(".")[1] == token.split(".")[1] else []
        elif token.startswith("pb."):
            circle = album
        current = {
            **self._node(item),
            "container_story": {
                "post_id": post.id, "url": post.url, "actors": [{"__typename": "User", "name": post.author}],
            },
            "created_time": post.time,
            "image": {"uri": photo_file(photo_id), "width": 1080, "height": 1350},
            "accessibility_caption": f"Photo {photo_id}",
            "default_mediaset": {"__typename": "Album", **neighbours, "id": item.album},
        }
        own_set = {"__typename": "Album", **neighbours} if circle is None else {"__typename": "MediaContainerMediaSet"}
        state = "EVERYONE" if post.audience == "everyone" else "FRIENDS"
        data = [
            {"image": {"width": 960, "height": 960}, **origin},
            {"__isMedia": "Photo", "id": photo_id, "message": {"text": post.text},
             "owner": {"__typename": "User", "name": post.author},
             "privacy_scope": {"selected_option": {"privacy_row_input": {"base_state": state}}}},
            {"currMedia": current, "mediaset": {**own_set, "id": "x"}},
        ]
        if circle is not None:
            for key, step in (("nextMediaAfterNodeId", 1), ("prevMediaBeforeNodeId", -1)):
                neighbour = circle[(circle.index(item) + step) % len(circle)] if circle else None
                data.append({key: self._node(neighbour) if neighbour else None})
        return self._html(data, **options)

    def _listing(self, media_set: str):
        kind, _, set_id = media_set.partition(".")
        post = self.posts.get(set_id) if kind in ("pcb", "gm") else None
        album = self.albums.get(set_id.split(".")[0]) if post is None else None
        if not self.listings or not (post or album) or (post and not self._may_see(post)):
            return self._html([{"album": None}], route="CometPhotoAlbumRoute")

        def edges(items: list[Media]) -> list[dict]:
            return [
                {"node": self._video_node(item, False) if item.type == "video" else {
                    **self._node(item), "image": {"uri": photo_file(item.id, "s960x960"), "width": 720, "height": 960},
                }}
                for item in items
            ]

        if post:
            page = {"edges": edges(post.items[:24]), "page_info": {"has_next_page": len(post.items) > 24}}
            title = {"text": f"Photos from {post.author}'s post"}
            return self._html(
                [{"album": {"__typename": "Album", "title": title, "media": page}}], route="CometPhotoAlbumRoute",
            )
        # An album lists eight, and says what it is in a block of its own.
        items = [item for item in album.items if self._may_see(self.posts[item.post])]
        page = {"edges": edges(items[:8]), "page_info": {"has_next_page": len(items) > 8}}
        return self._html([
            {"album": {"__typename": "Album", "grid_media": page}},
            {"album": {"__isMediaSet": "Album", "title": {"text": album.title}, "media": {"count": len(album.items)},
                       "contributors": [{"__typename": "User", "name": "Test Page"}]}},
        ], route="CometProfileLegacyAlbumViewRoute")

    def _video(self, video_id: str):
        item = self.media.get(video_id)
        if item is None or item.type != "video" or not self._may_see(self.posts[item.post]):
            return self._error()
        suggested = self._video_node(Media(id="4040404040", post="", album="", type="video"), True)
        return self._html(
            [{"video": {"id": video_id, "story": {"attachments": [{"media": self._video_node(item, True)}]}}},
             {"viewer": {"feed": {"edges": [{"node": suggested}]}}}],
            route="CometVideoRoute",
        )
