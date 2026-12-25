import os
import secrets
from datetime import timedelta

from django.db.models import Avg, Count, Q
from django.db.models.functions import Trunc
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from .checks import check_all_sites
from .models import Site
from .serializers import CheckSerializer, SiteSerializer


def parse_days(request):
    """Read ?days= (default 1). Return it as an int from 1 to 30, or None if it's invalid."""
    try:
        days = int(request.query_params.get("days", 1))
    except ValueError:
        return None
    return days if 1 <= days <= 30 else None


def bad_days_response():
    """The 400 answer for an invalid ?days= value (a new Response for every request)."""
    return Response(
        {"detail": "days must be a whole number from 1 to 30."},
        status=status.HTTP_400_BAD_REQUEST,
    )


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
        days = parse_days(request)
        if days is None:
            return bad_days_response()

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

    @action(detail=True)
    def history(self, request, pk=None):
        """GET /api/sites/<id>/history/?days=1: checks grouped into time buckets, oldest first.

        1 day     -> one bucket per minute (in practice one per check, about 120 points)
        2-30 days -> one bucket per hour (at most 720 points)
        """
        site = self.get_object()
        days = parse_days(request)
        if days is None:
            return bad_days_response()

        kind = "minute" if days == 1 else "hour"
        since = timezone.now() - timedelta(days=days)
        # values("bucket") + annotate() = SQL GROUP BY bucket: one row per time bucket.
        buckets = (
            site.checks.filter(checked_at__gte=since)
            .annotate(bucket=Trunc("checked_at", kind))
            .values("bucket")
            .annotate(
                checks=Count("id"),
                down=Count("id", filter=Q(is_up=False)),
                # Speed counts only up checks; a bucket that was all down gets None.
                avg_ms=Avg("response_time_ms", filter=Q(is_up=True)),
            )
            .order_by("bucket")
        )

        points = [
            {
                "time": b["bucket"],
                "checks": b["checks"],
                "down": b["down"],
                "avg_response_ms": round(b["avg_ms"]) if b["avg_ms"] is not None else None,
            }
            for b in buckets
        ]
        return Response({"days": days, "bucket": kind, "points": points})


@api_view(["GET"])
def health(request):
    """GET /api/health/: Render asks this every few seconds to see if Django is running.

    It must not use the database: these calls would never let the free Neon database sleep.
    """
    return Response({"status": "ok"})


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
