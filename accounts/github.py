"""Log in with GitHub (OAuth). The visitor types their GitHub password only at GitHub, never here.

1. start:    we send the visitor to GitHub, with a random "state".
2. callback: GitHub sends them back with a code that works once. We swap the code for a token,
             ask GitHub "who is this?", log them in, and forget the token.

Users who are logged in can also connect GitHub to their account. It goes the same way, but the callback
saves the connection instead of logging in.
"""

import base64
import hashlib
import logging
import re
import secrets
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.contrib.auth import login
from django.contrib.auth.models import User
from django.core import signing
from django.db import IntegrityError, transaction
from django.shortcuts import redirect
from django.utils.crypto import constant_time_compare
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import LinkedAccount
from .throttles import GithubThrottle, SignupThrottle

logger = logging.getLogger(__name__)

AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
TOKEN_URL = "https://github.com/login/oauth/access_token"
USER_URL = "https://api.github.com/user"

COOKIE = "github_login"
COOKIE_PATH = "/api/auth/github/"
COOKIE_SECONDS = 600  # GitHub's code works for 10 minutes too
NAME_LENGTH = 30  # the same as in SignupSerializer


class LoginProblem(Exception):
    """It stops here. The word goes to the page, which has a sentence for it (Account.jsx)."""


def is_ready():
    return bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET)


def callback_url():
    # The page's address, not Django's own: the login cookie belongs to the page. GitHub knows this address too.
    return f"{settings.PAGE_URL}{COOKIE_PATH}callback/"


def back_to_page(result=None):
    response = redirect(f"{settings.PAGE_URL}/" + (f"?login={result}" if result else ""))
    response.delete_cookie(COOKIE, path=COOKIE_PATH)  # every try needs a new state
    return response


@never_cache
@require_GET
def start(request):
    """GET /api/auth/github/: send the visitor to GitHub."""
    if not is_ready():
        return back_to_page("failed")
    url, cookie = prepare()
    return remember(redirect(url), cookie)


@never_cache
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def connect(request):
    """POST /api/auth/github/connect/: the address where a logged-in user connects their GitHub account.

    POST, so Django checks the CSRF token. With a simple link, another website could start this
    and connect the attacker's GitHub account: then the attacker could log in as our user.
    """
    if not is_ready():
        return Response({"detail": "GitHub is not set up here."}, status=503)
    url, cookie = prepare(connect_to=request.user.pk)
    return remember(Response({"url": url}), cookie)


def prepare(connect_to=""):
    """The address at GitHub, and what this browser has to remember until it comes back."""
    # state: only the browser that started here can finish here.
    # verifier (PKCE): GitHub gets only its hash now. A stolen code is worth nothing without the original.
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    # We ask for no "scope": then GitHub shows us only what is public anyway.
    url = f"{AUTHORIZE_URL}?" + urlencode({
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": callback_url(),
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    })
    return url, f"{state} {verifier} {connect_to}"


def remember(response, cookie):
    # Signed: nobody can change it. A cookie instead of a session, so a visit doesn't write to the database.
    response.set_signed_cookie(
        COOKIE, cookie, max_age=COOKIE_SECONDS, path=COOKIE_PATH,
        httponly=True, samesite="Lax", secure=settings.SESSION_COOKIE_SECURE,
    )
    return response


@never_cache
@require_GET
def callback(request):
    """GET /api/auth/github/callback/: GitHub sent the visitor back."""
    try:
        verifier, connect_to = check_state(request)
        if request.GET.get("error") == "access_denied":
            raise LoginProblem("cancelled")
        code = request.GET.get("code")
        if not code or not is_ready():
            raise LoginProblem("failed")
        if not GithubThrottle().allow_request(request, None):
            raise LoginProblem("busy")
        github_id, github_name = ask_github(code, verifier)
        if connect_to:
            connect_account(request.user, connect_to, github_id)
            return back_to_page("connected")
        user = find_or_create_user(request, github_id, github_name)
        if not user.is_active:  # blocked in the admin
            raise LoginProblem("failed")
    except LoginProblem as problem:
        return back_to_page(problem)
    login(request, user)
    return back_to_page()


def check_state(request):
    """The state from GitHub must be the one in this browser's cookie. Returns the verifier and connect_to."""
    try:
        cookie = request.get_signed_cookie(COOKIE, max_age=COOKIE_SECONDS)
    except (KeyError, signing.BadSignature):  # no cookie, a changed one, or too old
        raise LoginProblem("failed")
    state, verifier, connect_to = cookie.split(" ")
    if not constant_time_compare(state, request.GET.get("state", "")):
        raise LoginProblem("failed")
    return verifier, connect_to


def ask_github(code, verifier):
    """Swap the code for a token and ask who it belongs to. Returns (id, name)."""
    try:
        answer = requests.post(TOKEN_URL, timeout=10, headers={"Accept": "application/json"}, data={
            "client_id": settings.GITHUB_CLIENT_ID,
            "client_secret": settings.GITHUB_CLIENT_SECRET,
            "code": code,
            "redirect_uri": callback_url(),
            "code_verifier": verifier,
        })
        answer.raise_for_status()
        token = answer.json()  # a wrong code or secret: status 200, but with "error" instead of a token
        if "access_token" not in token:
            logger.error("GitHub login: no token, GitHub says %r", token.get("error"))
            raise LoginProblem("failed")
        answer = requests.get(USER_URL, timeout=10, headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token['access_token']}",
        })
        answer.raise_for_status()
        person = answer.json()
        return int(person["id"]), str(person["login"])
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError) as error:
        # Only the kind of error: the details could contain something secret.
        logger.error("GitHub login failed: %s", type(error).__name__)
        raise LoginProblem("failed")


def connect_account(user, connect_to, github_id):
    # Still the user who clicked the button? They could have logged out in another tab.
    if str(user.pk) != connect_to:
        raise LoginProblem("failed")
    account = {"provider": "github", "provider_id": str(github_id)}
    if LinkedAccount.objects.filter(user=user, **account).exists():
        return  # connected before
    try:
        with transaction.atomic():
            LinkedAccount.objects.create(user=user, **account)
    except IntegrityError:
        # The database allows every GitHub account only once, and every user only one.
        is_taken = LinkedAccount.objects.filter(**account).exists()
        raise LoginProblem("taken" if is_taken else "failed")


def find_or_create_user(request, github_id, github_name):
    account = {"provider": "github", "provider_id": str(github_id)}
    link = LinkedAccount.objects.select_related("user").filter(**account).first()
    if link:
        return link.user
    if not SignupThrottle().allow_request(request, None):  # the same limit as for the sign-up form
        raise LoginProblem("busy")
    for _ in range(3):
        try:
            with transaction.atomic():  # both or none
                # Without a password: this user can log in only with GitHub.
                user = User.objects.create_user(free_username(github_name))
                LinkedAccount.objects.create(user=user, **account)
                return user
        except IntegrityError:
            # Something happened at the same moment: a double click made the account, or somebody took the name.
            link = LinkedAccount.objects.select_related("user").filter(**account).first()
            if link:
                return link.user
    raise LoginProblem("failed")


def free_username(github_name):
    """The GitHub name, or with a number when it is taken here.

    Never log in to the existing user with that name: it can be somebody else.
    """
    name = re.sub(r"[^\w.@+-]", "", github_name)[:NAME_LENGTH] or "user"
    number = 1
    candidate = name
    while User.objects.filter(username__iexact=candidate).exists():
        number += 1
        ending = f"-{number}"
        candidate = name[:NAME_LENGTH - len(ending)] + ending
    return candidate
