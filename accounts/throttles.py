"""Limits against programs that try thousands of passwords or make thousands of accounts.

The counters are in the memory of each gunicorn worker. We run 2, so the real limit can be twice as high.
"""

from rest_framework.throttling import SimpleRateThrottle


class LoginThrottle(SimpleRateThrottle):
    """Counts tries per username. An attacker can change their own address, but not the name they attack."""

    scope = "login"
    rate = "10/min"

    def get_cache_key(self, request, view):
        username = str(request.data.get("username", "")).strip().lower()[:150]
        # ascii() and replace() turn spaces and other special characters into plain ones for the cache.
        return self.cache_format % {"scope": self.scope, "ident": ascii(username).replace(" ", "_")}


class SignupThrottle(SimpleRateThrottle):
    """Counts all new accounts together: this is a small free server."""

    scope = "signup"
    rate = "30/hour"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": "everybody"}


class GithubThrottle(SignupThrottle):
    """Every login with GitHub makes our server wait for GitHub, so not too many at once."""

    scope = "github"
    rate = "30/min"
