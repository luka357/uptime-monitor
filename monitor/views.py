import os
import secrets
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from .checks import check_all_sites
from .models import Site
from .serializers import CheckSerializer, SiteSerializer


class SiteViewSet(viewsets.ReadOnlyModelViewSet):
    """GET /api/sites/ lists all sites, GET /api/sites/<id>/ shows one."""

    queryset = Site.objects.order_by("id")  # a fixed order keeps pages consistent
    serializer_class = SiteSerializer

    @action(detail=True)
    def checks(self, request, pk=None):
        """GET /api/sites/<id>/checks/: this site's checks, newest first, in pages."""
        site = self.get_object()  # 404 if the id doesn't exist
        page = self.paginate_queryset(site.checks.all())
        serializer = CheckSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @action(detail=True, url_path="status")
    def site_status(self, request, pk=None):
        """GET /api/sites/<id>/status/?days=1: latest check + uptime % over the period."""
        site = self.get_object()
        try:
            days = int(request.query_params.get("days", 1))
        except ValueError:
            days = 0  # not a number: falls into the 400 below
        if not 1 <= days <= 30:
            return Response(
                {"detail": "days must be a whole number from 1 to 30."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        since = timezone.now() - timedelta(days=days)
        # One SQL query counts both: all checks, and only the "up" ones.
        stats = site.checks.filter(checked_at__gte=since).aggregate(
            total=Count("id"),
            up=Count("id", filter=Q(is_up=True)),
        )
        # None (not 0 or 100) when there's no data yet: we don't know.
        uptime = round(stats["up"] / stats["total"] * 100, 2) if stats["total"] else None
        latest = site.checks.first()  # Meta.ordering is newest first

        return Response({
            "days": days,
            "latest": CheckSerializer(latest).data if latest else None,
            "uptime_percent": uptime,
            "checks_counted": stats["total"],
        })


def token_is_valid(request):
    """Return True only if the request carries the correct secret token."""
    expected = os.environ.get("RUN_CHECKS_TOKEN", "")
    sent = request.headers.get("Authorization", "")  # e.g. "Bearer abc123"
    prefix = "Bearer "
    # No token configured on the server = nobody gets in (not everybody).
    if not expected or not sent.startswith(prefix):
        return False
    # compare_digest takes the same time whether the first or last character
    # is wrong, so an attacker can't guess the token one character at a time.
    return secrets.compare_digest(sent[len(prefix):].encode(), expected.encode())


@api_view(["POST"])
def run_checks(request):
    """POST /api/run-checks/: the scheduler calls this to check every active site."""
    if not token_is_valid(request):
        return Response(
            {"detail": "Missing or wrong token."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    results = check_all_sites()
    return Response(CheckSerializer(results, many=True).data)
