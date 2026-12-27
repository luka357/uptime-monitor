from unittest.mock import patch

import pytest
from django.contrib.auth.models import User
from django.core.cache import cache
from rest_framework.test import APIClient

from monitor.checks import check_site
from monitor.fetch import Answer
from monitor.models import Site

OK = Answer(200, first_ms=80, total_ms=100)
NEW = {"name": "My shop", "url": "https://shop.example/"}


@pytest.fixture(autouse=True)
def website(settings):
    """No test opens a real website: this is what "opening" one answers."""
    cache.clear()  # the limits count in the cache
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    with patch("monitor.views.fetch", return_value=OK) as mock_fetch:
        yield mock_fetch


@pytest.fixture
def guja(db):
    return User.objects.create_user("guja")


@pytest.fixture
def nino(db):
    return User.objects.create_user("nino")


@pytest.fixture
def demo(db):
    return Site.objects.create(name="Spotly", url="https://example.com/")


def client_of(user=None):
    client = APIClient()
    if user:
        client.force_login(user)
    return client


def add(user, **changes):
    return client_of(user).post("/api/sites/", {**NEW, **changes}, format="json")


def names(client):
    return [site["name"] for site in client.get("/api/sites/").json()["results"]]


def test_add_a_site_and_check_it_at_once(guja):
    response = add(guja)

    assert response.status_code == 201
    assert response.json()["is_mine"] is True
    site = Site.objects.get()
    assert site.owner == guja
    assert site.checks.get().is_up is True


def test_everybody_sees_the_demo_but_only_the_owner_sees_a_site(guja, nino, demo):
    add(guja)

    assert names(client_of(guja)) == ["My shop", "Spotly"]  # my own first
    assert names(client_of(nino)) == ["Spotly"]
    assert names(client_of()) == ["Spotly"]


@pytest.mark.parametrize("path", ["", "status/", "history/", "checks/"])
def test_other_people_cannot_open_a_site_by_its_number(guja, nino, path):
    number = add(guja).json()["id"]

    assert client_of(guja).get(f"/api/sites/{number}/{path}").status_code == 200
    assert client_of(nino).get(f"/api/sites/{number}/{path}").status_code == 404
    assert client_of().get(f"/api/sites/{number}/{path}").status_code == 404


def test_only_the_owner_can_delete(guja, nino, demo):
    number = add(guja).json()["id"]

    assert client_of(nino).delete(f"/api/sites/{number}/").status_code == 404
    assert client_of().delete(f"/api/sites/{number}/").status_code == 403
    assert client_of(guja).delete(f"/api/sites/{demo.pk}/").status_code == 404
    assert Site.objects.count() == 2

    assert client_of(guja).delete(f"/api/sites/{number}/").status_code == 204
    assert Site.objects.get() == demo


def test_visitors_cannot_add(db):
    assert add(None).status_code == 403
    assert not Site.objects.exists()


def test_other_websites_cannot_add_for_a_user(guja):
    client = APIClient(enforce_csrf_checks=True)
    client.force_login(guja)

    assert client.post("/api/sites/", NEW, format="json").status_code == 403


def test_nobody_can_choose_another_owner(guja, nino):
    add(guja, owner=nino.pk, is_active=False)

    site = Site.objects.get()
    assert site.owner == guja
    assert site.is_active


def test_at_most_three_sites(guja, nino, website):
    for _ in range(3):
        assert add(guja).status_code == 201
    website.reset_mock()

    response = add(guja)

    assert response.status_code == 400
    assert "at most 3" in str(response.json())
    website.assert_not_called()
    assert add(nino).status_code == 201


def test_the_server_can_be_full(guja, nino, monkeypatch):
    monkeypatch.setattr("monitor.views.MAX_USER_SITES", 1)
    add(guja)

    assert add(nino).status_code == 400


def test_adding_too_often_is_stopped(guja, website):
    website.return_value = Answer(error="address not found")
    for _ in range(20):
        assert add(guja).status_code == 400

    assert add(guja).status_code == 429


@pytest.mark.parametrize("url", [
    "", "shop", "ftp://shop.example/", "file:///etc/passwd", "javascript:alert(1)",
    "https://me:secret@shop.example/", "http://shop.example:5432/", "http://shop.example:99999/",
])
def test_bad_addresses_are_refused_without_opening_them(guja, website, url):
    response = add(guja, url=url)

    assert response.status_code == 400
    assert "url" in response.json()
    website.assert_not_called()


@pytest.mark.parametrize("error", ["private address", "address not found"])
def test_useless_addresses_are_not_saved(guja, website, error):
    website.return_value = Answer(error=error)

    response = add(guja)

    assert response.status_code == 400
    assert "url" in response.json()
    assert not Site.objects.exists()


def test_a_site_that_is_down_can_be_added(guja, website):
    website.return_value = Answer(500, first_ms=80, total_ms=100)

    assert add(guja).status_code == 201
    assert Site.objects.get().checks.get().is_up is False


def test_alerts_of_users_do_not_go_to_our_discord(guja, demo):
    add(guja)
    down = Answer(500, first_ms=80, total_ms=100)
    with patch("monitor.checks.fetch", return_value=down), patch("monitor.alerts.send_discord_message") as send:
        check_site(Site.objects.get(owner=guja))
        send.assert_not_called()
        check_site(demo)
        send.assert_called_once()
