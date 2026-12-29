"""Copy the SQLite database to backups/ next to it, and drop old copies.

    python backup.py

Accounts, credits and payments live in one file when the API runs with
LOCAL_DB_PATH (deploy/vm). A copy a day guards against a damaged file or a
wrong "delete"; it is on the same disk, so it does not replace that disk.
deploy/vm/deploy.sh runs this every night. Does nothing with Supabase.
"""

import re
import sqlite3
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

import storage

KEEP_DAYS = 14
_NAME = re.compile(r"(\d{4}-\d{2}-\d{2})\.sqlite3")


def run(today: date | None = None) -> Path | None:
    """The new copy, or None when there is no local database."""
    source = Path(storage.LOCAL_DB_PATH)
    if storage.SUPABASE_CONFIGURED or not source.is_file():
        return None
    today = today or date.today()
    folder = source.parent / "backups"
    folder.mkdir(mode=0o700, exist_ok=True)

    target = folder / f"{today.isoformat()}.sqlite3"
    unfinished = target.with_suffix(".tmp")
    unfinished.unlink(missing_ok=True)
    # SQLite's own backup: a complete copy even while the API is writing.
    with closing(sqlite3.connect(source)) as live, closing(sqlite3.connect(unfinished)) as copy:
        live.backup(copy)
        if copy.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise RuntimeError("The copy of the database is damaged.")
    unfinished.replace(target)

    oldest = today - timedelta(days=KEEP_DAYS)
    for path in folder.iterdir():
        match = _NAME.fullmatch(path.name)
        if match and date.fromisoformat(match[1]) < oldest:
            path.unlink()
    return target


if __name__ == "__main__":
    print(run() or "Nothing to back up.")
