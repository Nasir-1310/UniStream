"""POST /photos and /photos/saved, and the admin's check of a photo link."""

import asyncio
import functools
import json
import logging
import os
import unittest
from unittest.mock import patch

import httpx
import yt_dlp

import facebook_photos
import security
import storage
from analysis_gate import AnalysisGate
from routers import photos as photos_router
from tests.fake_facebook import SITE, FakeFacebook, photo_file
from tests.test_api import SESSION_EXPIRED, UNSUPPORTED, ApiTestCase, bearer


class PhotosApiTestCase(ApiTestCase):
    def setUp(self):
        super().setUp()
        facebook_photos.clear_cache()
        self.addCleanup(facebook_photos.clear_cache)
        self.facebook = FakeFacebook()
        self.post = self.facebook.add_post("2000", 16, author="FIFA", text="When brothers\nplay")
        client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(self.facebook))
        for patcher in (
            patch.object(facebook_photos.httpx, "AsyncClient", client),
            patch.object(facebook_photos.link_resolver, "session_cookies", lambda _url: None),
            patch.multiple(facebook_photos, _PAUSE_SECONDS=0, _RETRY_SECONDS=0, _HOLLOW_SECONDS=0),
            patch.object(photos_router, "_POSTS", AnalysisGate(slots=3, max_waiting=30, busy_message=photos_router.BUSY_MESSAGE)),
            patch.object(photos_router, "_ALBUMS", AnalysisGate(slots=2, max_waiting=6, busy_message=photos_router.BUSY_MESSAGE)),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.user, self.token, _password = self.active_user()

    def find(self, url, token=None, **body):
        return self.client.post("/photos", json={"url": url, **body}, headers=bearer(token or self.token))

    def lines(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["content-type"], "application/x-ndjson")
        return [json.loads(line) for line in response.text.splitlines() if line.strip()]

    def save(self, **body):
        body = {"url": self.post.url, "count": 16, "format": "zip", **body}
        return self.client.post("/photos/saved", json=body, headers=bearer(self.token))


class FindPhotosTests(PhotosApiTestCase):
    def test_progress_and_then_the_photos(self):
        response = self.find(self.post.url)
        lines = self.lines(response)
        self.assertEqual(lines[0], {"status": "collecting", "found": 0, "ready": 0, "expected": None})
        self.assertIn({"status": "collecting", "found": 16, "ready": 16, "expected": 16}, lines)
        self.assertEqual(lines[-1]["status"], "complete")
        result = lines[-1]["result"]
        self.assertEqual([item["src"] for item in result["items"]], [photo_file(i.id) for i in self.post.items])
        self.assertEqual((result["kind"], result["complete"], result["source"]["author"]), ("gallery", True, "FIFA"))
        self.assertEqual(response.headers["x-accel-buffering"], "no")
        self.assertIn("no-store", response.headers["cache-control"])
        # Proxies that hold back small answers get their fill at once.
        self.assertGreaterEqual(len(response.text.split("\n", 1)[0]), 2048)
        # Looking is free.
        self.assertEqual(storage.get_user_by_id(self.user)["downloads_today"] or 0, 0)
        self.assertEqual(self.logs(), [])

    def test_a_video_is_handed_on(self):
        video = self.facebook.add_post("3000", [{"type": "video"}])
        self.assertEqual(self.lines(self.find(video.url))[-1], {
            "status": "complete", "result": {"kind": "video", "url": f"{SITE}/author/videos/3000001/"},
        })

    def test_problems_arrive_in_words_with_a_code(self):
        self.assertEqual(self.lines(self.find(f"{SITE}/x/posts/99999"))[-1], {
            "status": "error", "code": "private", "error": facebook_photos.MESSAGES["private"],
        })

    def test_who_may_ask_and_for_what(self):
        for headers in ({}, bearer("nonsense")):
            response = self.client.post("/photos", json={"url": self.post.url}, headers=headers)
            self.assertEqual((response.status_code, response.json()["detail"]), (401, SESSION_EXPIRED))
        for url in ("https://example.com/photo/?fbid=11111", "https://facebook.com.evil.test/photo/?fbid=11111",
                    "http://127.0.0.1:8000/admin"):
            response = self.find(url)
            self.assertEqual((response.status_code, response.json()["detail"]), (400, UNSUPPORTED))
        self.assertEqual(self.find(self.post.url, limit=5).status_code, 422)
        self.assertEqual(self.find("x").status_code, 422)
        self.admin("POST", f"/admin/users/{self.user}/status", json={"status": "blocked"})
        self.assertEqual(self.find(self.post.url).status_code, 403)
        self.assertEqual(self.facebook.requests, [])

    def test_photos_do_not_count_but_downloads_turned_off_means_photos_too(self):
        today = {"downloads_today": 4, "usage_date": security.local_today().isoformat()}
        storage.update_user(self.user, today)
        self.assertEqual(self.lines(self.find(self.post.url))[-1]["status"], "complete")
        self.assertEqual(self.save().status_code, 200)
        self.assertEqual(storage.get_user_by_id(self.user)["downloads_today"], 4)

        for turn_off in (
            lambda: self.admin("PATCH", f"/admin/users/{self.user}", json={"daily_limit": 0}),
            lambda: (self.admin("PATCH", f"/admin/users/{self.user}", json={"daily_limit": None}),
                     self.admin("PUT", "/admin/settings", json={"default_daily_limit": 0})),
        ):
            turn_off()
            requests = len(self.facebook.requests)
            response = self.find(self.post.url)
            self.assertEqual(response.status_code, 429)
            self.assertIn("turned off for your account", response.json()["detail"])
            self.assertEqual(len(self.facebook.requests), requests)

    def test_lookups_are_limited_and_albums_more_so(self):
        with patch.object(photos_router, "PHOTOS_PER_USER", (4, 3600)), \
                patch.object(photos_router, "ALBUMS_PER_USER", (2, 3600)):
            album = f"{SITE}/media/set/?set=a.900"
            self.assertEqual(self.find(album).status_code, 200)
            self.assertEqual(self.find(f"{SITE}/photo/?fbid=2000001", whole_album=True).status_code, 200)
            self.assertEqual(self.find(album).status_code, 429)
            self.assertEqual(self.find(self.post.url).status_code, 200)
            response = self.find(self.post.url)
            self.assertEqual(response.status_code, 429)
            self.assertRegex(response.json()["detail"], r"^Too many requests, try again in \d+ minutes\.$")
            self.assertIn("retry-after", response.headers)

    def test_unexpected_errors_stay_in_the_log(self):
        with patch.object(facebook_photos, "collect", side_effect=RuntimeError("secret detail")), \
                self.assertLogs(photos_router.logger, logging.ERROR):
            response = self.find(self.post.url)
        self.assertNotIn("secret", response.text)
        self.assertEqual(self.lines(response)[-1], {
            "status": "error", "code": "internal",
            "error": "Something went wrong on our side. Please try again in a moment.",
        })


class WaitingTests(PhotosApiTestCase):
    """The lookup stream itself, driven by hand."""

    def test_a_full_line_is_told_to_come_back(self):
        async def scenario():
            gate = AnalysisGate(slots=1, max_waiting=0, busy_message=photos_router.BUSY_MESSAGE)
            transport = httpx.ASGITransport(app=self.client.app)
            with patch.object(photos_router, "_POSTS", gate):
                async with real_client(transport=transport, base_url="http://test") as client, gate.turn():
                    return await client.post("/photos", json={"url": self.post.url}, headers=bearer(self.token))

        real_client = facebook_photos.httpx.AsyncClient.func
        response = asyncio.run(scenario())
        self.assertEqual((response.status_code, response.json()["detail"]), (
            429, "Lots of people are getting photos right now. Please try again in 1 minute.",
        ))

    def test_waiting_and_silence_are_reported(self):
        async def scenario():
            gate, release = AnalysisGate(slots=1, max_waiting=5), asyncio.Event()

            async def collect(_url, *, whole_album, on_progress):
                on_progress({"found": 3, "ready": 1, "expected": 9})
                await release.wait()
                return {"kind": "gallery"}

            with patch.object(facebook_photos, "collect", collect), \
                    patch.object(photos_router, "HEARTBEAT_SECONDS", 0.02):
                async with gate.turn():
                    stream = photos_router._look_up(self.post.url, False, gate)
                    seen = [json.loads(await anext(stream)) for _ in range(2)]
                while seen[-3:] != [working] * 3:
                    seen.append(json.loads(await anext(stream)))
                release.set()
                seen += [json.loads(line) async for line in stream]
            return seen

        # Each is said again and again, so that no proxy takes the silence for
        # the end. How often depends on how fast this computer is.
        working = {"status": "collecting", "found": 3, "ready": 1, "expected": 9}
        seen = asyncio.run(asyncio.wait_for(scenario(), 20))
        self.assertEqual(seen[:2], [{"status": "queued"}] * 2)
        self.assertEqual([line for i, line in enumerate(seen) if i == 0 or line != seen[i - 1]], [
            {"status": "queued"},
            {"status": "collecting", "found": 0, "ready": 0, "expected": None},
            working,
            {"status": "complete", "result": {"kind": "gallery"}},
        ])

    def test_when_the_visitor_leaves_facebook_is_left_alone(self):
        async def scenario():
            gate, stopped = AnalysisGate(slots=1, max_waiting=5), asyncio.Event()

            async def collect(_url, *, whole_album, on_progress):
                try:
                    await asyncio.sleep(60)
                finally:
                    stopped.set()

            with patch.object(facebook_photos, "collect", collect):
                stream = photos_router._look_up(self.post.url, False, gate)
                await anext(stream)
                await anext(stream)
                await stream.aclose()
                await asyncio.wait_for(stopped.wait(), 5)
                await asyncio.sleep(0)
            return gate.is_taken

        self.assertFalse(asyncio.run(scenario()))


class SavedPhotosTests(PhotosApiTestCase):
    def test_saved_photos_are_in_the_audit_log(self):
        self.lines(self.find(self.post.url))
        for body, quality in (
            ({"format": "zip", "size": 5_000_000}, "16 photos (ZIP)"),
            ({"format": "pdf"}, "16 photos (PDF)"),
            ({"format": "files", "count": 2}, "2 photos"),
            ({"format": "photo", "count": 1}, "Photo"),
        ):
            with self.subTest(quality=quality):
                response = self.save(**body)
                self.assertEqual((response.status_code, response.json()), (200, {"balance": None}))
                row = self.logs()[0]
                self.assertEqual((row["quality"], row["file_size"]), (quality, body.get("size")))
                self.assertEqual((row["title"], row["platform"], row["url"], row["identifier"]),
                                 ("When brothers", "Facebook", self.post.url, "rahim@example.com"))
        user = storage.get_user_by_id(self.user)
        self.assertEqual((user["downloads_today"] or 0, user["total_downloads"] or 0), (0, 0))

    def test_an_albums_name_or_the_author_is_the_title(self):
        album = f"{SITE}/media/set/?set=a.900"
        self.lines(self.find(album))
        self.assertEqual(self.save(url=album).status_code, 200)
        self.assertEqual(self.logs()[0]["title"], "Timeline photos")
        silent = self.facebook.add_post("3000", 2, author="FIFA", text="")
        self.lines(self.find(silent.url))
        self.save(url=silent.url)
        self.assertEqual(self.logs()[0]["title"], "FIFA")

    def test_nothing_is_taken_on_trust(self):
        self.assertEqual(self.save(title="My own title").status_code, 422)
        for body in ({"count": -1}, {"count": 101}, {"format": "exe"}, {"size": -1}, {"url": "x"}):
            with self.subTest(body=body):
                self.assertEqual(self.save(**body).status_code, 422)
        self.assertEqual(self.save(url="https://example.com/some/page").status_code, 400)
        self.assertEqual(self.save(url="https://www.youtube.com/watch?v=abc").status_code, 400)
        self.assertEqual(self.client.post("/photos/saved", json={}).status_code, 401)
        # Nothing got saved: nothing to write down.
        self.assertEqual(self.save(count=0).status_code, 200)
        self.assertEqual(self.logs(), [])
        # A lookup this server no longer remembers (it was restarted, say).
        self.assertEqual(self.save().status_code, 200)
        self.assertEqual(self.logs()[0]["title"], "")
        with patch.object(photos_router, "SAVES_PER_USER", (1, 3600)):
            self.assertEqual(self.save().status_code, 429)


class AdminCheckTests(PhotosApiTestCase):
    def check(self, url):
        with patch.dict(os.environ, {"FACEBOOK_COOKIES_BASE64": "", "INSTAGRAM_COOKIES_BASE64": ""}):
            response = self.admin("GET", "/admin/youtube-check", params={"url": url})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_a_photo_link_goes_through_the_photo_reader(self):
        self.lines(self.find(self.post.url))
        report = self.check(self.post.url)["clients"]["facebook — no cookies configured"]["photos"]
        self.assertEqual((report["photos"], report["videos"], report["expected"], report["ended"]), (16, 0, 16, "complete"))
        # Asked anew, not answered from memory.
        self.assertEqual(report["notes"], [
            "200 /author/posts/pfbid02000 CometSinglePostRoute, 2 blocks", "200 /media/set/ CometPhotoAlbumRoute, 1 blocks",
        ])
        self.facebook.status = 429
        report = self.check(self.post.url)["clients"]["facebook — no cookies configured"]["photos"]
        self.assertEqual((report["error"], report["message_shown_to_users"]),
                         ("blocked", facebook_photos.MESSAGES["blocked"]))

    def test_a_post_with_a_video_goes_on_to_yt_dlp(self):
        asked = []

        class FakeYoutubeDL:
            def __init__(self, _options):
                pass

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def extract_info(self, url, download):
                asked.append(url)
                return {"formats": [{"format_id": "v", "height": 720, "vcodec": "avc1", "acodec": "mp4a"}]}

        video = self.facebook.add_post("3000", [{"type": "video"}])
        with patch.object(yt_dlp, "YoutubeDL", FakeYoutubeDL):
            body = self.check(video.url)
        self.assertEqual(asked, [f"{SITE}/author/videos/3000001/"])
        self.assertEqual(body["resolved_url"], asked[0])
        self.assertEqual(body["clients"]["facebook — no cookies configured"]["facebook"]["heights"], [720])


if __name__ == "__main__":
    unittest.main()
