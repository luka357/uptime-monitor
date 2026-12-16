from rest_framework import serializers

from .models import Check, Site


class CheckSerializer(serializers.ModelSerializer):
    class Meta:
        model = Check
        fields = ["id", "checked_at", "is_up", "status_code", "response_time_ms", "error"]


class SiteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Site
        fields = ["id", "name", "url", "is_active", "created_at"]