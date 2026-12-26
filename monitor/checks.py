import logging
import ssl
import time

import certifi
import requests
from urllib3.exceptions import NameResolutionError

from .alerts import notify_if_status_changed
from .models import Check, Site

logger = logging.getLogger(__name__)

# How long to wait for a site before we call it "down" (in seconds).
TIMEOUT_SECONDS = 10


def is_up_status(status_code):
    """Return True if this HTTP status code means the site is working."""
    # 2xx = success, 3xx = redirect: both "up".
    # 4xx = client error, 5xx = server error: both "down".
    return 200 <= status_code < 400


def explain_error(exc):
    """Say in a few words why we got no answer. People read this in Discord and on the page."""
    # The order matters: a timeout while connecting is also a ConnectionError, and so is an SSLError.
    if isinstance(exc, requests.Timeout):
        return f"no answer within {TIMEOUT_SECONDS} seconds"
    if isinstance(exc, requests.exceptions.SSLError):
        return "secure connection (HTTPS) failed"
    if isinstance(exc, requests.TooManyRedirects):
        return "too many redirects"
    if isinstance(exc, requests.ConnectionError):
        # requests hides the exact reason one level deeper, in the error it was made from.
        reason = getattr(exc.args[0], "reason", None) if exc.args else None
        return "address not found" if isinstance(reason, NameResolutionError) else "could not connect"
    return "the request failed"


def check_site(site):
    """Ping one site once, save the result, alert on up/down changes, and return the Check."""
    previous = site.checks.first()  # the newest earlier check, or None for a new site
    check = save_check(site)
    notify_if_status_changed(site, previous, check)
    return check


def save_check(site):
    """Request the site's URL once and save the result as a Check row."""
    start = time.perf_counter()
    try:
        response = requests.get(site.url, timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        # No HTTP response at all: DNS failure, refused connection, timeout, bad SSL...
        # The full technical text goes to the server's log, for the developer.
        logger.warning("Check of %s failed: %s", site.name, exc)
        return Check.objects.create(site=site, is_up=False, error=explain_error(exc))

    elapsed_ms = int((time.perf_counter() - start) * 1000)
    # response.elapsed stops when the answer begins. A big difference: the rest of the page came late.
    first_ms = response.elapsed.total_seconds() * 1000
    logger.info("Timing %s: answer began after %d ms, complete after %d ms", site.name, first_ms, elapsed_ms)
    up = is_up_status(response.status_code)
    return Check.objects.create(
        site=site,
        is_up=up,
        status_code=response.status_code,
        response_time_ms=elapsed_ms,
        error="" if up else f"HTTP {response.status_code}",
    )


def log_own_speed():
    """Time a small fixed task (reading the HTTPS certificates) that uses only our own computer.

    It normally takes about 10 ms. If it is much slower at the start of a run, a slow first check
    is probably our fault and not the website's.
    """
    start = time.perf_counter()
    ssl.create_default_context(cafile=certifi.where())
    logger.info("Timing our own computer: %d ms", (time.perf_counter() - start) * 1000)


def check_all_sites():
    """Run check_site for every active site. The scheduler calls this."""
    log_own_speed()
    return [check_site(site) for site in Site.objects.filter(is_active=True)]
