import random
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from monitor.models import Check, Site


class Command(BaseCommand):
    """python manage.py seed_checks: add fake checks so the dashboard has history to show.

    Local development only. It refuses to run when DEBUG is off (production).
    """

    help = "Add fake checks (one every 30 min over the last day) for every site. DEBUG only."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=int, default=24, help="How far back to go (default 24).")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_checks is for local development only (DEBUG is off).")

        hours = options["hours"]
        count = hours * 2  # one check every 30 minutes
        now = timezone.now()

        for site in Site.objects.all():
            # One short outage somewhere in the middle: 3 checks in a row are down.
            outage_start = random.randint(count // 4, count // 2)
            for i in range(count):
                is_down = outage_start <= i < outage_start + 3
                check = Check.objects.create(
                    site=site,
                    is_up=not is_down,
                    status_code=500 if is_down else 200,
                    response_time_ms=None if is_down else random.randint(250, 900),
                    error="HTTP 500" if is_down else "",
                )
                # checked_at has auto_now_add, so create() always uses "now".
                # .update() writes straight to the database and skips that.
                minutes_ago = (count - i) * 30
                Check.objects.filter(pk=check.pk).update(checked_at=now - timedelta(minutes=minutes_ago))

            self.stdout.write(self.style.SUCCESS(f"{site.name}: added {count} fake checks"))
