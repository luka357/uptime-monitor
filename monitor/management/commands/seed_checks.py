import random
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from monitor.models import Check, Site


def fake_response_time():
    """A realistic response time: usually around 420 ms, sometimes a slow spike."""
    if random.random() < 0.02:  # about 2 in 100 checks are slow
        return random.randint(1200, 1800)
    return max(150, int(random.gauss(420, 60)))


class Command(BaseCommand):
    """python manage.py seed_checks: add fake checks so the dashboard has history to show.

    Local development only. It refuses to run when DEBUG is off (production).
    """

    help = "Add fake checks (one every 5 min, like the real cron) for every site. DEBUG only."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=int, default=24, help="How far back to go (default 24).")
        parser.add_argument("--clear", action="store_true", help="Delete all existing checks first.")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_checks is for local development only (DEBUG is off).")

        if options["clear"]:
            deleted, _ = Check.objects.all().delete()
            self.stdout.write(f"Deleted {deleted} old checks")

        count = options["hours"] * 12  # one check every 5 minutes
        now = timezone.now()

        for site in Site.objects.all():
            # One short outage somewhere in the middle: 4 checks in a row (20 min) are down.
            outage_start = random.randint(count // 4, count // 2)
            for i in range(count):
                is_down = outage_start <= i < outage_start + 4
                check = Check.objects.create(
                    site=site,
                    is_up=not is_down,
                    status_code=500 if is_down else 200,
                    response_time_ms=None if is_down else fake_response_time(),
                    error="HTTP 500" if is_down else "",
                )
                # checked_at has auto_now_add, so create() always uses "now".
                # .update() writes straight to the database and skips that.
                minutes_ago = (count - i) * 5
                Check.objects.filter(pk=check.pk).update(checked_at=now - timedelta(minutes=minutes_ago))

            self.stdout.write(self.style.SUCCESS(f"{site.name}: added {count} fake checks"))
