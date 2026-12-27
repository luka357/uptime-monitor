from django.contrib import admin

from .models import Check, Site

@admin.register(Site)
class SiteAdmin(admin.ModelAdmin):
    list_display = ["name", "url", "owner", "is_active", "created_at"]

@admin.register(Check)
class CheckAdmin(admin.ModelAdmin):
    list_display = ["site", "is_up", "status_code", "response_time_ms", "checked_at"]
    list_filter = ["site", "is_up"]