from rest_framework import viewsets
from rest_framework.decorators import action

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
