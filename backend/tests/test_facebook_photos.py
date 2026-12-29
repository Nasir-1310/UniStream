"""Finding the photos of Facebook posts and albums, against a small imitation
of Facebook (fake_facebook.py). Nothing here touches the network."""

import asyncio
import functools
import json
import random
import unittest
from unittest.mock import patch
from urllib.parse import quote

import httpx

import facebook_links
import facebook_pages
import facebook_photos
from facebook_links import classify
from facebook_pages import full_size
from tests.fake_facebook import SITE, FakeFacebook, page_html, photo_file

SESSION = {"c_user": "77", "xs": "secret"}


class LinkTests(unittest.TestCase):
    def assert_target(self, link, kind, **expected):
        target = classify(link)
        found = {key: value for key, value in vars(target).items() if value}
        self.assertEqual(found, {"kind": kind, **expected}, link)

    def test_links_lead_to_what_they_show(self):
        F = SITE
        self.assert_target(f"{F}/fifa/posts/pfbid028gbeHye65jx", "post", id="pfbid028gbeHye65jx",
                           url=f"{F}/fifa/posts/pfbid028gbeHye65jx")
        self.assert_target(f"{F}/page/posts/some-title/10158794541234567/?__cft__[0]=x&comment_id=5", "post",
                           id="10158794541234567", url=f"{F}/page/posts/some-title/10158794541234567")
        self.assert_target("https://m.facebook.com/story.php?story_fbid=pfbid0abc&id=61550", "post",
                           id="pfbid0abc", url=f"{F}/permalink.php?story_fbid=pfbid0abc&id=61550")
        self.assert_target(f"{F}/permalink.php?story_fbid=123456&id=4", "post", id="123456",
                           url=f"{F}/permalink.php?story_fbid=123456&id=4")
        self.assert_target(f"{F}/groups/164828000315060/permalink/764967300301124/", "post",
                           id="764967300301124", url=f"{F}/groups/164828000315060/permalink/764967300301124")
        self.assert_target(f"{F}/groups/mygroup/?multi_permalinks=123456789&x=y", "post", id="123456789",
                           url=f"{F}/groups/mygroup/posts/123456789/")
        self.assert_target(f"{F}/photo/?fbid=1674859178009120&set=pcb.1674859434675761", "set",
                           id="1674859178009120", media_set="pcb.1674859434675761")
        self.assert_target(f"{F}/photo/?fbid=11111&set=gm.22222&idorvanity=33333", "set",
                           id="11111", media_set="gm.22222", group="33333")
        self.assert_target(f"{F}/photo.php?fbid=11111&set=a.22222&type=3", "photo", id="11111", media_set="a.22222")
        self.assert_target(f"{F}/photo.php?fbid=11111&set=pb.100044.-2207520000", "photo",
                           id="11111", media_set="pb.100044.-2207520000")
        self.assert_target("https://web.facebook.com/photo?fbid=11111", "photo", id="11111")
        self.assert_target(f"{F}/someone/photos/a.12345/67890/", "photo", id="67890", media_set="a.12345")
        self.assert_target(f"{F}/someone/photos/pcb.12345/67890/?type=3", "set", id="67890", media_set="pcb.12345")
        self.assert_target(f"{F}/media/set/?set=a.638015145026867&type=3", "album", media_set="a.638015145026867")
        self.assert_target(f"{F}/media/set/?set=pcb.555", "set", media_set="pcb.555")
        self.assert_target(f"{F}/share/p/1AbCdEf/", "share", url=f"{F}/share/p/1AbCdEf/")
        self.assert_target(f"{F}/share/1AbCdEf/", "share", url=f"{F}/share/1AbCdEf/")

    def test_videos_stay_with_yt_dlp(self):
        F = SITE
        for link, address in (
            (f"{F}/watch/?v=647537299265662", f"{F}/watch/?v=647537299265662"),
            (f"{F}/watch/live/?ref=x&v=1823658634322275", f"{F}/watch/?v=1823658634322275"),
            (f"{F}/video.php?v=637842556329505&fref=nf", f"{F}/watch/?v=637842556329505"),
            (f"{F}/cnn/videos/10155529876156509/", f"{F}/cnn/videos/10155529876156509/"),
            (f"{F}/reel/1150636967798684/?s=single_unit", f"{F}/reel/1150636967798684/"),
            (f"{F}/share/v/1E34kKxDkN/", f"{F}/share/v/1E34kKxDkN/"),
            (f"{F}/share/r/1AbCdEf/?mibextid=x", f"{F}/share/r/1AbCdEf/"),
            ("https://fb.watch/abc123/", "https://fb.watch/abc123/"),
        ):
            with self.subTest(link=link):
                target = classify(link)
                self.assertEqual((target.kind, target.url), ("video", address))

    def test_wrapped_links_are_opened(self):
        inner = quote(f"{SITE}/photo/?fbid=11111&set=pcb.22222", safe="")
        self.assert_target(f"{SITE}/login/?next={inner}", "set", id="11111", media_set="pcb.22222")
        self.assert_target(f"https://l.facebook.com/l.php?u={inner}&h=x", "set", id="11111", media_set="pcb.22222")
        video = quote(f"{SITE}/gov.sg/videos/10154383743583686/", safe="")
        self.assertEqual(classify(f"{SITE}/plugins/video.php?href={video}&width=560").id, "10154383743583686")

    def test_nothing_specific_and_look_alike_sites(self):
        for link in (
            f"{SITE}/", f"{SITE}/NASA", f"{SITE}/NASA/photos", f"{SITE}/groups/mygroup/",
            f"{SITE}/stories/123456/UzpfSVND/", f"{SITE}/watch/", "https://example.com/photo/?fbid=11111",
            "https://facebook.com.evil.test/photo/?fbid=11111", "https://notfacebook.com/photo/?fbid=11111",
            "https://www.facebook.com@evil.test/photo/?fbid=11111", "http://127.0.0.1/photo/?fbid=11111",
            f"{SITE}/login/?next=https%3A%2F%2Fevil.test%2Fphoto%2F%3Ffbid%3D11111",
            f"{SITE}/media/set/?set=../../x", "javascript:alert(1)", "",
        ):
            with self.subTest(link=link):
                self.assertEqual(classify(link).kind, "other")

    def test_every_address_is_rebuilt_on_facebook_itself(self):
        target = classify("http://M.Facebook.com:443/a%20b/../posts/x/123456?next=//evil.test#frag")
        self.assertEqual((target.kind, target.url), ("post", f"{SITE}/a%20b/posts/x/123456"))


class PageTests(unittest.TestCase):
    def setUp(self):
        self.facebook = FakeFacebook()
        self.facebook.add_post("1000", 6)
        self.post = self.facebook.add_post("2000", 7, text="Caption")
        self.html = self.facebook._route(self.post.url).encode()

    def test_a_page_reads_the_same_in_any_pieces(self):
        whole = facebook_pages.read_page(self.html, self.post.url)
        rng = random.Random(7)
        for _ in range(20):
            reader, at = facebook_pages.PageReader(self.post.url), 0
            while at < len(self.html):
                step = rng.choice((1, 7, 40, 900, 5000))
                reader.feed(self.html[at:at + step])
                at += step
            self.assertEqual(reader.close(), whole)
        self.assertEqual(whole.route, "comet.fbweb.CometSinglePostRoute")
        self.assertIs(whole.signed_in, False)

    def test_the_asked_post_never_another_one_on_the_page(self):
        page = facebook_pages.read_page(self.html, self.post.url)
        post = facebook_pages.parse_post(page, "pfbid02000")
        self.assertEqual((post.id, post.count, len(post.items)), ("2000", 7, 5))
        self.assertEqual((post.author, post.text, post.public, post.certain), ("Test Page", "Caption", True, True))

    def test_broken_pages_are_simply_empty(self):
        for content in (
            b"", b"<html>", b"\xff\xfe\x00", b'<script type="application/json">{"data":',
            b'<script type="application/json">{"data": nope}</script>',
            b'<script type="application/json">{"data":' + b"[" * 100_000 + b"</script>",
        ):
            page = facebook_pages.read_page(content, SITE)
            self.assertEqual(page.data, [])
            self.assertIsNone(facebook_pages.parse_post(page))
            self.assertIsNone(facebook_pages.parse_viewer(page, "1"))
            self.assertIsNone(facebook_pages.parse_listing(page))

    def test_half_an_emoji_does_not_break_the_answer(self):
        self.facebook.posts["2000"].text = "Nice \ud83d"
        page = facebook_pages.read_page(self.facebook._route(self.post.url).encode(), self.post.url)
        text = facebook_pages.parse_post(page, "2000").text
        self.assertEqual(text, "Nice \ufffd")
        json.dumps(text, ensure_ascii=False).encode()

    def test_only_facebooks_own_file_servers_are_believed(self):
        for uri in ("https://evil.test/x.jpg", "https://fbcdn.net.evil.test/x.jpg", "javascript:alert(1)",
                    'https://a.fbcdn.net/x"onerror=', "http://a.fbcdn.net/x.jpg", None, 5):
            with self.subTest(uri=uri):
                item = facebook_pages.to_item({"__typename": "Photo", "id": "1", "viewer_image": {"uri": uri}})
                self.assertIsNone(item["src"])
                self.assertIsNone(item["thumb"])

    def test_a_small_pictures_address_leads_to_the_full_size(self):
        self.assertEqual(
            full_size(photo_file("5", "s590x590")),
            {"uri": photo_file("5", "s1080x1350"), "width": 1080, "height": 1350},
        )
        base = "https://a.fbcdn.net/v/x.jpg?"
        older = full_size(f"{base}stp=cp6_dst-jpg_tt6&cstp=mx2048x1530&ctp=s960x960&oh=x")
        self.assertEqual(older["uri"], f"{base}stp=cp6_dst-jpg_tt6&cstp=mx2048x1530&ctp=s2048x1530&oh=x")
        for query in (
            "stp=dst-jpg_tt6&ctp=s590x590&oh=x",                              # the largest size is not named
            "stp=dst-jpg_tt6&cstp=mx1080x1350&oh=x",                          # nothing asks for a size
            "stp=c0.10.200.200a_dst-jpg_s200x200_tt6&cstp=mx1080x1350&ctp=s200x200",  # cut
            "stp=dst-jpg_fb50_s200x200_tt6&cstp=mx1080x1350&ctp=s200x200",    # blurred
            "stp=dst-jpg_tt6&cstp=mx1080x1350%26&ctp=s590x590",
        ):
            with self.subTest(query=query):
                self.assertIsNone(full_size(base + query))
        self.assertIsNone(full_size("https://evil.test/x.jpg?stp=dst-jpg_tt6&cstp=mx10x10&ctp=s5x5"))
        self.assertIsNone(full_size(None))


class CollectTests(unittest.TestCase):
    """collect() on the small Facebook. The post of interest, 2000, always
    sits between two others that must never be mixed in."""

    def setUp(self):
        facebook_photos.clear_cache()
        self.addCleanup(facebook_photos.clear_cache)
        self.facebook = FakeFacebook()
        self.session = None
        client = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(self.answer))
        for patcher in (
            patch.object(facebook_photos.httpx, "AsyncClient", client),
            patch.object(facebook_photos.link_resolver, "session_cookies", lambda _url: self.session),
            patch.multiple(facebook_photos, _PAUSE_SECONDS=0, _RETRY_SECONDS=0, _HOLLOW_SECONDS=0),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def answer(self, request):
        return self.facebook(request)

    def world(self, media, **details):
        self.facebook.add_post("1000", 6)
        post = self.facebook.add_post("2000", media, **{"author": "FIFA", "text": "When brothers\nplay", **details})
        self.facebook.add_post("3000", 9)
        self.all = [item.id for item in post.items]
        return post

    def collect(self, link, **options):
        return asyncio.run(facebook_photos.collect(link, **options))

    def assert_problem(self, code, link, **options):
        with self.assertRaises(facebook_photos.PhotoError) as caught:
            self.collect(link, **options)
        self.assertEqual((caught.exception.code, str(caught.exception)), (code, facebook_photos.MESSAGES[code]))

    @staticmethod
    def ids(result):
        return [item["id"] for item in result["items"]]

    # ── Posts ─────────────────────────────────────────────────────────────────

    def test_up_to_five_photos_need_a_single_page(self):
        post = self.world(4)
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual((result["complete"], result["reason"], result["expected"]), (True, "complete", 4))
        self.assertEqual(len(self.facebook.requests), 1)
        self.assertEqual(result["source"], {
            "id": "2000", "url": post.url, "author": "FIFA", "time": 1_798_380_026,
            "text": "When brothers\nplay", "title": "",
        })
        self.assertEqual(result["items"][0], {
            "id": self.all[0], "type": "photo", "src": photo_file(self.all[0]), "width": 1080, "height": 1350,
            "thumb": photo_file(self.all[0], "s590x590"), "alt": f"Photo {self.all[0]}",
        })

    def test_sixteen_photos_need_two_pages(self):
        post, progress = self.world(16), []
        result = self.collect(post.url, on_progress=progress.append)
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual([item["src"] for item in result["items"]], [photo_file(i) for i in self.all])
        self.assertEqual({(item["width"], item["height"]) for item in result["items"]}, {(1080, 1350)})
        self.assertTrue(result["complete"])
        self.assertEqual(self.facebook.requests, [
            "/author/posts/pfbid02000", "/media/set/?set=pcb.2000&type=3",
        ])
        # One look at the file server, headers only.
        self.assertEqual([request.method for request in self.facebook.file_requests], ["HEAD"])
        self.assertEqual(progress[-1], {"found": 16, "ready": 16, "expected": 16})

    def test_without_larger_files_every_photos_own_page_is_opened(self):
        post = self.world(16)
        self.facebook.enlarges = False
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual([item["src"] for item in result["items"]], [photo_file(i) for i in self.all])
        self.assertEqual(len(self.facebook.requests), 2 + 11)

    def test_more_photos_than_a_listing_shows(self):
        post = self.world(34)
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), self.all)
        self.assertTrue(result["complete"])

    def test_without_a_listing_the_neighbours_lead_to_the_rest(self):
        self.facebook.listings = False
        for number, size in enumerate((6, 7, 34)):
            with self.subTest(size=size):
                post = self.facebook.add_post(f"70{number}", size)
                result = self.collect(post.url)
                self.assertEqual(self.ids(result), [item.id for item in post.items])
                self.assertTrue(result["complete"])

    def test_a_photo_of_a_post_brings_the_whole_post(self):
        post = self.world(16)
        result = self.collect(f"{SITE}/photo/?fbid={self.all[6]}&set=pcb.2000")
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual((result["source"]["author"], result["source"]["url"]), ("FIFA", post.url))

    def test_a_group_photo_keeps_its_group_in_every_request(self):
        self.world(8, token="gm.2000")
        self.facebook.enlarges = False
        result = self.collect(f"{SITE}/photo/?fbid={self.all[2]}&set=gm.2000&idorvanity=555")
        self.assertEqual(self.ids(result), self.all)
        photo_pages = [path for path in self.facebook.requests if path.startswith("/photo/")]
        self.assertGreater(len(photo_pages), 1)
        self.assertTrue(all("idorvanity=555" in path for path in photo_pages))

    def test_one_photo_is_that_photo_not_the_album_it_is_stored_in(self):
        post = self.world(1)
        for enlarges, pages in ((True, 1), (False, 2)):
            with self.subTest(enlarges=enlarges):
                facebook_photos.clear_cache()
                self.facebook.requests.clear()
                self.facebook.enlarges = enlarges
                result = self.collect(post.url)
                self.assertEqual(self.ids(result), self.all)
                self.assertEqual(result["items"][0]["src"], photo_file(self.all[0]))
                self.assertEqual((result["complete"], result["has_album"]), (True, False))
                self.assertEqual(len(self.facebook.requests), pages)

    def test_photos_and_videos_of_one_post_come_together(self):
        kinds = ["photo", "video", "photo", "photo", "photo", "photo", "video", "photo"]
        post = self.world([{"type": kind} for kind in kinds])
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual([item["type"] for item in result["items"]], kinds)
        self.assertEqual(result["items"][1], {
            "id": self.all[1], "type": "video", "page": f"{SITE}/author/videos/{self.all[1]}/", "duration": 65,
            "thumb": photo_file(self.all[1], "s600x600"), "alt": "",
        })
        self.assertTrue(result["complete"])

    def test_videos_without_a_photo_page_do_not_cut_the_post_in_half(self):
        kinds = ["photo", "photo", "video", "photo", "photo", "photo", "video", "photo", "photo"]
        post = self.world([{"type": kind, "inline": False} for kind in kinds])
        self.facebook.listings = self.facebook.enlarges = False
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), self.all)
        self.assertEqual([item["type"] for item in result["items"]], kinds)

    def test_a_photo_that_no_longer_opens_is_reported(self):
        post = self.world(16)
        self.facebook.enlarges = False
        self.facebook.removed.add(self.all[9])
        result = self.collect(post.url)
        self.assertEqual(self.ids(result), [i for i in self.all if i != self.all[9]])
        self.assertEqual((result["complete"], result["reason"], result["missing"]), (False, "missing", 1))

    def test_when_facebook_stops_answering_what_was_found_is_kept(self):
        post = self.world(34)
        self.facebook.enlarges = False
        self.facebook.block_after = 12
        result = self.collect(post.url)
        self.assertEqual((result["complete"], result["reason"]), (False, "blocked"))
        self.assertGreaterEqual(len(result["items"]), 10)
        self.assertLess(len(result["items"]), 34)

    def test_a_post_with_a_single_video_goes_to_yt_dlp(self):
        post = self.world([{"type": "video"}])
        self.assertEqual(
            self.collect(post.url), {"kind": "video", "url": f"{SITE}/author/videos/{self.all[0]}/"},
        )
        self.assertEqual(self.collect(f"{SITE}/reel/123456/"), {"kind": "video", "url": f"{SITE}/reel/123456/"})

    def test_a_shared_post_shows_the_originals_photos(self):
        self.world(3)
        share = self.facebook.add_post("4000", 0, shared="2000", author="A Friend")
        result = self.collect(share.url)
        self.assertEqual((self.ids(result), result["source"]["author"]), (self.all, "A Friend"))

    def test_a_photo_page_without_the_photo_is_answered_by_its_post(self):
        self.world(3)
        self.facebook.without_viewer.add(self.all[1])
        single = self.collect(f"{SITE}/photo/?fbid={self.all[1]}&set=a.900")
        self.assertEqual(self.ids(single), [self.all[1]])
        self.assertEqual((single["items"][0]["src"], single["source"]["author"]), (photo_file(self.all[1]), "FIFA"))
        whole = self.collect(f"{SITE}/photo/?fbid={self.all[1]}&set=pcb.2000")
        self.assertEqual((self.ids(whole), whole["source"]["author"]), (self.all, "FIFA"))

    def test_also_a_photo_or_video_the_post_page_does_not_list(self):
        self.world([{}, {}, {}, {}, {}, {}, {}, {"type": "video"}])
        self.facebook.without_viewer.add(self.all[6])
        single = self.collect(f"{SITE}/photo/?fbid={self.all[6]}&set=a.900")
        self.assertEqual((self.ids(single), single["items"][0]["src"]), ([self.all[6]], photo_file(self.all[6])))
        self.assertEqual(single["source"]["author"], "FIFA")
        video = self.collect(f"{SITE}/photo/?fbid={self.all[7]}&set=a.900")
        self.assertEqual(video, {"kind": "video", "url": f"{SITE}/author/videos/{self.all[7]}/"})

    def test_when_single_photos_want_a_sign_in_the_set_they_are_in_is_read(self):
        self.world(16)
        self.facebook.photos_walled = True
        whole = self.collect(f"{SITE}/photo/?fbid={self.all[6]}&set=pcb.2000")
        self.assertEqual((self.ids(whole), whole["complete"]), (self.all, True))
        first = self.facebook.albums["900"].items[1].id
        single = self.collect(f"{SITE}/photo/?fbid={first}&set=a.900")
        self.assertEqual((self.ids(single), single["items"][0]["src"]), ([first], photo_file(first)))
        self.assertEqual((single["complete"], single["has_album"]), (True, True))
        album = self.collect(f"{SITE}/photo/?fbid={first}&set=a.900", whole_album=True)
        self.assertEqual((album["is_album"], album["reason"]), (True, "login"))
        self.assertIn(first, self.ids(album))
        # In no set, or not among the first ones of it.
        self.assert_problem("login", f"{SITE}/photo/?fbid={self.all[6]}")
        self.assert_problem("login", f"{SITE}/photo/?fbid={self.all[15]}&set=a.900")

    def test_then_a_long_post_ends_where_its_listing_does(self):
        post = self.world(34)
        self.facebook.photos_walled = True
        result = self.collect(post.url)
        self.assertEqual((result["complete"], result["reason"], result["expected"]), (False, "login", 34))
        self.assertEqual(self.ids(result), self.all[:24])

    # ── Albums ────────────────────────────────────────────────────────────────

    def test_a_photo_from_an_album_comes_alone_and_offers_the_album(self):
        self.world(3)
        for set_ in ("&set=a.900", ""):
            with self.subTest(set=set_):
                result = self.collect(f"{SITE}/photo/?fbid={self.all[1]}{set_}")
                self.assertEqual(self.ids(result), [self.all[1]])
                self.assertEqual((result["has_album"], result["is_album"]), (True, False))
                self.assertEqual((result["source"]["author"], result["source"]["text"]), ("FIFA", "When brothers\nplay"))

    def test_albums_from_start_to_end(self):
        everything = self.facebook.add_album("900", posts=12)
        listed = self.collect(f"{SITE}/media/set/?set=a.900&type=3")
        self.assertEqual(self.ids(listed), everything)
        self.assertEqual((listed["complete"], listed["is_album"], listed["expected"]), (True, True, 36))
        self.assertEqual((listed["source"]["title"], listed["source"]["author"]), ("Timeline photos", "Test Page"))

        photo = f"{SITE}/photo/?fbid={everything[20]}&set=a.900"
        self.assertEqual(self.ids(self.collect(photo, whole_album=True)), everything)
        self.facebook.listings = False
        facebook_photos.clear_cache()
        walked = self.collect(photo, whole_album=True)
        self.assertEqual((self.ids(walked), walked["complete"]), (everything, True))

        circle = self.collect(f"{SITE}/photo/?fbid={everything[5]}&set=pb.900.-2207520000", whole_album=True)
        self.assertEqual((sorted(self.ids(circle)), circle["complete"]), (sorted(everything), True))

    def test_a_small_album_needs_a_single_page(self):
        everything = self.facebook.add_album("901", posts=2)
        result = self.collect(f"{SITE}/media/set/?set=a.901")
        self.assertEqual((self.ids(result), result["complete"]), (everything, True))
        self.assertEqual(len(self.facebook.requests), 1)

    def test_long_sets_stop_at_the_limit_without_a_hole(self):
        everything = self.facebook.add_album("900", posts=12)
        post = self.facebook.add_post("2000", 34, album="901")
        with patch.object(facebook_photos, "MAX_PHOTOS", 14):
            for link, whole in (
                (f"{SITE}/media/set/?set=a.900", everything),
                (f"{SITE}/photo/?fbid={everything[30]}&set=a.900", everything),
                (post.url, [item.id for item in post.items]),
            ):
                with self.subTest(link=link):
                    progress = []
                    result = self.collect(link, whole_album=True, on_progress=progress.append)
                    self.assertEqual(self.ids(result), whole[:14])
                    self.assertEqual((result["complete"], result["reason"]), (False, "limit"))
                    self.assertEqual(result["expected"], len(whole))
                    # The progress counts towards what will be there at the end.
                    self.assertEqual(progress[-1], {"found": 14, "ready": 14, "expected": 14})

    def test_after_the_time_limit_what_was_found_is_kept(self):
        everything = self.facebook.add_album("900", posts=12)
        clock = [0.0]
        answer = self.facebook

        def slow(request):
            clock[0] += 10
            return answer(request)

        self.facebook = slow
        with patch.object(facebook_photos.time, "monotonic", lambda: clock[0]):
            result = self.collect(f"{SITE}/media/set/?set=a.900")
        self.assertEqual((result["complete"], result["reason"]), (False, "time"))
        found = self.ids(result)
        self.assertEqual(found, everything[:len(found)])
        self.assertGreater(len(found), 8)

    # ── Who may see it ────────────────────────────────────────────────────────

    def test_what_is_not_public_stays_out_even_with_a_session(self):
        post = self.world(7, audience="friends")
        links = (
            post.url, f"{SITE}/photo/?fbid={self.all[0]}&set=pcb.2000", f"{SITE}/photo/?fbid={self.all[0]}",
            f"{SITE}/media/set/?set=pcb.2000", f"{SITE}/author/posts/99999", f"{SITE}/photo/?fbid=99999",
        )
        for session in (None, SESSION):
            for link in links:
                with self.subTest(link=link, session=bool(session)):
                    self.session = session
                    self.assert_problem("private", link)

    def test_a_session_opens_public_posts_facebook_hides_from_strangers(self):
        post = self.world(16, walled=True)
        self.assert_problem("login", post.url)
        self.session = SESSION
        result = self.collect(post.url)
        self.assertEqual((self.ids(result), result["complete"]), (self.all, True))
        # The session is for facebook.com alone, never for the file servers.
        self.assertTrue(self.facebook.file_requests)
        for request in self.facebook.file_requests:
            self.assertNotIn("cookie", request.headers)

    def test_a_session_is_not_used_for_what_strangers_can_see(self):
        post = self.world(16)
        self.session = SESSION
        with patch.object(facebook_photos.link_resolver, "session_cookies", side_effect=AssertionError):
            self.assertTrue(self.collect(post.url)["complete"])
            self.assert_problem("empty", self.facebook.add_post("5000", 0).url)

    def test_a_friends_only_photo_in_an_album_stays_out(self):
        """Seen with a session, an album also lists what others cannot see."""
        everything = self.facebook.add_album("900", posts=3, walled=True)
        self.facebook.posts["90002"].audience = "friends"
        hidden = [item.id for item in self.facebook.posts["90002"].items]
        self.session = SESSION
        result = self.collect(f"{SITE}/media/set/?set=a.900")
        self.assertEqual(self.ids(result), [i for i in everything if i not in hidden])
        self.assertEqual((result["reason"], result["missing"]), ("missing", 3))

    def test_a_shared_friends_only_original_stays_out(self):
        self.world(3, audience="friends")
        share = self.facebook.add_post("4000", 0, shared="2000", walled=True)
        self.session = SESSION
        self.assert_problem("private", share.url)

    # ── Links and answers of every kind ───────────────────────────────────────

    def test_nothing_to_show(self):
        self.assert_problem("empty", self.world(0).url)
        self.assert_problem("unspecific", f"{SITE}/NASA")
        self.assert_problem("unspecific", "https://www.youtube.com/watch?v=abc")

    def test_share_links_are_followed_by_redirect_or_by_script(self):
        post = self.world(6)
        self.facebook.shares.update({
            "/share/p/abc/": (post.url, False),
            "/share/xyz/": (post.url, True),
            "/share/photo/": (f"{SITE}/photo/?fbid={self.all[2]}&set=pcb.2000", False),
            "/share/reel/": (f"{SITE}/reel/123456/", False),
            "/share/page/": (f"{SITE}/NASA", False),
            "/share/loop/": (f"{SITE}/share/loop/", True),
            "/share/ring/": (f"{SITE}/share/ring/", False),
            "/share/away/": ("https://evil.test/photo/?fbid=11111", False),
        })
        for link in ("/share/p/abc/", "/share/xyz/", "/share/photo/"):
            with self.subTest(link=link):
                self.assertEqual(self.ids(self.collect(SITE + link)), self.all)
        self.assertEqual(self.collect(f"{SITE}/share/reel/"), {"kind": "video", "url": f"{SITE}/reel/123456/"})
        self.assertNotIn("/reel/123456/", self.facebook.requests)
        self.assert_problem("unspecific", f"{SITE}/share/page/")
        for link in ("/share/loop/", "/share/ring/", "/share/away/", "/share/gone/"):
            with self.subTest(link=link), self.assertRaises(facebook_photos.PhotoError):
                self.collect(SITE + link)  # (the imitation fails if another site is asked)

    def test_a_post_page_without_its_post_is_opened_again(self):
        post = self.world(4)
        self.facebook.hollow = 3
        self.assertEqual(self.ids(self.collect(post.url)), self.all)
        self.assertEqual(len(self.facebook.requests), 4)

        facebook_photos.clear_cache()
        self.facebook.hollow = 100
        self.assert_problem("private", post.url)

    def test_refusals_and_failures(self):
        post = self.world(4)
        for status, code in ((400, "blocked"), (403, "blocked"), (429, "blocked"), (500, "offline"), (503, "offline")):
            with self.subTest(status=status):
                self.facebook.status = status
                self.facebook.requests.clear()
                self.assert_problem(code, post.url)
                self.assertEqual(len(self.facebook.requests), 2)

        def broken(_request):
            raise httpx.ConnectError("no network")

        self.facebook = broken
        self.assert_problem("offline", post.url)

    def test_repeats_come_from_memory(self):
        post = self.world(16)
        first = self.collect(post.url)
        asked = len(self.facebook.requests)
        first["items"].clear()  # nobody can spoil the kept copy
        self.assertEqual(self.ids(self.collect(post.url)), self.all)
        self.assertEqual(len(self.facebook.requests), asked)
        self.assertEqual(facebook_photos.known_source(post.url)["author"], "FIFA")
        self.assertIsNone(facebook_photos.known_source(f"{SITE}/x/posts/424242"))

        trace = []
        self.collect(post.url, trace=trace)
        self.assertEqual(trace, [
            "200 /author/posts/pfbid02000 CometSinglePostRoute, 2 blocks", "200 /media/set/ CometPhotoAlbumRoute, 1 blocks",
        ])

        with patch.object(facebook_photos, "_CACHE_SECONDS", -1):
            self.collect(post.url)
        self.assertEqual(len(self.facebook.requests), asked * 3)

    def test_an_incomplete_answer_is_not_repeated(self):
        post = self.world(16)
        self.facebook.enlarges = False
        self.facebook.removed.add(self.all[9])
        self.assertFalse(self.collect(post.url)["complete"])
        self.assertEqual(facebook_photos.known_source(post.url)["author"], "FIFA")
        self.facebook.removed.clear()
        self.assertTrue(self.collect(post.url)["complete"])

    def test_the_cache_has_an_end(self):
        with patch.object(facebook_photos, "_CACHE_MAX", 2):
            for number in range(4):
                self.collect(self.facebook.add_post(f"60{number}", 1).url)
        self.assertEqual(len(facebook_photos._entries), 2)

    def test_a_page_that_never_ends_is_given_up(self):
        def endless(_request):
            async def body():
                while True:
                    yield b"x" * 1_000_000

            return httpx.Response(200, content=body())

        self.facebook = endless
        with patch.object(facebook_photos, "_MAX_PAGE_BYTES", 5_000_000):
            self.assert_problem("unreadable", f"{SITE}/x/posts/123456")


if __name__ == "__main__":
    unittest.main()
