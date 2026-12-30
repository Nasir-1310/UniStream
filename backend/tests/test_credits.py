"""Credits: free ones for new accounts, prices, payment of downloads, bKash top-ups."""

import csv
import io
import json
import threading
import unittest
from unittest.mock import patch

import yt_dlp

import credit_store
import credits
import storage
from routers import credits as credits_router
from routers import download as download_router
from routers import photos as photos_router
from tests.test_api import FACEBOOK_URL, ApiTestCase, bearer, fake_youtube_dl
from tests.test_photos_api import PhotosApiTestCase

NUMBER = "01811223344"
RULES = {
    "enabled": True, "free_credits": 50, "credits_per_taka": 10, "video_minutes": 5, "video_credits": 20,
    "photo_pages": 50, "photo_credits": 10, "min_topup_taka": 10, "bkash_number": NUMBER,
}


class PriceTests(unittest.TestCase):
    def test_a_video_costs_by_its_started_minutes(self):
        rules = credits.CreditRules()
        for seconds, cost in (
            (None, 4), (0, 4), (15, 4), (65, 4), (66, 8), (120, 8), (300, 20), (305, 20), (306, 24), (600, 40), (3600, 240),
            (float("nan"), 4), (float("inf"), 4), ("90", 4),
        ):
            with self.subTest(seconds=seconds):
                self.assertEqual(rules.video_cost(seconds), cost)

    def test_photos_cost_by_their_started_fifties(self):
        rules = credits.CreditRules()
        for count, cost in ((0, 0), (1, 10), (50, 10), (51, 20), (100, 20), (101, 30)):
            with self.subTest(count=count):
                self.assertEqual(rules.photo_cost(count), cost)

    def test_the_admins_figures_count(self):
        rules = credits.CreditRules(video_minutes=5, video_credits=3, photo_pages=10, photo_credits=2)
        # Three credits for five minutes: part of a credit counts as a whole one.
        self.assertEqual((rules.video_cost(60), rules.video_cost(600), rules.video_cost(606), rules.photo_cost(21)), (1, 6, 7, 6))


class CreditsTestCase(ApiTestCase):
    credits_on = True

    def setUp(self):
        super().setUp()
        self.set_rules()

    def set_rules(self, **changes):
        response = self.admin("PUT", "/admin/credits/rules", json={**RULES, **changes})
        self.assertEqual(response.status_code, 200, response.text)

    def balance(self, user_id):
        return storage.get_user_by_id(user_id)["credits"]

    def set_balance(self, user_id, balance):
        credit_store.move_credits(user_id, balance - self.balance(user_id), "adjust")

    def ledger(self, user_id):
        return [(row["kind"], row["amount"], row["balance"])
                for row in reversed(credit_store.list_entries(user_id)["items"])]

    def fake(self, **kwargs):
        return patch.object(download_router.yt_dlp, "YoutubeDL", fake_youtube_dl(**kwargs))

    def topup(self, token, **changes):
        body = {"taka": 10, "sender": "01712345678", "trx_id": "BGR4K7M2QX", **changes}
        return self.client.post("/credits/topups", json=body, headers=bearer(token))


class WelcomeTests(CreditsTestCase):
    def test_a_new_account_gets_its_free_credits_once_on_approval(self):
        self.register()
        user_id = self.user_id("rahim@example.com")
        self.assertEqual(self.balance(user_id), 0)
        password = self.approve(user_id)
        self.assertEqual(self.balance(user_id), 50)
        self.assertIn("Credits: 50", self.sent[-1]["text"])
        self.assertNotIn("Daily limit", self.sent[-1]["html"])

        token = self.login("rahim@example.com", password).json()["token"]
        user = self.client.get("/auth/me", headers=bearer(token)).json()["user"]
        self.assertEqual(user["credits"], {"balance": 50, "used": 0})
        self.assertEqual((user["usage"]["limit"], user["total_downloads"]), (None, 0))
        for status in ("suspended", "approved"):
            self.admin("PATCH", f"/admin/users/{user_id}", json={"status": status})
        self.assertEqual(self.ledger(user_id), [("welcome", 50, 50)])

    def test_accounts_from_before_credits_get_theirs_when_they_come_back(self):
        self.set_rules(enabled=False)
        user_id, token, _password = self.active_user()
        self.assertIn("4 videos per day", self.sent[-1]["text"])
        me = self.client.get("/auth/me", headers=bearer(token)).json()["user"]
        self.assertIsNone(me["credits"])
        self.assertEqual((self.balance(user_id), me["usage"]["limit"]), (0, 4))
        self.set_rules(free_credits=80)
        me = self.client.get("/auth/me", headers=bearer(token)).json()["user"]
        self.assertEqual(me["credits"], {"balance": 80, "used": 0})

    def test_an_account_the_admin_creates_has_them_too(self):
        response = self.admin("POST", "/admin/users", json={
            "name": "Karim", "email": "karim@example.com", "phone": "01612345678",
        })
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["user"]["credits"], 50)

    def test_no_free_credits_when_the_admin_sets_none(self):
        self.set_rules(free_credits=0)
        user_id, _token, _password = self.active_user()
        self.assertEqual((self.balance(user_id), self.ledger(user_id)), (0, []))
        self.assertIsNotNone(storage.get_user_by_id(user_id)["welcome_credits_at"])


class VideoPaymentTests(CreditsTestCase):
    def setUp(self):
        super().setUp()
        self.user, self.token, _password = self.active_user()

    def test_fifty_credits_are_six_short_videos(self):
        with self.fake(duration=95):
            for left in (42, 34, 26, 18, 10, 2):
                event = self.download(self.token)[-1]
                self.assertEqual((event["status"], event["credits"]), ("complete", {"charged": 8, "balance": left}))
            refused = self.request_ticket(self.token)
        self.assertEqual(refused.status_code, 402)
        self.assertEqual(refused.json()["detail"], "This costs 4 credits and you have 2. Top up to continue.")
        user = self.client.get("/auth/me", headers=bearer(self.token)).json()["user"]
        self.assertEqual((user["credits"], user["total_downloads"]), ({"balance": 2, "used": 48}, 6))
        self.assertEqual([row["credits"] for row in self.logs()], [8] * 6)
        self.assertEqual(credits.holds.total(self.user), 0)

    def test_a_longer_video_costs_more(self):
        with self.fake(duration=500):
            event = self.download(self.token)[-1]
        self.assertEqual(event["credits"], {"charged": 36, "balance": 14})
        self.assertEqual(self.ledger(self.user), [("welcome", 50, 50), ("download", -36, 14)])

    def test_a_video_that_is_too_long_is_stopped_and_costs_nothing(self):
        with self.fake(duration=3600):
            events = self.download(self.token)
        self.assertEqual((events[-1]["status"], events[-1]["code"]), ("error", "credits"))
        self.assertEqual(events[-1]["error"], "This costs 240 credits and you have 50. Top up to continue.")
        self.assertEqual((self.balance(self.user), self.logs()), (50, []))
        self.assertEqual(credits.holds.total(self.user), 0)

    def test_a_length_found_by_the_lookup_is_checked_before_the_start(self):
        with patch.object(download_router.extraction_cache, "payload", return_value={"duration": 3600}):
            refused = self.request_ticket(self.token)
        self.assertEqual(refused.status_code, 402)
        self.assertIn("240 credits", refused.json()["detail"])

    def test_a_failed_download_costs_nothing(self):
        with self.fake(error=yt_dlp.utils.DownloadError("ERROR: HTTP Error 404")):
            events = self.download(self.token)
        self.assertEqual(events[-1]["status"], "error")
        self.assertEqual((self.balance(self.user), credits.holds.total(self.user)), (50, 0))

    def test_two_downloads_at_once_cannot_spend_the_same_credits(self):
        self.set_balance(self.user, 6)
        gate, started = threading.Event(), threading.Semaphore(0)
        with self.fake(duration=60, gate=gate, started=started):
            first, second = self.ticket(self.token), self.ticket(self.token)
            events = []
            thread = threading.Thread(target=lambda: events.extend(self.stream(first)))
            thread.start()
            try:
                self.assertTrue(started.acquire(timeout=20))
                self.assert_refused(self.stream(second), "credits")
            finally:
                gate.set()
                thread.join(30)
        self.assertEqual(events[-1]["credits"], {"charged": 4, "balance": 2})

    def test_daily_limits_do_not_apply(self):
        self.admin("PATCH", f"/admin/users/{self.user}", json={"daily_limit": 1})
        with self.fake(duration=60):
            for _ in range(2):
                self.assertEqual(self.download(self.token)[-1]["status"], "complete")

    def test_with_credits_off_nothing_is_charged(self):
        self.set_rules(enabled=False)
        with self.fake(duration=60):
            event = self.download(self.token)[-1]
        self.assertEqual((event["status"], event.get("credits")), ("complete", None))
        self.assertEqual((self.balance(self.user), self.logs()[0]["credits"]), (50, None))
        self.assertEqual(self.client.get("/credits", headers=bearer(self.token)).status_code, 404)

    def test_the_lookup_names_the_price(self):
        import main
        for duration, price in ((300, 20), (None, 4)):
            with patch.object(main.extraction_cache, "payload",
                              return_value={"title": "Clip", "formats": [], "duration": duration}):
                response = self.client.post("/video-info", json={"url": FACEBOOK_URL}, headers=bearer(self.token))
            self.assertEqual(response.json()["credits"], price)


class PhotoPaymentTests(PhotosApiTestCase):
    credits_on = True

    def charge(self, count=16, **body):
        return self.client.post(
            "/photos/charge", json={"url": self.post.url, "count": count, "format": "pdf", **body},
            headers=bearer(self.token),
        )

    def balance(self):
        return storage.get_user_by_id(self.user)["credits"]

    def test_paid_first_and_written_down_when_saved(self):
        self.lines(self.find(self.post.url))
        paid = self.charge().json()
        self.assertEqual((paid["charged"], paid["balance"]), (10, 40))
        self.assertEqual(self.save(charge=paid["charge"], format="pdf").json(), {"balance": None})
        self.assertEqual((self.balance(), self.logs()[0]["credits"]), (40, 10))
        entry = credit_store.list_entries(self.user)["items"][0]
        self.assertEqual((entry["kind"], entry["amount"], entry["note"]),
                         ("download", -10, "16 photos (PDF) · When brothers"))

    def test_what_could_not_be_saved_is_paid_back_once(self):
        paid = self.charge(count=100).json()
        self.assertEqual((paid["charged"], paid["balance"]), (20, 30))
        self.assertEqual(self.save(charge=paid["charge"], count=40).json(), {"balance": 40})
        self.assertEqual(self.save(charge=paid["charge"], count=0).json(), {"balance": None})
        self.assertEqual((self.balance(), self.logs()[0]["credits"]), (40, 10))

        paid = self.charge(count=3).json()
        self.assertEqual(self.save(charge=paid["charge"], count=0).json(), {"balance": 40})
        user = storage.get_user_by_id(self.user)
        self.assertEqual((user["credits_used"], len(self.logs())), (10, 1))

    def test_a_second_try_costs_only_what_is_new(self):
        first = self.charge(count=50, format="files").json()
        self.save(charge=first["charge"], count=48, format="files")
        self.assertEqual(self.balance(), 40)
        # The two that were missing belong to the block already paid.
        second = self.charge(count=2, format="files", after=first["charge"]).json()
        self.assertEqual((second["charged"], second["balance"]), (0, 40))
        self.save(charge=second["charge"], count=1, format="files")
        third = self.charge(count=2, format="files", after=second["charge"]).json()
        self.assertEqual(third["charged"], 10)  # 49 and 2 are more than one block
        self.save(charge=third["charge"], count=1, format="files")
        self.assertEqual(self.balance(), 40)
        # Used up, somebody else's post, or a new ZIP of everything.
        self.assertEqual(self.charge(count=1, format="files", after=second["charge"]).json()["charged"], 10)
        self.assertEqual(self.charge(count=1, after=third["charge"], url=self.post.url + "?x=1").json()["charged"], 10)
        self.assertEqual(self.charge(count=50, format="zip", after=third["charge"]).json()["charged"], 0)

    def test_refunds_are_limited(self):
        with patch.object(photos_router, "REFUNDS_PER_USER", (1, 3600)):
            for expected in (50, 40):
                paid = self.charge(count=1).json()
                self.save(charge=paid["charge"], count=0)
                self.assertEqual(self.balance(), expected)

    def test_somebody_elses_payment_is_not_paid_back(self):
        paid = self.charge(count=1).json()
        _other, other_token, _password = self.active_user(email="two@example.com", phone="01812345679")
        self.client.post("/photos/saved", headers=bearer(other_token), json={
            "url": self.post.url, "count": 0, "format": "zip", "charge": paid["charge"],
        })
        self.assertEqual(self.balance(), 40)
        self.assertEqual(self.save(charge=paid["charge"], count=0).json(), {"balance": 50})

    def test_too_few_credits(self):
        credit_store.move_credits(self.user, -45, "adjust")
        response = self.charge()
        self.assertEqual((response.status_code, response.json()["detail"]),
                         (402, "This costs 10 credits and you have 5. Top up to continue."))
        # Looking stays free.
        self.assertEqual(self.lines(self.find(self.post.url))[-1]["status"], "complete")

    def test_with_credits_off_there_is_nothing_to_pay(self):
        self.admin("PUT", "/admin/credits/rules", json={**RULES, "enabled": False})
        self.assertEqual(self.charge().json(), {"charge": None, "charged": None, "balance": None})
        self.assertEqual(self.balance(), 50)

    def test_only_for_photo_links_of_a_signed_in_account(self):
        self.assertEqual(self.charge(url="https://www.youtube.com/watch?v=abc").status_code, 400)
        self.assertEqual(self.charge(count=0).status_code, 422)
        self.assertEqual(self.client.post("/photos/charge", json={}).status_code, 401)


class TopupTests(CreditsTestCase):
    def setUp(self):
        super().setUp()
        self.user, self.token, _password = self.active_user()

    def waiting(self):
        return self.admin("GET", "/admin/topups", params={"status": "pending"}).json()

    def test_ten_taka_become_a_hundred_credits(self):
        response = self.topup(self.token, trx_id=" bgr4k7m2qx ")
        self.assertEqual(response.status_code, 201, response.text)
        topup = response.json()["topup"]
        self.assertEqual((topup["taka"], topup["credits"], topup["status"], topup["trx_id"], topup["sender"]),
                         (10, 100, "pending", "BGR4K7M2QX", "+8801712345678"))
        self.assertEqual(self.balance(self.user), 50)

        waiting = self.waiting()
        self.assertEqual((waiting["total"], waiting["items"][0]["identifier"]), (1, "rahim@example.com"))
        approved = self.admin("POST", f"/admin/topups/{topup['id']}/approve", json={})
        self.assertEqual((approved.status_code, approved.json()), (200, {"pending": 0}))
        again = self.admin("POST", f"/admin/topups/{topup['id']}/approve", json={})
        self.assertEqual((again.status_code, again.json()["detail"]), (409, "This payment was already approved."))
        user = storage.get_user_by_id(self.user)
        self.assertEqual((user["credits"], user["taka_paid"], user["credits_used"]), (150, 10, 0))

        page = self.client.get("/credits", headers=bearer(self.token)).json()
        self.assertEqual((page["balance"], page["rules"]["bkash_number"], page["topups"][0]["status"]),
                         (150, NUMBER, "approved"))
        history = self.client.get("/credits/history", headers=bearer(self.token)).json()
        self.assertEqual([(row["kind"], row["amount"]) for row in history["items"]], [("topup", 100), ("welcome", 50)])

    def test_the_admin_corrects_the_amount(self):
        topup = self.topup(self.token, taka=100).json()["topup"]
        self.admin("POST", f"/admin/topups/{topup['id']}/approve", json={"taka": 20})
        user = storage.get_user_by_id(self.user)
        self.assertEqual((user["credits"], user["taka_paid"]), (250, 20))

    def test_a_transaction_counts_once_unless_it_was_rejected(self):
        topup = self.topup(self.token).json()["topup"]
        _other, other_token, _password = self.active_user(email="two@example.com", phone="01812345679")
        response = self.topup(other_token)
        self.assertEqual((response.status_code, response.json()["detail"]), (409, credits_router.DUPLICATE_MESSAGE))
        self.admin("POST", f"/admin/topups/{topup['id']}/reject", json={"note": "No such payment"})
        self.assertEqual(self.balance(self.user), 50)
        mine = self.client.get("/credits", headers=bearer(self.token)).json()["topups"][0]
        self.assertEqual((mine["status"], mine["note"]), ("rejected", "No such payment"))
        self.assertEqual(self.topup(other_token).status_code, 201)

    def test_what_is_refused(self):
        for changes in ({"taka": 0}, {"taka": 25_001}, {"taka": "ten"}, {"sender": "12"}, {"trx_id": "short"},
                        {"trx_id": "BGR4K7M2Q<"}, {"trx_id": None}, {"status": "approved"}):
            with self.subTest(changes=changes):
                self.assertEqual(self.topup(self.token, **changes).status_code, 422)
        response = self.topup(self.token, taka=5)
        self.assertEqual((response.status_code, response.json()["detail"]), (400, "The smallest top-up is 10 taka."))
        self.assertEqual(self.client.post("/credits/topups", json={}).status_code, 401)
        self.set_rules(bkash_number="")
        response = self.topup(self.token)
        self.assertEqual((response.status_code, response.json()["detail"]), (409, credits_router.NOT_OPEN_MESSAGE))
        self.assertEqual(self.waiting()["total"], 0)

    def test_only_a_few_may_wait_at_once(self):
        for number in range(credits_router.MAX_WAITING_TOPUPS):
            self.assertEqual(self.topup(self.token, trx_id=f"BGR4K7M2Q{number}").status_code, 201)
        response = self.topup(self.token, trx_id="BGR4K7M2QX")
        self.assertEqual((response.status_code, response.json()["detail"]), (409, credits_router.WAITING_MESSAGE))

    def test_a_deleted_account(self):
        topup = self.topup(self.token).json()["topup"]
        self.assertIn(self.admin("DELETE", f"/admin/users/{self.user}").status_code, (200, 204))
        response = self.admin("POST", f"/admin/topups/{topup['id']}/approve", json={})
        self.assertIn(response.status_code, (404, 409))
        self.assertEqual(self.admin("POST", "/admin/topups/999/approve", json={}).status_code, 404)

    def test_prices_are_public_but_not_the_number(self):
        prices = self.client.get("/credits/prices").json()
        self.assertEqual((prices["free_credits"], prices["credits_per_taka"]), (50, 10))
        self.assertNotIn(NUMBER, json.dumps(prices))
        self.assertEqual(self.client.get("/credits").status_code, 401)


class AdminCreditTests(CreditsTestCase):
    def setUp(self):
        super().setUp()
        self.user, self.token, _password = self.active_user()

    def test_adding_and_taking_by_hand(self):
        path = f"/admin/users/{self.user}/credits"
        response = self.admin("POST", path, json={"amount": 25, "note": "Sorry for the trouble"})
        self.assertEqual((response.status_code, response.json()["user"]["credits"]), (200, 75))
        self.assertEqual(self.admin("POST", path, json={"amount": -76}).status_code, 400)
        self.assertEqual(self.admin("POST", path, json={"amount": 0}).status_code, 422)
        self.assertEqual(self.admin("POST", "/admin/users/999/credits", json={"amount": 5}).status_code, 404)
        ledger = self.admin("GET", path).json()
        self.assertEqual([(row["kind"], row["amount"], row["note"]) for row in ledger["items"]],
                         [("adjust", 25, "Sorry for the trouble"), ("welcome", 50, "")])

    def test_everything_can_be_followed(self):
        other, _other_token, _password = self.active_user(email="two@example.com", phone="01812345679")
        with self.fake(duration=300):
            self.download(self.token)
        topup = self.topup(self.token, taka=30).json()["topup"]
        self.admin("POST", f"/admin/topups/{topup['id']}/approve", json={})
        self.topup(self.token, trx_id="WAITING123")

        figures = self.admin("GET", "/admin/credits").json()
        self.assertEqual(figures["totals"], {"balance": 380, "used": 20, "taka": 30, "pending_topups": 1})
        self.assertEqual((figures["today"], figures["last_30_days"]), ({"used": 20, "taka": 30},) * 2)
        self.assertEqual(len(figures["daily"]), 14)
        self.assertEqual([(user["id"], user["credits_used"]) for user in figures["top_users"]], [(self.user, 20)])

        for sort, first in (("credits_used", self.user), ("credits", self.user), ("taka_paid", self.user)):
            users = self.admin("GET", "/admin/users", params={"sort": sort, "order": "desc"}).json()["items"]
            self.assertEqual([user["id"] for user in users], [first, other])
        user = users[0]
        self.assertEqual((user["credits"], user["credits_used"], user["taka_paid"], user["total_downloads"]),
                         (330, 20, 30, 1))
        rows = list(csv.reader(io.StringIO(self.admin("GET", "/admin/logs/export").text)))
        self.assertEqual(rows[1][rows[0].index("Credits")], "20")

    def test_rules_are_checked(self):
        for changes in ({"credits_per_taka": 0}, {"video_minutes": 0}, {"free_credits": -1},
                        {"free_credits": credits.MAX_NUMBER + 1}, {"bkash_number": "abc"}, {"surprise": 1}):
            with self.subTest(changes=changes):
                response = self.admin("PUT", "/admin/credits/rules", json={**RULES, **changes})
                self.assertEqual(response.status_code, 422)
        self.set_rules(bkash_number="+880 1811-223344")
        self.assertEqual(credits.rules().bkash_number, NUMBER)
        for damaged in ("not json", "[]", '{"video_minutes": 0, "free_credits": true, "enabled": "yes"}'):
            storage.set_setting(credits.SETTING, damaged)
            self.assertEqual(credits.rules(), credits.CreditRules())

    def test_the_ledger_adds_up(self):
        def spend():
            for _ in range(10):
                try:
                    credit_store.move_credits(self.user, -3, "download")
                except credit_store.NotEnoughCredits:
                    pass

        threads = [threading.Thread(target=spend) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        entries = credit_store.list_entries(self.user, page_size=100)["items"]
        self.assertEqual(self.balance(self.user), 2)
        self.assertEqual(sum(entry["amount"] for entry in entries), 2)
        self.assertEqual(entries[0]["balance"], 2)


if __name__ == "__main__":
    unittest.main()
