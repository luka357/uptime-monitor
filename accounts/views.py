from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.db import IntegrityError
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response

from . import github
from .serializers import LoginSerializer, SignupSerializer
from .throttles import LoginThrottle, SignupThrottle


def user_response(user, code=status.HTTP_200_OK):
    """What the page may know about a user. Nobody logged in: the name is null."""
    is_user = user.is_authenticated
    return Response({
        "username": user.username if is_user else None,
        "github": github.is_ready(),  # can people log in with GitHub here?
        "github_connected": is_user and user.linked_accounts.filter(provider="github").exists(),
    }, status=code)


def check_csrf(request):
    """Refuse (403) a request that another website sent.

    DRF does this by itself only for users who are logged in. Signing up and logging in need it too.
    """
    SessionAuthentication().enforce_csrf(request)


@never_cache
@ensure_csrf_cookie  # the page needs this cookie before it can send a form
@api_view(["GET"])
def me(request):
    """GET /api/auth/me/: who is logged in?"""
    return user_response(request.user)


@api_view(["POST"])
@throttle_classes([SignupThrottle])
def signup_view(request):
    """POST /api/auth/signup/: make an account and log in."""
    check_csrf(request)
    serializer = SignupSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)  # not valid: answers 400 with the reasons
    try:
        # create_user saves only a hash of the password, never the password itself.
        user = User.objects.create_user(**serializer.validated_data)
    except IntegrityError:  # somebody took the same name a moment ago
        return Response({"username": ["This name is already taken."]}, status=status.HTTP_400_BAD_REQUEST)
    login(request, user)
    return user_response(user, status.HTTP_201_CREATED)


@api_view(["POST"])
@throttle_classes([LoginThrottle])
def login_view(request):
    """POST /api/auth/login/"""
    check_csrf(request)
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = authenticate(request, **serializer.validated_data)
    if user is None:
        # The same answer for a wrong name and a wrong password, so nobody learns which names exist.
        return Response({"detail": "Wrong name or password."}, status=status.HTTP_400_BAD_REQUEST)
    login(request, user)
    return user_response(user)


@api_view(["POST"])
def logout_view(request):
    """POST /api/auth/logout/: deletes the session, so the old cookie is worth nothing."""
    check_csrf(request)
    logout(request)
    return Response(status=status.HTTP_204_NO_CONTENT)
