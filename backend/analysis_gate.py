"""How many lookups of one kind (videos, photos) run at once.

The rest wait their turn on the event loop, never in a worker thread: a
thread blocked on a lock holds one of the few shared worker threads, and a
dozen people analysing at once would then stall every other request (sign-in,
database calls) too.
"""

import asyncio
import contextlib

from dependencies import too_many_requests

VIDEOS_BUSY_MESSAGE = "Lots of people are getting videos right now. Please try again in {wait}."


class AnalysisGate:
    """A few slots and a line in front of them.

    Past `max_waiting` people in line, a new lookup is turned away at once
    with a 429 instead of waiting for minutes.
    """

    def __init__(self, slots: int, max_waiting: int, busy_message: str = VIDEOS_BUSY_MESSAGE):
        self._slots = asyncio.Semaphore(slots)
        self._busy_message = busy_message
        self.max_waiting = max_waiting
        self.waiting = 0

    @property
    def is_taken(self) -> bool:
        """Every slot is in use: the next one has to wait."""
        return self._slots.locked()

    def check(self) -> None:
        """Raise the 429 when the line is full."""
        if self._slots.locked() and self.waiting >= self.max_waiting:
            raise too_many_requests(self._busy_message, 30)

    @contextlib.asynccontextmanager
    async def turn(self):
        self.check()
        self.waiting += 1
        try:
            await self._slots.acquire()
        finally:
            self.waiting -= 1
        try:
            yield
        finally:
            self._slots.release()
