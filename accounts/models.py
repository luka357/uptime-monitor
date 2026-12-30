from django.conf import settings
from django.db import models


class LinkedAccount(models.Model):
    """Says which user an account at GitHub belongs to. No password and no token: we don't keep them."""

    provider = models.CharField(max_length=20)  # "github"
    # The number GitHub gives every account. Names can change, and somebody else can take an old name.
    provider_id = models.CharField(max_length=64)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="linked_accounts")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["provider", "provider_id"], name="one_user_per_linked_account"),
            models.UniqueConstraint(fields=["provider", "user"], name="one_linked_account_per_provider"),
        ]

    def __str__(self):
        return f"{self.provider} {self.provider_id} = {self.user}"
