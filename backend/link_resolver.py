"""Turn Facebook/Instagram share links into the video link yt-dlp knows.

The share buttons produce links such as facebook.com/share/v/<code>/,
facebook.com/share/r/<code>/, fb.watch/<code>/ and instagram.com/share/...
yt-dlp has no extractor for them; it relied on its generic extractor
following the redirect, and that extractor is disabled because it would
fetch any URL (SSRF, see yt_dlp_config.ALLOWED_EXTRACTORS). So the redirect
is followed here instead, one hop at a time, and every hop must stay on
Facebook or Instagram.
"""

import html
import logging
import re
import threading
import time
from urllib.parse import parse_qs, urljoin, urlparse

import httpx

import security

logger = logging.getLogger(__name__)

_MAX_HOPS = 6
_TIMEOUT_SECONDS = 8
_CACHE_SECONDS = 3600
_CACHE_MAX = 512

# A page visit, as a browser announces one. Without the Sec-Fetch lines
# Facebook answers posts and share links with HTTP 400 (measured December
# 2026); with them the share link redirects even without a session.
PAGE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
}

# Facebook gives its own link-preview crawler the page metadata (og:url) even
# when it shows browsers from data-centre IPs a login wall instead of a redirect.
_CRAWLER_HEADERS = {
    "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Accept": "text/html,application/xhtml+xml",
}

_PAGE_LINK_RES = (
    re.compile(r'<meta[^>]+property=["\']og:url["\'][^>]+content=["\']([^"\']+)', re.I),
    re.compile(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:url["\']', re.I),
    re.compile(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)', re.I),
    re.compile(r'<meta[^>]+http-equiv=["\']refresh["\'][^>]+content=["\'][^"\']*?url=([^"\'>]+)', re.I),
)

_cache: dict[str, tuple[float, str]] = {}
_lock = threading.Lock()


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().rstrip(".")


def needs_resolution(url: str) -> bool:
    """True for share/short links yt-dlp cannot read directly."""
    platform = security.detect_platform(url)
    if platform not in ("facebook", "instagram"):
        return False
    host = _host(url)
    path = urlparse(url).path or "/"
    if host == "fb.watch" or host.endswith(".fb.watch"):
        return True
    return path.startswith("/share/")


def _login_target(url: str) -> str | None:
    """facebook.com/login/?next=<video link> → the video link, if on-site."""
    parsed = urlparse(url)
    if not parsed.path.startswith(("/login", "/checkpoint")):
        return None
    target = (parse_qs(parsed.query).get("next") or [None])[0]
    if target and security.detect_platform(target) in ("facebook", "instagram"):
        return target
    return None


def _link_in_page(page_url: str, text: str) -> str | None:
    """The video link a share page names in og:url / canonical / refresh."""
    for pattern in _PAGE_LINK_RES:
        match = pattern.search(text[:500_000])
        if not match:
            continue
        candidate = urljoin(page_url, html.unescape(match.group(1)).strip())
        candidate = _login_target(candidate) or candidate
        if (
            security.detect_platform(candidate) in ("facebook", "instagram")
            and not needs_resolution(candidate)
        ):
            return candidate
    return None


def session_cookies(url: str):
    """The configured Facebook/Instagram session for this link, or None.

    From a data-centre IP, Facebook answers an anonymous share link with a
    login wall (or HTTP 400) instead of the redirect to the video; a
    signed-in session gets the redirect. Every hop stays on Facebook or
    Instagram (see _follow), so the cookies never reach another host.
    """
    try:
        from yt_dlp.cookies import YoutubeDLCookieJar  # reads #HttpOnly_ lines
        from yt_dlp_config import social_cookiefile  # local: yt_dlp_config imports this module

        path = social_cookiefile(security.detect_platform(url))
        if not path:
            return None
        jar = YoutubeDLCookieJar(path)
        jar.load()
        return jar
    except Exception as exc:
        logger.warning("Could not load the session cookies for %s: %s", url, exc)
        return None


def _follow(url: str, headers: dict, cookies=None) -> str:
    """Follow on-site redirects (and page metadata) from a share link."""
    current = url
    with httpx.Client(
        follow_redirects=False, timeout=_TIMEOUT_SECONDS, headers=headers, cookies=cookies,
    ) as client:
        for _ in range(_MAX_HOPS):
            response = client.get(current)
            location = response.headers.get("location")
            if 300 <= response.status_code < 400 and location:
                nxt = urljoin(current, location)
                if security.detect_platform(nxt) not in ("facebook", "instagram"):
                    # Never follow a redirect off Facebook/Instagram.
                    break
                current = _login_target(nxt) or nxt
                if not needs_resolution(current):
                    break
                continue
            if response.status_code == 200:
                found = _link_in_page(current, response.text)
                if found:
                    current = found
            break
    return current


def resolve_share_url(url: str) -> str:
    """Return the video link a share link points to, or `url` unchanged.

    Never raises: when the redirect cannot be followed, yt-dlp gets the
    original link and the user sees its "not a video" message.
    """
    if not needs_resolution(url):
        return url

    now = time.monotonic()
    with _lock:
        cached = _cache.get(url)
        if cached and now - cached[0] < _CACHE_SECONDS:
            return cached[1]

    current = url
    # Signed in first (when a session is configured): the dependable route
    # from a data-centre IP. The crawler pass needs no session.
    cookies = session_cookies(url)
    passes = [(PAGE_HEADERS, cookies)] if cookies is not None else []
    passes += [(PAGE_HEADERS, None), (_CRAWLER_HEADERS, None)]
    for headers, pass_cookies in passes:
        try:
            current = _follow(url, headers, pass_cookies)
        except httpx.HTTPError as exc:
            logger.warning("Could not resolve share link %s: %s", url, exc)
            continue
        if current != url and not needs_resolution(current):
            break
    else:
        logger.warning("Share link %s did not lead to a video link", url)

    if current == url or needs_resolution(current):
        return url

    with _lock:
        if len(_cache) >= _CACHE_MAX:
            _cache.clear()
        _cache[url] = (now, current)
    return current


def clear_cache():
    with _lock:
        _cache.clear()
