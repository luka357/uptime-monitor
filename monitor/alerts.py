import logging
import os

import requests

logger = logging.getLogger(__name__)

# How long to wait for Discord before giving up (in seconds).
TIMEOUT_SECONDS = 10


def status_changed(previous, check):
    """Return True if this check is a change worth alerting about: up→down or down→up."""
    # A brand-new site (no earlier check) counts as "was up":
    # starting down sends an alert, starting up stays quiet.
    was_up = previous.is_up if previous else True
    return was_up != check.is_up


def alert_message(site, check):
    """The text we post to Discord for this check: what happened, then the address."""
    link = f"<{site.url}>"  # < > tells Discord not to add a big preview of the page
    if check.is_up:
        return f"🟢 {site.name} is back UP ({check.status_code}, {check.response_time_ms} ms)\n{link}"
    return f"🔴 {site.name} is DOWN: {check.error}\n{link}"


def send_discord_message(text):
    """Post text to the Discord channel. Return True if Discord accepted it."""
    url = os.environ.get("DISCORD_WEBHOOK_URL", "")
    if not url:
        logger.warning("DISCORD_WEBHOOK_URL is not set; alert not sent: %s", text)
        return False
    try:
        response = requests.post(
            url,
            # allowed_mentions: never let text like "@everyone" ping the whole server.
            json={"content": text, "allowed_mentions": {"parse": []}},
            timeout=TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        # Discord down or unreachable: log it, but never break the checks.
        logger.warning("Discord alert failed: %s", exc)
        return False
    if not response.ok:
        logger.warning("Discord rejected the alert: HTTP %s", response.status_code)
    return response.ok


def notify_if_status_changed(site, previous, check):
    """Send an alert only when the site's state changed since the previous check."""
    if site.owner_id is not None:
        return  # our Discord channel is only for our own sites; users get their own alerts later
    if status_changed(previous, check):
        send_discord_message(alert_message(site, check))
