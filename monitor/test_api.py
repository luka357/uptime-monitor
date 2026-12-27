from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from monitor.fetch import Answer
from monitor.models import Check, Site

TOKEN = "test-token"


@pytest.fixture
def site(db):
    """A saved Site that each test can use. `db` gives the test a fresh database."""
    return Site.objects.create(name="Spotly", url="https://example.com/")


@pytest.fixture
def token(monkeypatch):
    """Set RUN_CHECKS_TOKEN for one test only; pytest removes it afterwards."""
    monkeypatch.setenv("RUN_CHECKS_TOKEN", TOKEN)


def make_check(site, minutes_ago, is_up=True):
    """Save a Check with a fixed time, so 'newest first' doesn't depend on timing."""
    check = Check.objects.create(site=site, is_up=is_up, status_code=200, response_time_ms=100)
    # checked_at uses auto_now_add, so create() ignores a value; update() sets it.
    Check.objects.filter(pk=check.pk).update(checked_at=timezone.now() - timedelta(minutes=minutes_ago))
    return check


# --- GET /api/sites/ and /api/sites/<id>/checks/ ---


def test_sites_list_returns_sites(client, site):
    response = client.get("/api/sites/")

    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 1
    assert data["results"][0]["name"] == "Spotly"


def test_site_checks_are_newest_first_and_only_for_that_site(client, site):
    old = make_check(site, minutes_ago=10)
    new = make_check(site, minutes_ago=1)
    other_site = Site.objects.create(name="Other", url="https://other.example.com/")
    make_check(other_site, minutes_ago=5)

    response = client.get(f"/api/sites/{site.pk}/checks/")

    assert response.status_code == 200
    ids = [c["id"] for c in response.json()["results"]]
    assert ids == [new.pk, old.pk]


def test_site_checks_404_for_unknown_site(client, db):
    response = client.get("/api/sites/999/checks/")

    assert response.status_code == 404


def test_site_checks_are_paginated(client, site):
    for i in range(51):
        make_check(site, minutes_ago=i)

    data = client.get(f"/api/sites/{site.pk}/checks/").json()

    assert data["count"] == 51
    assert len(data["results"]) == 50
    assert data["next"] is not None


# --- GET /api/sites/<id>/status/ ---


def test_status_uptime_counts_only_last_24_hours(client, site):
    make_check(site, minutes_ago=50, is_up=True)
    make_check(site, minutes_ago=40, is_up=False)
    make_check(site, minutes_ago=30, is_up=True)
    newest = make_check(site, minutes_ago=5, is_up=True)
    make_check(site, minutes_ago=60 * 48, is_up=False)  # 2 days old: not counted

    data = client.get(f"/api/sites/{site.pk}/status/").json()

    assert data["days"] == 1
    assert data["checks_counted"] == 4
    assert data["uptime_percent"] == 75.0  # 3 up out of 4
    assert data["latest"]["id"] == newest.pk


def test_status_with_days_param_counts_older_checks(client, site):
    make_check(site, minutes_ago=5, is_up=True)
    make_check(site, minutes_ago=60 * 48, is_up=False)

    data = client.get(f"/api/sites/{site.pk}/status/?days=7").json()

    assert data["checks_counted"] == 2
    assert data["uptime_percent"] == 50.0


def test_status_with_no_checks_is_unknown_not_zero(client, site):
    data = client.get(f"/api/sites/{site.pk}/status/").json()

    assert data["uptime_percent"] is None
    assert data["latest"] is None
    assert data["checks_counted"] == 0


@pytest.mark.parametrize("days", ["abc", "0", "31", "-1"])
def test_status_rejects_bad_days(client, site, days):
    response = client.get(f"/api/sites/{site.pk}/status/?days={days}")

    assert response.status_code == 400


# --- POST /api/run-checks/ ---


def test_run_checks_rejects_missing_token(client, site, token):
    response = client.post("/api/run-checks/")

    assert response.status_code == 401
    assert Check.objects.count() == 0


def test_run_checks_rejects_wrong_token(client, site, token):
    response = client.post("/api/run-checks/", HTTP_AUTHORIZATION="Bearer wrong")

    assert response.status_code == 401
    assert Check.objects.count() == 0


def test_run_checks_rejects_everyone_when_token_not_set(client, site, monkeypatch):
    # The server forgot to set RUN_CHECKS_TOKEN: an empty token must NOT get in.
    monkeypatch.delenv("RUN_CHECKS_TOKEN", raising=False)

    response = client.post("/api/run-checks/", HTTP_AUTHORIZATION="Bearer ")

    assert response.status_code == 401
    assert Check.objects.count() == 0


@patch("monitor.checks.fetch")
def test_run_checks_with_right_token_checks_sites(mock_fetch, client, site, token):
    mock_fetch.return_value = Answer(200, first_ms=80, total_ms=100)

    response = client.post("/api/run-checks/", HTTP_AUTHORIZATION=f"Bearer {TOKEN}")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["is_up"] is True
    assert Check.objects.count() == 1


def test_run_checks_does_not_allow_get(client, site, token):
    response = client.get("/api/run-checks/", HTTP_AUTHORIZATION=f"Bearer {TOKEN}")

    assert response.status_code == 405


# --- GET /api/sites/<id>/history/ ---


def make_check_at(site, when, is_up=True, ms=100):
    """Save a Check at an exact time (when), with a given response time."""
    check = Check.objects.create(
        site=site, is_up=is_up, status_code=200 if is_up else 500,
        response_time_ms=ms if is_up else None,
    )
    Check.objects.filter(pk=check.pk).update(checked_at=when)
    return check


def test_history_one_day_has_one_point_per_check_oldest_first(client, site):
    now = timezone.now().replace(second=0, microsecond=0)
    make_check_at(site, now - timedelta(minutes=5), ms=300)
    make_check_at(site, now - timedelta(minutes=10), ms=200)
    make_check_at(site, now - timedelta(days=2))  # too old for days=1
    other_site = Site.objects.create(name="Other", url="https://other.example.com/")
    make_check_at(other_site, now - timedelta(minutes=7))  # another site's check

    data = client.get(f"/api/sites/{site.pk}/history/").json()

    assert data["days"] == 1
    assert data["bucket"] == "minute"
    assert [p["avg_response_ms"] for p in data["points"]] == [200, 300]  # oldest first


def test_history_groups_checks_into_hours_for_longer_ranges(client, site):
    # Three checks inside the same hour, two days ago: one point.
    hour = (timezone.now() - timedelta(days=2)).replace(minute=0, second=0, microsecond=0)
    make_check_at(site, hour + timedelta(minutes=5), ms=100)
    make_check_at(site, hour + timedelta(minutes=20), ms=300)
    make_check_at(site, hour + timedelta(minutes=40), is_up=False)

    data = client.get(f"/api/sites/{site.pk}/history/?days=7").json()

    assert data["bucket"] == "hour"
    assert len(data["points"]) == 1
    point = data["points"][0]
    assert point["checks"] == 3
    assert point["down"] == 1
    assert point["avg_response_ms"] == 200  # only the two up checks are averaged


def test_history_all_down_bucket_has_no_average(client, site):
    make_check_at(site, timezone.now() - timedelta(minutes=5), is_up=False)

    point = client.get(f"/api/sites/{site.pk}/history/").json()["points"][0]

    assert point["down"] == 1
    assert point["avg_response_ms"] is None  # unknown, not 0


def test_history_with_no_checks_is_empty(client, site):
    data = client.get(f"/api/sites/{site.pk}/history/").json()

    assert data["points"] == []


@pytest.mark.parametrize("days", ["abc", "0", "31"])
def test_history_rejects_bad_days(client, site, days):
    response = client.get(f"/api/sites/{site.pk}/history/?days={days}")

    assert response.status_code == 400


def test_history_404_for_unknown_site(client, db):
    assert client.get("/api/sites/999/history/").status_code == 404


def test_health_answers_without_the_database(client):
    # No `db` fixture here: pytest-django fails this test if the view ever uses the database.
    response = client.get("/api/health/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
