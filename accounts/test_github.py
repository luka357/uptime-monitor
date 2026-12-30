import base64
import hashlib
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import pytest
import requests
from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import Client

from accounts.models import LinkedAccount

START = "/api/auth/github/"
CALLBACK = "/api/auth/github/callback/"


@pytest.fixture(autouse=True)
def github_app(settings):
    cache.clear()  # the limits count in the cache
    settings.GITHUB_CLIENT_ID = "our-id"
    settings.GITHUB_CLIENT_SECRET = "our-secret"
    settings.PAGE_URL = "https://page.example"


@pytest.fixture
def github():
    """A pretend GitHub. Change .person or .token_answer to get other answers."""
    fake = Mock(person={"id": 583231, "login": "guja"}, token_answer={"access_token": "secret-token"})
    fake.post.side_effect = lambda *args, **kwargs: Mock(json=lambda: fake.token_answer)
    fake.get.side_effect = lambda *args, **kwargs: Mock(json=lambda: fake.person)
    with patch("accounts.github.requests.post", fake.post), patch("accounts.github.requests.get", fake.get):
        yield fake


def go_to_github(browser):
    """Click the button. Returns what our address for GitHub contains."""
    response = browser.get(START)
    assert response.status_code == 302
    return {key: values[0] for key, values in parse_qs(urlsplit(response["Location"]).query).items()}


def come_back(browser, **query):
    return browser.get(CALLBACK, query)


def log_in(browser):
    return come_back(browser, code="the-code", state=go_to_github(browser)["state"])


def who(browser):
    return browser.get("/api/auth/me/").json()["username"]


def assert_refused(browser, response, problem="failed"):
    assert response["Location"] == f"https://page.example/?login={problem}"
    assert who(browser) is None
    assert not User.objects.exists()


# --- The way to GitHub ---


def test_start_sends_the_visitor_to_github(client):
    response = client.get(START)

    assert response["Location"].startswith("https://github.com/login/oauth/authorize?")
    query = go_to_github(client)
    assert query["client_id"] == "our-id"
    assert query["redirect_uri"] == "https://page.example/api/auth/github/callback/"
    assert "scope" not in query  # we ask for nothing but public information
    assert "our-secret" not in response["Location"]


def test_every_start_has_a_new_state(client):
    assert go_to_github(client)["state"] != go_to_github(client)["state"]


def test_cookie_is_hidden_from_javascript(client):
    client.get(START)

    cookie = client.cookies["github_login"]
    assert cookie["httponly"]
    assert cookie["samesite"] == "Lax"


def test_without_settings_there_is_no_github_login(client, db, settings):
    assert client.get("/api/auth/me/").json()["github"] is True
    settings.GITHUB_CLIENT_SECRET = ""

    assert client.get("/api/auth/me/").json()["github"] is False
    assert client.get(START)["Location"] == "https://page.example/?login=failed"


# --- Back from GitHub ---


def test_first_login_makes_an_account(client, db, github):
    response = log_in(client)

    assert response["Location"] == "https://page.example/"
    assert who(client) == "guja"
    user = User.objects.get()
    assert not user.has_usable_password()
    assert not user.is_staff
    link = LinkedAccount.objects.get()
    assert (link.provider, link.provider_id, link.user) == ("github", "583231", user)


def test_our_request_to_github(client, db, github):
    query = go_to_github(client)
    come_back(client, code="the-code", state=query["state"])

    data = github.post.call_args.kwargs["data"]
    assert data["code"] == "the-code"
    assert data["client_secret"] == "our-secret"
    # PKCE: GitHub got the hash first and now the original.
    hashed = hashlib.sha256(data["code_verifier"].encode()).digest()
    assert base64.urlsafe_b64encode(hashed).rstrip(b"=").decode() == query["code_challenge"]
    assert github.get.call_args.kwargs["headers"]["Authorization"] == "Bearer secret-token"


def test_second_login_finds_the_same_account_even_with_a_new_github_name(db, github):
    log_in(Client())
    github.person = {"id": 583231, "login": "guja-new-name"}
    other_browser = Client()
    log_in(other_browser)

    assert who(other_browser) == "guja"
    assert User.objects.count() == 1


def test_somebody_who_took_an_old_github_name_gets_their_own_account(db, github):
    log_in(Client())
    github.person = {"id": 999, "login": "guja"}
    other_browser = Client()
    log_in(other_browser)

    assert who(other_browser) == "guja-2"


def test_same_name_as_a_password_user_does_not_open_their_account(client, db, github):
    User.objects.create_superuser("Guja", password="blue-river-42")

    log_in(client)

    assert who(client) == "guja-2"
    assert not User.objects.get(username="guja-2").is_superuser


@pytest.mark.parametrize("github_name, username", [("a" * 39, "a" * 30), ("name_with[bot]", "name_withbot"), ("[]", "user")])
def test_unusual_github_names(client, db, github, github_name, username):
    github.person["login"] = github_name

    log_in(client)

    assert who(client) == username


def test_long_name_that_is_taken_stays_short_enough(client, db, github):
    User.objects.create_user("a" * 30)
    github.person["login"] = "a" * 39

    log_in(client)

    assert who(client) == "a" * 28 + "-2"


# --- Attacks and problems ---


def test_wrong_state_is_refused(client, db, github):
    """Somebody sends Guja a link that would log them in to the attacker's account."""
    go_to_github(client)

    assert_refused(client, come_back(client, code="attackers-code", state="attackers-state"))
    github.post.assert_not_called()


def test_state_from_another_browser_is_refused(client, db, github):
    state = go_to_github(Client())["state"]

    assert_refused(client, come_back(client, code="the-code", state=state))


def test_changed_cookie_is_refused(client, db, github):
    go_to_github(client)
    client.cookies["github_login"] = "my-state my-verifier:made:up"

    assert_refused(client, come_back(client, code="the-code", state="my-state"))


def test_state_works_only_once(client, db, github):
    state = go_to_github(client)["state"]
    come_back(client, code="the-code", state=state)

    assert come_back(client, code="the-code", state=state)["Location"] == "https://page.example/?login=failed"
    assert github.post.call_count == 1


def test_visitor_clicks_cancel_at_github(client, db, github):
    state = go_to_github(client)["state"]

    assert_refused(client, come_back(client, error="access_denied", state=state), "cancelled")


def test_no_code(client, db, github):
    assert_refused(client, come_back(client, state=go_to_github(client)["state"]))


@pytest.mark.parametrize("token_answer", [{"error": "bad_verification_code"}, [], None])
def test_github_gives_no_token(client, db, github, token_answer):
    github.token_answer = token_answer

    assert_refused(client, log_in(client))


@pytest.mark.parametrize("person", [{}, {"id": None, "login": "guja"}, {"message": "Bad credentials"}, None])
def test_github_does_not_say_who_it_is(client, db, github, person):
    github.person = person

    assert_refused(client, log_in(client))


def test_github_does_not_answer(client, db, github, caplog):
    github.post.side_effect = requests.ConnectionError("our-secret")

    assert_refused(client, log_in(client))
    assert "our-secret" not in caplog.text


def test_blocked_user_stays_out(client, db, github):
    log_in(Client())
    User.objects.update(is_active=False)

    assert log_in(client)["Location"] == "https://page.example/?login=failed"
    assert who(client) is None


def test_too_many_new_accounts(client, db, github):
    with patch("accounts.github.SignupThrottle.allow_request", return_value=False):
        assert_refused(client, log_in(client), "busy")


def test_too_many_logins(client, db, github):
    for _ in range(30):
        log_in(Client())

    response = log_in(client)
    assert response["Location"] == "https://page.example/?login=busy"
    assert who(client) is None


def test_deleting_the_user_deletes_the_link(client, db, github):
    log_in(client)

    User.objects.get().delete()

    assert not LinkedAccount.objects.exists()


def test_logging_in_with_a_password_is_impossible_for_github_users(client, db, github):
    log_in(Client())

    client.get("/api/auth/me/")
    for password in ["", "None", "!"]:
        client.post("/api/auth/login/", {"username": "guja", "password": password})
        assert who(client) is None
