from unittest.mock import Mock, patch

import pytest
import requests

from monitor.checks import check_all_sites, check_site, is_up_status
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


@patch("monitor.checks.requests.get")
def test_check_site_saves_up_check_for_200(mock_get, site):
    mock_get.return_value = Mock(status_code=200)

    check = check_site(site)

    assert check.is_up is True
    assert check.status_code == 200
    assert check.response_time_ms is not None
    assert check.error == ""
    assert Check.objects.count() == 1


@patch("monitor.checks.requests.get")
def test_check_site_saves_down_check_for_500(mock_get, site):
    mock_get.return_value = Mock(status_code=500)

    check = check_site(site)

    assert check.is_up is False
    assert check.status_code == 500
    assert check.error == "HTTP 500"


@patch("monitor.checks.requests.get")
def test_check_site_saves_down_check_on_timeout(mock_get, site):
    mock_get.side_effect = requests.Timeout("timed out")

    check = check_site(site)

    assert check.is_up is False
    assert check.status_code is None
    assert check.response_time_ms is None
    assert "timed out" in check.error


@patch("monitor.checks.requests.get")
def test_check_site_saves_down_check_on_connection_error(mock_get, site):
    mock_get.side_effect = requests.ConnectionError("name not resolved")

    check = check_site(site)

    assert check.is_up is False
    assert "name not resolved" in check.error


@patch("monitor.checks.requests.get")
def test_check_site_uses_a_timeout(mock_get, site):
    mock_get.return_value = Mock(status_code=200)

    check_site(site)

    mock_get.assert_called_once_with(site.url, timeout=10)


@patch("monitor.checks.requests.get")
def test_check_all_sites_skips_inactive_sites(mock_get, site):
    mock_get.return_value = Mock(status_code=200)
    Site.objects.create(name="Old", url="https://old.example.com/", is_active=False)

    checks = check_all_sites()

    assert len(checks) == 1
    assert checks[0].site == site
