from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import SiteViewSet, run_checks

# The router builds the URLs for us: sites/, sites/<id>/, sites/<id>/checks/
router = DefaultRouter()
router.register("sites", SiteViewSet)

urlpatterns = router.urls + [
    path("run-checks/", run_checks),
]
