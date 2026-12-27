import logging
import ssl
import time
from concurrent.futures import ThreadPoolExecutor

import certifi
from django.db import IntegrityError, transaction

from .alerts import notify_if_status_changed
from .fetch import fetch
from .models import Check, Site

logger = logging.getLogger(__name__)

# How many websites we open at the same time, so a slow one doesn't hold up the others.
WORKERS = 8


def is_up_status(status_code):
    """Return True if this HTTP status code means the site is working."""
    # 2xx = success, 3xx = redirect: both "up".
    # 4xx = client error, 5xx = server error: both "down".
    return 200 <= status_code < 400


def check_site(site):
    """Open one site, save the result, alert on up/down changes, and return the Check."""
    return save_answer(site, fetch(site.url))


def save_answer(site, answer):
    """Save what we learned as a Check, and send an alert if the site went down or came back."""
    previous = site.checks.first()  # the newest earlier check, or None for a new site
    if answer.status_code is None:
        check = Check.objects.create(site=site, is_up=False, error=answer.error)
    else:
        # A big difference between the two: the rest of the page came late.
        logger.info("Timing %s: answer began after %d ms, complete after %d ms",
                    site.name, answer.first_ms, answer.total_ms)
        up = is_up_status(answer.status_code)
        check = Check.objects.create(
            site=site,
            is_up=up,
            status_code=answer.status_code,
            response_time_ms=answer.total_ms,
            error="" if up else f"HTTP {answer.status_code}",
        )
    notify_if_status_changed(site, previous, check)
    return check


def log_own_speed():
    """Time a small fixed task (reading the HTTPS certificates) that uses only our own computer.

    It normally takes about 10 ms. If it is much slower at the start of a run, a slow first check
    is probably our fault and not the website's.
    """
    start = time.perf_counter()
    ssl.create_default_context(cafile=certifi.where())
    logger.info("Timing our own computer: %d ms", (time.perf_counter() - start) * 1000)


def check_all_sites():
    """Check every active site. The scheduler calls this."""
    log_own_speed()
    sites = list(Site.objects.filter(is_active=True))
    checks = []
    # The threads only open websites. Saving happens here, so they need no database connections.
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for site, answer in zip(sites, pool.map(fetch, [site.url for site in sites])):
            try:
                with transaction.atomic():
                    check = save_answer(site, answer)
                checks.append(check)
            except IntegrityError:
                logger.info("Site %d was deleted while we checked it", site.pk)
    return checks
