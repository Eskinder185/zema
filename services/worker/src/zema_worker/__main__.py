import logging
import sys

from zema_api.config import get_settings
from zema_api.db import get_sessionmaker
from zema_api.jobs.queue import queue_from_settings
from zema_worker.worker import Worker


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    queue = queue_from_settings()
    if queue is None:
        logging.error("ZEMA_REDIS_URL is not configured; the worker needs Redis (see DEPLOYMENT.md)")
        return 2
    logging.info("environment=%s", get_settings().env)
    Worker(queue, get_sessionmaker()).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
