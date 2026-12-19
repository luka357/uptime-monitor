import time

import requests

from .alerts import notify_if_status_changed
from .models import Check, Site

# How long to wait for a site before we call it "down" (in seconds).
TIMEOUT_SECONDS = 10


def is_up_status(status_code):
    """Return True if this HTTP status code means the site is working."""
    # 2xx = success, 3xx = redirect: both "up".
    # 4xx = client error, 5xx = server error: both "down".
    return 200 <= status_code < 400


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
        return Check.objects.create(
            site=site,
            is_up=False,
            error=str(exc)[:1000],
        )

    elapsed_ms = int((time.perf_counter() - start) * 1000)
    up = is_up_status(response.status_code)
    return Check.objects.create(
        site=site,
        is_up=up,
        status_code=response.status_code,
        response_time_ms=elapsed_ms,
        error="" if up else f"HTTP {response.status_code}",
    )


def check_all_sites():
    """Run check_site for every active site. The scheduler will call this."""
    return [check_site(site) for site in Site.objects.filter(is_active=True)]
