"""The nightly copy of the SQLite database (backup.py)."""

import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import backup
import storage


class BackupTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        saved = {name: getattr(storage, name) for name in ("SUPABASE_CONFIGURED", "LOCAL_DB_PATH", "_local_conn")}

        def restore():
            if storage._local_conn is not None and storage._local_conn is not saved["_local_conn"]:
                storage._local_conn.close()
            for name, value in saved.items():
                setattr(storage, name, value)

        self.addCleanup(restore)
        storage.SUPABASE_CONFIGURED = False
        storage.LOCAL_DB_PATH = self.folder / "live.sqlite3"
        storage._local_conn = None

    def users_in(self, path):
        with closing(sqlite3.connect(path)) as copy:
            return [row[0] for row in copy.execute("SELECT name FROM users ORDER BY id")]

    def test_the_copy_is_complete_while_the_api_keeps_the_file_open(self):
        storage.create_user(name="Rahim Uddin", email="rahim@example.com", phone="+8801712345678", status="pending")
        first = backup.run(date(2026, 12, 30))
        storage.create_user(name="Karim Ali", email=None, phone="+8801812345678", status="pending")
        second = backup.run(date(2026, 12, 31))

        self.assertEqual(first.name, "2026-12-30.sqlite3")
        self.assertEqual(self.users_in(first), ["Rahim Uddin"])
        self.assertEqual(self.users_in(second), ["Rahim Uddin", "Karim Ali"])
        # Running twice on one day keeps one copy, the later one.
        storage.create_user(name="Salma Khatun", email=None, phone="+8801912345678", status="pending")
        self.assertEqual(backup.run(date(2026, 12, 31)), second)
        self.assertEqual(len(self.users_in(second)), 3)
        self.assertEqual(sorted(p.name for p in second.parent.iterdir()), ["2026-12-30.sqlite3", "2026-12-31.sqlite3"])

    def test_copies_are_dropped_after_two_weeks_and_nothing_else_is(self):
        storage.create_user(name="Rahim Uddin", email=None, phone="+8801712345678", status="pending")
        folder = self.folder / "backups"
        folder.mkdir()
        for name in ("2026-12-15.sqlite3", "2026-12-16.sqlite3", "before-move.sqlite3"):
            (folder / name).write_bytes(b"")
        backup.run(date(2026, 12, 30))
        self.assertEqual(
            sorted(p.name for p in folder.iterdir()),
            ["2026-12-16.sqlite3", "2026-12-30.sqlite3", "before-move.sqlite3"],
        )

    def test_nothing_happens_without_a_local_database(self):
        self.assertIsNone(backup.run())
        storage.SUPABASE_CONFIGURED = True
        self.assertIsNone(backup.run())
        self.assertEqual(list(self.folder.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
