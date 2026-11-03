"""Background worker: `python -m app.workers.run`.

Processes due jobs, re-queues jobs whose worker died (expired lease), and purges expired tokens,
rate-limit buckets, retained audio and old job rows. Stops cleanly on SIGINT/SIGTERM after the
current job.
"""
import logging
import signal
import time

import app.models  # noqa: F401  (register every table)
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import SessionLocal
from app.services import jobs

logger = logging.getLogger("learneasy.worker")
REAP_EVERY_SECONDS = 30
PURGE_EVERY_SECONDS = 3600


class Worker:
    def __init__(self) -> None:
        self.running = True
        self.last_reap = 0.0
        self.last_purge = 0.0

    def stop(self, *_args) -> None:
        logger.info("worker_stopping")
        self.running = False

    def tick(self) -> int:
        now = time.monotonic()
        if now - self.last_reap >= REAP_EVERY_SECONDS:
            with SessionLocal() as db:
                if reaped := jobs.reap_expired_leases(db):
                    logger.info("jobs_reaped count=%s", reaped)
            self.last_reap = now
        if now - self.last_purge >= PURGE_EVERY_SECONDS:
            with SessionLocal() as db:
                jobs.purge_retained_data(db)
            self.last_purge = now
        return jobs.run_due_jobs()

    def run(self) -> None:
        poll = get_settings().worker_poll_seconds
        idle = poll
        logger.info("worker_started")
        while self.running:
            processed = self.tick()
            idle = poll if processed else min(idle * 2, 5.0)
            time.sleep(idle if self.running else 0)


def main() -> None:
    configure_logging()
    worker = Worker()
    signal.signal(signal.SIGINT, worker.stop)
    signal.signal(signal.SIGTERM, worker.stop)
    worker.run()


if __name__ == "__main__":
    main()
