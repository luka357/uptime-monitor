from datetime import timedelta
from unittest.mock import Mock, patch

import pytest
import requests

from monitor.alerts import alert_message, send_discord_message, status_changed
from monitor.checks import check_site
from monitor.models import Site

WEBHOOK = "https://discord.example/webhook"


@pytest.fixture
def site(db):
    """A saved Site that each test can use. `db` gives the test a fresh database."""
    return Site.objects.create(name="Spotly", url="https://example.com/")


# --- status_changed: when do we alert? ---


@pytest.mark.parametrize(
    "previous_up, now_up, expected",
    [
        (None, True, False),   # new site, starts up: quiet
        (None, False, True),   # new site, starts down: alert
        (True, True, False),   # still up: quiet
        (True, False, True),   # went down: alert
        (False, False, False), # still down: quiet (no spam)
        (False, True, True),   # recovered: alert
    ],
)
def test_status_changed(previous_up, now_up, expected):
    previous = None if previous_up is None else Mock(is_up=previous_up)

    assert status_changed(previous, Mock(is_up=now_up)) is expected


def test_alert_message_for_down_and_up(site):
    down = Mock(is_up=False, error="HTTP 500")
    up = Mock(is_up=True, status_code=200, response_time_ms=539)

    assert alert_message(site, down) == "🔴 Spotly is DOWN: HTTP 500\n<https://example.com/>"
    assert alert_message(site, up) == "🟢 Spotly is back UP (200, 539 ms)\n<https://example.com/>"


# --- check_site sends one alert per change, not one per check ---


@patch("monitor.alerts.send_discord_message")
@patch("monitor.checks.requests.get")
def test_check_site_alerts_once_per_change(mock_get, mock_send, site):
    # up, down, down, down, up: should alert twice (DOWN, then UP)
    mock_get.side_effect = [Mock(status_code=code, elapsed=timedelta(0)) for code in (200, 500, 500, 500, 200)]

    for _ in range(5):
        check_site(site)

    messages = [c.args[0] for c in mock_send.call_args_list]
    assert len(messages) == 2
    assert messages[0].startswith("🔴 Spotly is DOWN")
    assert messages[1].startswith("🟢 Spotly is back UP")


# --- send_discord_message: talking to Discord ---


@patch("monitor.alerts.requests.post")
def test_send_skips_when_webhook_not_set(mock_post):
    assert send_discord_message("hello") is False
    mock_post.assert_not_called()


@patch("monitor.alerts.requests.post")
def test_send_posts_json_to_webhook(mock_post, monkeypatch):
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    mock_post.return_value = Mock(ok=True)

    assert send_discord_message("hello") is True
    mock_post.assert_called_once_with(
        WEBHOOK,
        json={"content": "hello", "allowed_mentions": {"parse": []}},
        timeout=10,
    )


@patch("monitor.alerts.requests.post")
def test_send_returns_false_when_discord_is_unreachable(mock_post, monkeypatch):
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    mock_post.side_effect = requests.ConnectionError("no route")

    assert send_discord_message("hello") is False


@patch("monitor.alerts.requests.post")
@patch("monitor.checks.requests.get")
def test_check_is_saved_even_if_discord_fails(mock_get, mock_post, site, monkeypatch):
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    mock_get.return_value = Mock(status_code=500, elapsed=timedelta(0))  # down → tries to alert
    mock_post.side_effect = requests.ConnectionError("no route")

    check = check_site(site)

    assert check.pk is not None
    assert check.is_up is False
