from urllib.parse import urlsplit

from rest_framework import serializers

from .fetch import ALLOWED_PORTS
from .models import Check, Site


class CheckSerializer(serializers.ModelSerializer):
    class Meta:
        model = Check
        fields = ["id", "checked_at", "is_up", "status_code", "response_time_ms", "error"]


class SiteSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=30)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = Site
        fields = ["id", "name", "url", "is_active", "created_at", "is_mine"]
        read_only_fields = ["is_active"]

    def get_is_mine(self, site):
        return site.owner_id is not None and site.owner_id == self.context["request"].user.pk

    def validate_name(self, name):
        return " ".join(name.split())  # one line, single spaces

    def validate_url(self, url):
        """A first look at the text. Where the address really leads is checked in fetch.py."""
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https"):
            raise serializers.ValidationError("The address must begin with http:// or https://.")
        if parts.username or parts.password:
            raise serializers.ValidationError("Don't put a name or password in the address.")
        try:
            port = parts.port
        except ValueError:  # 99999: there is no such port
            port = -1
        if port is not None and port not in ALLOWED_PORTS:
            raise serializers.ValidationError("Only the normal ports of websites (80 and 443) are allowed.")
        return url
