# backend/routers/credits.py
#
#   GET  /credits          — prices, balance, and this account's top-ups
#   GET  /credits/history  — every change of the balance, newest first
#   GET  /credits/prices   — the prices alone, for visitors who are signed out
#   POST /credits/topups   — "I sent you money by bKash": waits for the admin
#
# Money never passes through this server. People send it with the bKash app
# and report the transaction ID here; the admin compares it with their own
# bKash statement and approves it (routers/admin_credits.py), which adds the
# credits.

import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator

import credit_store
import credits
import dependencies
import security

router = APIRouter(prefix="/credits", tags=["credits"])

TOPUPS_PER_USER = (10, 3600)
MAX_WAITING_TOPUPS = 3
MAX_TOPUP_TAKA = 25_000  # bKash's own limit for one Send Money

NOT_OPEN_MESSAGE = "Top-ups are not available yet. Please contact the administrator."
DUPLICATE_MESSAGE = "This transaction ID was already sent in."
WAITING_MESSAGE = "You already have payments waiting for approval. Please wait until they are checked."


class TopupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    taka: int = Field(ge=1, le=MAX_TOPUP_TAKA)
    sender: str
    trx_id: str

    @field_validator("sender", mode="before")
    @classmethod
    def _sender(cls, value):
        try:
            return security.validate_phone(
                dependencies.capped(value, dependencies.PHONE_INPUT_MAX, "Phone number")
            )
        except ValueError:
            raise ValueError("Enter the bKash number you sent the money from.") from None

    @field_validator("trx_id", mode="before")
    @classmethod
    def _trx_id(cls, value):
        text = re.sub(r"\s+", "", value).upper() if isinstance(value, str) else ""
        if not re.fullmatch(r"[A-Z0-9]{8,12}", text):
            raise ValueError("The transaction ID has 10 letters and digits, like BGR4K7M2QX.")
        return text


def _on() -> credits.CreditRules:
    rules = credits.rules()
    if not rules.enabled:
        raise HTTPException(status_code=404, detail="Credits are turned off.")
    return rules


@router.get("/prices")
def prices():
    rules = credits.rules()
    public = rules.public()
    # The number to pay to is for people with an account.
    public.pop("bkash_number")
    return public


@router.get("")
def overview(user: dict = Depends(dependencies.require_user)):
    rules = _on()
    return {
        "rules": rules.public(),
        **dependencies.credits_payload(user),
        "topups": credit_store.list_topups(user_id=user["id"], page_size=10)["items"],
    }


@router.get("/history")
def history(
    page: int = Query(1, ge=1, le=100_000),
    page_size: int = Query(20, ge=1, le=credit_store.MAX_PAGE_SIZE),
    user: dict = Depends(dependencies.require_user),
):
    _on()
    return {**credit_store.list_entries(user["id"], page=page, page_size=page_size), "page": page, "page_size": page_size}


@router.post("/topups", status_code=201)
def report_topup(body: TopupRequest, user: dict = Depends(dependencies.require_user)):
    rules = _on()
    if not rules.bkash_number:
        raise HTTPException(status_code=409, detail=NOT_OPEN_MESSAGE)
    if body.taka < rules.min_topup_taka:
        raise HTTPException(status_code=400, detail=f"The smallest top-up is {rules.min_topup_taka} taka.")
    dependencies.limit_rule(
        "topups", user["id"], TOPUPS_PER_USER, "Too many requests, try again in {wait}.",
    )
    with dependencies.user_lock(user["id"]):
        waiting = credit_store.list_topups(user_id=user["id"], status="pending", page_size=1)["total"]
        if waiting >= MAX_WAITING_TOPUPS:
            raise HTTPException(status_code=409, detail=WAITING_MESSAGE)
        try:
            topup = credit_store.add_topup(
                user_id=user["id"],
                identifier=user.get("identifier") or user.get("email") or "",
                taka=body.taka,
                credits=body.taka * rules.credits_per_taka,
                sender=body.sender,
                trx_id=body.trx_id,
            )
        except credit_store.DuplicateTransaction:
            raise HTTPException(status_code=409, detail=DUPLICATE_MESSAGE) from None
    return {"topup": topup}
