from django.contrib import admin

from .models import LinkedAccount


@admin.register(LinkedAccount)
class LinkedAccountAdmin(admin.ModelAdmin):
    list_display = ["user", "provider", "provider_id", "created_at"]
    readonly_fields = ["provider", "provider_id", "created_at"]
