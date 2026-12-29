"""Stored credits: every account's balance, the ledger behind it, and top-ups.

The balance lives in users.credits. Every change to it goes through
move_credits(), which locks the account's row, refuses to go below zero and
writes one ledger line in the same transaction, so the ledger always adds up
to the balance. A change that carries a `ref` (a download, a top-up, the
welcome credits) happens once, however often it is retried.

Works on the same two databases as storage.py and shares its plumbing.
"""

from collections import Counter
from datetime import datetime
from typing import Any

import storage
from storage import StorageUnavailableError


ENTRY_KINDS = ("welcome", "topup", "download", "refund", "adjust")
TOPUP_STATUSES = ("pending", "approved", "rejected")
MAX_PAGE_SIZE = 100
_ENTRY_FIELDS = "id,user_id,kind,amount,balance,note,created_at"
_TOPUP_FIELDS = "id,user_id,identifier,taka,credits,sender,trx_id,status,note,created_at,decided_at"
_TOPUP_SEARCH_COLUMNS = ("identifier", "sender", "trx_id")


class NotEnoughCredits(Exception):
    """The balance is smaller than what should be taken from it."""


class UnknownAccount(Exception):
    """No such account (deleted, or a malformed id)."""


class DuplicateTransaction(Exception):
    """This transaction ID was already sent in."""


def _account_id(user_id: Any) -> Any:
    found = (
        storage._uuid_or_none(user_id) if storage.SUPABASE_CONFIGURED
        else storage._local_id_or_none(user_id)
    )
    if found is None:
        raise UnknownAccount(user_id)
    return found


def _entry(row: Any) -> dict:
    data = dict(row)
    return {
        "id": str(data["id"]),
        "user_id": str(data["user_id"]),
        "kind": data["kind"],
        "amount": int(data["amount"]),
        "balance": int(data["balance"]),
        "note": data.get("note") or "",
        "created_at": storage._iso(data.get("created_at")),
    }


def _topup(row: Any) -> dict:
    data = dict(row)
    user_id = data.get("user_id")
    return {
        "id": str(data["id"]),
        "user_id": str(user_id) if user_id is not None else None,
        "identifier": data.get("identifier") or "",
        "taka": int(data["taka"]),
        "credits": int(data["credits"]),
        "sender": data.get("sender") or "",
        "trx_id": data.get("trx_id") or "",
        "status": data["status"],
        "note": data.get("note") or "",
        "created_at": storage._iso(data.get("created_at")),
        "decided_at": storage._iso(data.get("decided_at")),
    }


# ── Balance ──────────────────────────────────────────────────────────────


def _local_move(conn, account: int, amount: int, kind: str, ref: str | None, note: str) -> int:
    """The body of move_credits() on SQLite, inside the caller's transaction."""
    row = conn.execute("SELECT credits FROM users WHERE id = ?", (account,)).fetchone()
    if row is None:
        raise UnknownAccount(account)
    balance = int(row["credits"])
    if ref is not None and conn.execute(
        "SELECT 1 FROM credit_entries WHERE kind = ? AND ref = ?", (kind, ref)
    ).fetchone():
        return balance
    if balance + amount < 0:
        raise NotEnoughCredits(balance)
    now = storage._db_ts(storage._utcnow())
    balance += amount
    used = -amount if kind in ("download", "refund") else 0
    conn.execute(
        """
        UPDATE users SET
            credits = ?,
            credits_used = MAX(0, credits_used + ?),
            welcome_credits_at = CASE WHEN ? THEN ? ELSE welcome_credits_at END,
            updated_at = ?
        WHERE id = ?
        """,
        (balance, used, int(kind == "welcome"), now, now, account),
    )
    if amount:
        conn.execute(
            "INSERT INTO credit_entries (user_id, kind, amount, balance, note, ref, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (account, kind, amount, balance, note, ref, now),
        )
    return balance


def move_credits(user_id: str, amount: int, kind: str, *, ref: str | None = None, note: str = "") -> int:
    """Add (or, when negative, take) credits; returns the new balance.

    Raises NotEnoughCredits instead of going below zero, and UnknownAccount.
    """
    if kind not in ENTRY_KINDS:
        raise ValueError(f"Unknown kind of credit entry: {kind}")
    if isinstance(amount, bool) or not isinstance(amount, int):
        raise ValueError("amount must be an integer.")
    account = _account_id(user_id)
    note = (note or "").strip()[:storage.MAX_LOG_TITLE_LENGTH]

    if not storage.SUPABASE_CONFIGURED:
        with storage._local_transaction() as conn:
            return _local_move(conn, account, amount, kind, ref, note)

    result = storage._remote(
        "move credits",
        lambda client: client.rpc("move_credits", {
            "p_user_id": account, "p_amount": amount, "p_kind": kind,
            "p_ref": ref, "p_note": note,
        }).execute().data,
        # With a ref the database itself refuses to do it twice.
        idempotent=ref is not None,
    )
    if result is None:
        raise UnknownAccount(user_id)
    balance = int(result)
    if balance < 0:
        raise NotEnoughCredits(user_id)
    return balance


def give_welcome_credits(user_id: str, amount: int) -> int:
    """The free credits of a new account: once per account."""
    return move_credits(user_id, max(0, amount), "welcome", ref=str(user_id), note="")


# ── Ledger ───────────────────────────────────────────────────────────────


def list_entries(user_id: str, *, page: int = 1, page_size: int = 20) -> dict:
    """One account's ledger, newest first: {"items", "total"}."""
    page, page_size = max(1, int(page)), min(max(1, int(page_size)), MAX_PAGE_SIZE)
    offset = (page - 1) * page_size
    try:
        account = _account_id(user_id)
    except UnknownAccount:
        return {"items": [], "total": 0}

    if storage.SUPABASE_CONFIGURED:
        rows, total = storage._remote("list credits", lambda client: storage._remote_page(
            client, "credit_entries", _ENTRY_FIELDS,
            lambda query: query.eq("user_id", account),
            lambda query: storage._order(storage._order(query, "created_at", True), "id", True),
            offset, page_size,
        ))
    else:
        total = storage._local_rows(
            "SELECT COUNT(*) FROM credit_entries WHERE user_id = ?", (account,)
        )[0][0]
        rows = storage._local_rows(
            "SELECT * FROM credit_entries WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
            (account, page_size, offset),
        )
    return {"items": [_entry(row) for row in rows], "total": int(total)}


# ── Top-ups ──────────────────────────────────────────────────────────────


def add_topup(*, user_id: str, identifier: str, taka: int, credits: int, sender: str, trx_id: str) -> dict:
    """A payment the user says they sent; an admin checks it.

    Raises DuplicateTransaction when the transaction ID is already waiting or
    was already paid out. A rejected one may be sent in again.
    """
    account = _account_id(user_id)
    record = {
        "user_id": account, "identifier": identifier or "", "taka": taka, "credits": credits,
        "sender": sender, "trx_id": trx_id,
    }
    if storage.SUPABASE_CONFIGURED:
        def operation(client):
            rows = client.table("topups").insert(record).execute().data
            return rows[0] if rows else None

        try:
            row = storage._remote("save top-up", operation, idempotent=False)
        except storage.DuplicateUserError as exc:  # any unique index, here the transaction ID
            raise DuplicateTransaction(trx_id) from exc
        if row is None:
            raise StorageUnavailableError("The top-up could not be read back.")
        return _topup(row)

    with storage._local_transaction() as conn:
        if conn.execute(
            "SELECT 1 FROM topups WHERE trx_id = ? AND status <> 'rejected'", (trx_id,)
        ).fetchone():
            raise DuplicateTransaction(trx_id)
        cursor = conn.execute(
            "INSERT INTO topups (user_id, identifier, taka, credits, sender, trx_id, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (*record.values(), storage._db_ts(storage._utcnow())),
        )
        row = conn.execute("SELECT * FROM topups WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return _topup(row)


def list_topups(
    *, user_id: str | None = None, status: str | None = None, q: str | None = None,
    page: int = 1, page_size: int = 25,
) -> dict:
    """Top-ups, newest first: {"items", "total"}."""
    page, page_size = max(1, int(page)), min(max(1, int(page_size)), MAX_PAGE_SIZE)
    offset = (page - 1) * page_size
    term = storage._clean_search(q)
    if status not in TOPUP_STATUSES:
        status = None
    account = None
    if user_id is not None:
        try:
            account = _account_id(user_id)
        except UnknownAccount:
            return {"items": [], "total": 0}

    if storage.SUPABASE_CONFIGURED:
        def filters(query):
            if account is not None:
                query = query.eq("user_id", account)
            if status:
                query = query.eq("status", status)
            if term:
                query = query.or_(storage._postgrest_search(_TOPUP_SEARCH_COLUMNS, term))
            return query

        rows, total = storage._remote("list top-ups", lambda client: storage._remote_page(
            client, "topups", _TOPUP_FIELDS, filters,
            lambda query: storage._order(storage._order(query, "created_at", True), "id", True),
            offset, page_size,
        ))
        return {"items": [_topup(row) for row in rows], "total": int(total)}

    where, params = [], []
    if account is not None:
        where.append("user_id = ?")
        params.append(account)
    if status:
        where.append("status = ?")
        params.append(status)
    if term:
        clause, terms = storage._local_search(_TOPUP_SEARCH_COLUMNS, term)
        where.append(clause)
        params.extend(terms)
    sql = f"FROM topups {'WHERE ' + ' AND '.join(where) if where else ''}"
    total = storage._local_rows(f"SELECT COUNT(*) {sql}", params)[0][0]
    rows = storage._local_rows(
        f"SELECT * {sql} ORDER BY id DESC LIMIT ? OFFSET ?", (*params, page_size, offset)
    )
    return {"items": [_topup(row) for row in rows], "total": int(total)}


def decide_topup(
    topup_id: str, *, approve: bool, taka: int | None = None, credits: int | None = None, note: str = "",
) -> str:
    """Approve or reject a waiting top-up; approving adds its credits.

    `taka` and `credits` replace what the user wrote when they sent something
    else. Returns "done", "missing", "no_account" (deleted meanwhile), or the
    status it already had ("approved" / "rejected"), in which case nothing
    changes: two admins, or a double click, never pay out twice.
    """
    note = (note or "").strip()[:300]
    if storage.SUPABASE_CONFIGURED:
        remote_id = storage._uuid_or_none(topup_id)
        if remote_id is None:
            return "missing"
        return str(storage._remote(
            "decide top-up",
            lambda client: client.rpc("decide_topup", {
                "p_id": remote_id, "p_approve": approve, "p_taka": taka,
                "p_credits": credits, "p_note": note,
            }).execute().data,
            idempotent=False,
        ))

    local_id = storage._local_id_or_none(topup_id)
    if local_id is None:
        return "missing"
    with storage._local_transaction() as conn:
        row = conn.execute("SELECT * FROM topups WHERE id = ?", (local_id,)).fetchone()
        if row is None:
            return "missing"
        if row["status"] != "pending":
            return row["status"]
        paid = row["taka"] if taka is None else taka
        given = row["credits"] if credits is None else credits
        now = storage._db_ts(storage._utcnow())
        if approve:
            if row["user_id"] is None:
                return "no_account"
            try:
                _local_move(conn, row["user_id"], given, "topup", str(local_id), f"{paid} Tk · {row['trx_id']}")
            except UnknownAccount:
                return "no_account"
            conn.execute(
                "UPDATE users SET taka_paid = taka_paid + ? WHERE id = ?", (paid, row["user_id"])
            )
        conn.execute(
            "UPDATE topups SET status = ?, taka = ?, credits = ?, note = ?, decided_at = ? WHERE id = ?",
            ("approved" if approve else "rejected", paid, given, note, now, local_id),
        )
    return "done"


# ── Figures for the admin ────────────────────────────────────────────────


def totals() -> dict:
    """Over all accounts: {"balance", "used", "taka", "pending_topups"}."""
    if storage.SUPABASE_CONFIGURED:
        rows = storage._remote("credit totals", lambda client: client.rpc("credit_totals", {}).execute().data)
        row = (rows[0] if isinstance(rows, list) else rows) or {}
    else:
        row = dict(storage._local_rows(
            "SELECT COALESCE(SUM(credits), 0) AS balance, COALESCE(SUM(credits_used), 0) AS used, "
            "COALESCE(SUM(taka_paid), 0) AS taka, "
            "(SELECT COUNT(*) FROM topups WHERE status = 'pending') AS pending_topups FROM users"
        )[0])
    return {key: int(row.get(key) or 0) for key in ("balance", "used", "taka", "pending_topups")}


def daily(*, since: datetime, tz: str) -> list[dict]:
    """Per local day since `since`: [{"day", "used", "taka"}], days without either left out."""
    if storage.SUPABASE_CONFIGURED:
        rows = storage._remote("credit statistics", lambda client: client.rpc(
            "credit_stats", {"p_since": storage._remote_ts(since), "p_tz": tz}
        ).execute().data) or []
        return [
            {"day": storage._date_text(row["day"]), "used": int(row["used"] or 0), "taka": int(row["taka"] or 0)}
            for row in rows
        ]

    zone, start = storage._zone(tz), storage._db_ts(since)
    used, taka = Counter(), Counter()
    for moment, amount in storage._local_rows(
        "SELECT created_at, amount FROM credit_entries WHERE kind IN ('download', 'refund') AND created_at >= ?",
        (start,),
    ):
        used[storage._parse_datetime(moment).astimezone(zone).date().isoformat()] -= amount
    for moment, amount in storage._local_rows(
        "SELECT decided_at, taka FROM topups WHERE status = 'approved' AND decided_at >= ?", (start,),
    ):
        taka[storage._parse_datetime(moment).astimezone(zone).date().isoformat()] += amount
    return [{"day": day, "used": used[day], "taka": taka[day]} for day in sorted({*used, *taka})]
