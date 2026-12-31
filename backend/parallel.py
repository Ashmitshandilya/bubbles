"""Run independent database reads side by side. Each read is a network round trip to Supabase, so reading N things one after another
costs N trips of waiting where one trip's worth is enough."""
from __future__ import annotations

import contextvars
import threading
from concurrent.futures import ThreadPoolExecutor, wait
from typing import Any, Callable

# Cache warming that nobody is waiting for. A thread per person would be thousands of threads on a busy day, so there are four, and a
# short queue: past that the warm-up is skipped and the next message asks again.
_WARMERS = ThreadPoolExecutor(max_workers=4, thread_name_prefix="warm")
_WARM_ROOM = threading.BoundedSemaphore(100)


def later(fn: Callable[..., Any], *args: Any) -> bool:
    """Runs ``fn`` in the background. False when too much is already waiting (the caller then forgets it had started)."""
    if not _WARM_ROOM.acquire(blocking=False):
        return False

    def run() -> None:
        try:
            fn(*args)
        finally:
            _WARM_ROOM.release()

    _WARMERS.submit(contextvars.copy_context().run, run)   # the request's time zone and other context go with it, so a warmed cache uses their days
    return True


# Shared threads for those reads. A new set per request was about thirty threads for every open of Today, so a busy moment meant thousands of
# them, all queueing for the same database connections. Two levels, because a read may itself read side by side: the outer level may
# wait on the inner one, the inner one never waits on a pool, so they cannot lock each other up.
_READERS = (ThreadPoolExecutor(max_workers=96, thread_name_prefix="read"), ThreadPoolExecutor(max_workers=32, thread_name_prefix="read-inner"))
_DEPTH: contextvars.ContextVar[int] = contextvars.ContextVar("read_depth", default=0)


def together(*jobs: Callable[[], Any]) -> list[Any]:
    """Results in the order of ``jobs``. The caller's context (request time zone) travels with each job; an error in any job is raised
    here, after the others have finished, like in a plain sequential call."""
    depth = _DEPTH.get()
    if len(jobs) == 1 or depth >= len(_READERS):
        return [job() for job in jobs]
    futures = []
    for job in jobs:
        context = contextvars.copy_context()
        context.run(_DEPTH.set, depth + 1)
        futures.append(_READERS[depth].submit(context.run, job))
    wait(futures)   # nothing is left running behind the caller's back, even when one of them failed
    return [f.result() for f in futures]
