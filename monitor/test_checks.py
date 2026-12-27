from unittest.mock import patch

import pytest

from monitor.checks import check_all_sites, check_site, is_up_status, save_answer
from monitor.fetch import Answer
from monitor.models import Check, Site


@pytest.fixture
def site(db):
    """A saved Site that each test can use. `db` gives the test a fresh database."""
    return Site.objects.create(name="Spotly", url="https://example.com/")


@pytest.mark.parametrize(
    "code, expected",
    [(200, True), (204, True), (301, True), (399, True), (400, False), (404, False), (500, False), (503, False)],
)
def test_is_up_status(code, expected):
    assert is_up_status(code) is expected


@patch("monitor.checks.fetch")
def test_check_site_saves_up_check_for_200(mock_fetch, site):
    mock_fetch.return_value = Answer(200, first_ms=80, total_ms=100)

    check = check_site(site)

    assert check.is_up is True
    assert check.status_code == 200
    assert check.response_time_ms is not None
    assert check.error == ""
    assert Check.objects.count() == 1


@patch("monitor.checks.fetch")
def test_check_site_saves_down_check_for_500(mock_fetch, site):
    mock_fetch.return_value = Answer(500, first_ms=80, total_ms=100)

    check = check_site(site)

    assert check.is_up is False
    assert check.status_code == 500
    assert check.error == "HTTP 500"


@patch("monitor.checks.fetch")
def test_check_site_saves_down_check_without_an_answer(mock_fetch, site):
    mock_fetch.return_value = Answer(error="could not connect")

    check = check_site(site)

    assert check.is_up is False
    assert check.status_code is None
    assert check.response_time_ms is None
    assert check.error == "could not connect"


@patch("monitor.checks.fetch")
def test_check_all_sites_skips_inactive_sites(mock_fetch, site):
    mock_fetch.return_value = Answer(200, first_ms=80, total_ms=100)
    Site.objects.create(name="Old", url="https://old.example.com/", is_active=False)

    checks = check_all_sites()

    assert len(checks) == 1
    assert checks[0].site == site


@patch("monitor.checks.fetch")
def test_check_all_sites_logs_who_was_slow(mock_fetch, site, caplog):
    mock_fetch.return_value = Answer(200, first_ms=80, total_ms=100)

    with caplog.at_level("INFO"):
        check_all_sites()

    assert "Timing our own computer: " in caplog.text
    assert "Timing Spotly: " in caplog.text


@pytest.mark.django_db(transaction=True)
@patch("monitor.checks.fetch")
def test_a_site_deleted_during_the_run_does_not_stop_the_others(mock_fetch):
    gone = Site.objects.create(name="Gone", url="https://gone.example/")
    Site.objects.create(name="Spotly", url="https://example.com/")
    mock_fetch.return_value = Answer(200, first_ms=80, total_ms=100)

    def delete_first(site, answer):
        if site == gone:
            Site.objects.filter(pk=gone.pk).delete()
        return save_answer(site, answer)

    with patch("monitor.checks.save_answer", delete_first):
        checks = check_all_sites()

    assert [check.site.name for check in checks] == ["Spotly"]
