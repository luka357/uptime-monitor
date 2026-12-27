from django.conf import settings
from django.db import models

class Site(models.Model):
    name = models.CharField(max_length=100)
    url = models.URLField()
    # Whose site is it? Empty = ours: a public example that everybody can see.
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name="sites")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class Check(models.Model):
    site = models.ForeignKey(Site, on_delete=models.CASCADE, related_name="checks")
    checked_at = models.DateTimeField(auto_now_add=True)
    is_up = models.BooleanField()
    status_code = models.PositiveBigIntegerField(null=True, blank=True)
    response_time_ms = models.PositiveBigIntegerField(null=True, blank=True)
    error = models.TextField(blank=True)

    class Meta:
        ordering = ["-checked_at"]

    def __str__(self):
        state = "UP" if self.is_up else "DOWN"
        return f"{self.site.name} {state} at {self.checked_at:%Y-%m-%d %H:%M}"