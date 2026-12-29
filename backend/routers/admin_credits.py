# backend/routers/admin_credits.py
"""Admin endpoints for credits: prices, bKash top-ups and single balances.

    GET  /admin/credits                    figures: balances, use and income
    PUT  /admin/credits/rules              prices, free credits, bKash number
    GET  /admin/topups                     reported payments
    POST /admin/topups/{id}/approve        adds the credits
    POST /admin/topups/{id}/reject
    GET  /admin/users/{id}/credits         one account's ledger
    POST /admin/users/{id}/credits         add or take credits by hand
"""

from datetime import timedelta
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator

import credit_store
import credits
import security
import storage
from admin_account import require_admin
from dependencies import ID_MAX, admin_user, clean_note, default_daily_limit

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

Id = Annotated[str, Path(min_length=1, max_length=ID_MAX)]
Figure = Annotated[int, Field(ge=0, le=credits.MAX_NUMBER)]
Positive = Annotated[int, Field(ge=1, le=credits.MAX_NUMBER)]
TOPUP_ANSWERS = {
    "missing": (404, "This payment no longer exists."),
    "no_account": (409, "The account that sent this payment was deleted."),
    "approved": (409, "This payment was already approved."),
    "rejected": (409, "This payment was already rejected."),
}


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RulesBody(_Body):
    enabled: bool
    free_credits: Figure
    credits_per_taka: Positive
    video_minutes: Positive
    video_credits: Figure
    photo_pages: Positive
    photo_credits: Figure
    min_topup_taka: Positive
    bkash_number: str = ""

    @field_validator("bkash_number", mode="before")
    @classmethod
    def _number(cls, value):
        if value is None or not str(value).strip():
            return ""
        try:
            phone = security.validate_phone(str(value).strip()[:20])
        except ValueError:
            raise ValueError("Enter a Bangladeshi mobile number for bKash, like 01712345678.") from None
        return "0" + phone.removeprefix("+880")


class ApproveBody(_Body):
    # What really arrived, when it differs from what the user wrote.
    taka: Optional[int] = Field(None, ge=1, le=credits.MAX_NUMBER)


class RejectBody(_Body):
    note: Optional[str] = None

    @field_validator("note", mode="before")
    @classmethod
    def _note(cls, value):
        return clean_note(value, label="Reason", max_length=200)


class AdjustBody(_Body):
    amount: int = Field(ge=-credits.MAX_NUMBER, le=credits.MAX_NUMBER)
    note: Optional[str] = None

    @field_validator("amount")
    @classmethod
    def _amount(cls, value):
        if value == 0:
            raise ValueError("Enter how many credits to add or take away.")
        return value

    @field_validator("note", mode="before")
    @classmethod
    def _note(cls, value):
        return clean_note(value, label="Note", max_length=200)


@router.get("/credits")
def credit_overview():
    today = security.local_today()
    first_day = today - timedelta(days=29)
    days = {row["day"]: row for row in credit_store.daily(
        since=security.local_midnight(first_day), tz=security.app_timezone_name(),
    )}
    series = [
        {
            "date": day.isoformat(),
            "used": days.get(day.isoformat(), {}).get("used", 0),
            "taka": days.get(day.isoformat(), {}).get("taka", 0),
        }
        for day in (first_day + timedelta(days=offset) for offset in range(30))
    ]
    top = storage.list_users(sort="credits_used", order="desc", page_size=5)["items"]
    limit = default_daily_limit()
    return {
        "rules": credits.rules().public(),
        "totals": credit_store.totals(),
        "today": {"used": series[-1]["used"], "taka": series[-1]["taka"]},
        "last_30_days": {
            "used": sum(row["used"] for row in series), "taka": sum(row["taka"] for row in series),
        },
        "daily": series[-14:],
        "top_users": [admin_user(user, limit, today) for user in top if user["credits_used"] > 0],
    }


@router.put("/credits/rules")
def save_rules(body: RulesBody):
    credits.save_rules(credits.CreditRules(**body.model_dump()))
    return {"rules": credits.rules().public()}


@router.get("/topups")
def list_topups(
    status: Optional[Literal["pending", "approved", "rejected", "all"]] = None,
    user_id: Optional[str] = Query(None, max_length=ID_MAX),
    q: Optional[str] = Query(None, max_length=100),
    page: int = Query(1, ge=1, le=100_000),
    page_size: int = Query(25, ge=1, le=credit_store.MAX_PAGE_SIZE),
):
    found = credit_store.list_topups(
        user_id=user_id or None, status=None if status in (None, "all") else status,
        q=q, page=page, page_size=page_size,
    )
    return {**found, "page": page, "page_size": page_size}


def _decided(outcome: str) -> dict:
    if outcome != "done":
        status, message = TOPUP_ANSWERS.get(outcome, (409, "This payment was already handled."))
        raise HTTPException(status_code=status, detail=message)
    return {"pending": credit_store.totals()["pending_topups"]}


@router.post("/topups/{topup_id}/approve")
def approve_topup(topup_id: Id, body: Optional[ApproveBody] = None):
    taka = body.taka if body else None
    given = None if taka is None else taka * credits.rules().credits_per_taka
    return _decided(credit_store.decide_topup(topup_id, approve=True, taka=taka, credits=given))


@router.post("/topups/{topup_id}/reject")
def reject_topup(topup_id: Id, body: Optional[RejectBody] = None):
    return _decided(credit_store.decide_topup(topup_id, approve=False, note=(body.note if body else None) or ""))


@router.get("/users/{user_id}/credits")
def user_ledger(user_id: Id, page: int = Query(1, ge=1, le=100_000), page_size: int = Query(20, ge=1, le=100)):
    return {**credit_store.list_entries(user_id, page=page, page_size=page_size), "page": page, "page_size": page_size}


@router.post("/users/{user_id}/credits")
def adjust_credits(user_id: Id, body: AdjustBody):
    try:
        credit_store.move_credits(user_id, body.amount, "adjust", note=body.note or "")
    except credit_store.UnknownAccount:
        raise HTTPException(status_code=404, detail="User not found.") from None
    except credit_store.NotEnoughCredits:
        raise HTTPException(status_code=400, detail="The balance can't go below zero.") from None
    return {"user": admin_user(storage.get_user_by_id(user_id), default_daily_limit())}
