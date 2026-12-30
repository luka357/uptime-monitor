import pytest
from django.contrib.auth.models import User
from django.core.cache import cache
from rest_framework.test import APIClient

PASSWORD = "blue-river-42"


@pytest.fixture(autouse=True)
def fresh_limits(settings):
    """The limits count in the cache, so empty it before every test."""
    cache.clear()
    settings.GITHUB_CLIENT_ID = ""  # not the ones from .env
    # Real password hashing is slow on purpose. Tests don't need that.
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def guja(db):
    return User.objects.create_user("guja", password=PASSWORD)


@pytest.fixture
def browser(db):
    """Like a real browser: it has the CSRF cookie and sends its value back in a header."""
    client = APIClient(enforce_csrf_checks=True)

    def refresh_token():
        client.get("/api/auth/me/")
        client.credentials(HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)

    client.refresh_token = refresh_token
    refresh_token()
    return client


def post(client, name, **data):
    return client.post(f"/api/auth/{name}/", data, format="json")


def who(client):
    return client.get("/api/auth/me/").json()["username"]


# --- Sign up ---


def test_signup_makes_an_account_and_logs_in(browser):
    response = post(browser, "signup", username="guja", password=PASSWORD)

    assert response.status_code == 201
    assert response.json() == {"username": "guja", "github": False, "github_connected": False}  # nothing about the password
    assert who(browser) == "guja"


def test_password_is_saved_as_a_hash(browser):
    post(browser, "signup", username="guja", password=PASSWORD)

    user = User.objects.get()
    assert PASSWORD not in user.password
    assert user.check_password(PASSWORD)


def test_nobody_can_sign_up_as_admin(browser):
    post(browser, "signup", username="guja", password=PASSWORD, is_staff=True, is_superuser=True)

    user = User.objects.get()
    assert not user.is_staff
    assert not user.is_superuser


@pytest.mark.parametrize("name", ["guja", "GUJA"])
def test_name_can_be_used_only_once(browser, guja, name):
    response = post(browser, "signup", username=name, password=PASSWORD)

    assert response.status_code == 400
    assert "username" in response.json()
    assert User.objects.count() == 1


@pytest.mark.parametrize("password", ["", "short1", "password123", "8264019375", "my-long-name1"])
def test_weak_passwords_are_refused(browser, password):
    response = post(browser, "signup", username="my-long-name", password=password)

    assert response.status_code == 400
    assert "password" in response.json()


@pytest.mark.parametrize("password, message", [
    ("test1", "Too short: use at least 8 characters."),  # also common and like the name
    ("my-long-name1", "Too similar to your name."),
    ("12345678", "Add some letters, not only numbers."),  # also common
    ("password123", "Too easy to guess: many people use this one."),
])
def test_weak_password_gets_one_clear_message(browser, password, message):
    response = post(browser, "signup", username="my-long-name", password=password)

    assert response.json() == {"password": [message]}
    assert not User.objects.exists()


@pytest.mark.parametrize("name", ["", "ab", "a" * 31, "two words", "<b>guja</b>"])
def test_bad_names_are_refused(browser, name):
    response = post(browser, "signup", username=name, password=PASSWORD)

    assert response.status_code == 400
    assert "username" in response.json()


# --- Log in and out ---


def test_login_and_logout(browser, guja):
    assert who(browser) is None

    assert post(browser, "login", username="guja", password=PASSWORD).status_code == 200
    assert who(browser) == "guja"

    browser.refresh_token()  # Django changes the token at login
    assert post(browser, "logout").status_code == 204
    assert who(browser) is None


def test_old_cookie_is_worthless_after_logout(browser, guja):
    post(browser, "login", username="guja", password=PASSWORD)
    stolen = browser.cookies["sessionid"].value
    browser.refresh_token()
    post(browser, "logout")

    thief = APIClient()
    thief.cookies["sessionid"] = stolen
    assert who(thief) is None


def test_javascript_cannot_read_the_session_cookie(browser, guja):
    post(browser, "login", username="guja", password=PASSWORD)

    assert browser.cookies["sessionid"]["httponly"]


def test_wrong_name_and_wrong_password_get_the_same_answer(browser, guja):
    wrong_password = post(browser, "login", username="guja", password="wrong")
    wrong_name = post(browser, "login", username="nobody", password="wrong")

    assert wrong_password.status_code == wrong_name.status_code == 400
    assert wrong_password.json() == wrong_name.json()
    assert who(browser) is None


def test_switched_off_account_cannot_log_in(browser, guja):
    User.objects.update(is_active=False)

    assert post(browser, "login", username="guja", password=PASSWORD).status_code == 400


# --- Protection ---


@pytest.mark.parametrize("name", ["signup", "login", "logout"])
def test_requests_from_other_websites_are_refused(guja, name):
    other_website = APIClient(enforce_csrf_checks=True)  # has no CSRF token

    response = post(other_website, name, username="new-name", password=PASSWORD)

    assert response.status_code == 403
    assert User.objects.count() == 1


def test_too_many_login_tries_are_stopped(browser, guja):
    for _ in range(10):
        assert post(browser, "login", username="guja", password="wrong").status_code == 400

    # Now even the right password has to wait, but other users don't.
    assert post(browser, "login", username="Guja", password=PASSWORD).status_code == 429
    assert post(browser, "login", username="somebody", password="wrong").status_code == 400


def test_password_in_the_header_is_not_accepted(guja):
    """DRF also allows "Basic" logins by default. They would go around our limit, so they are off."""
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION="Basic Z3VqYTpibHVlLXJpdmVyLTQy")  # guja:blue-river-42

    assert who(client) is None
