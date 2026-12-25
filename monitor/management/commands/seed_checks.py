import math
import random
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from monitor.models import Check, Site

STEP_MINUTES = 12  # one check every 12 minutes, like the real cron

# How a normal, healthy site behaves. Each outage is (started how many hours ago, minutes long).
HEALTHY = {
    "speed": 420,  # usual response time in ms
    "outages": [(9, 20), (76, 45), (400, 90)],
    "silent": [],  # like outages, but no checks ran at all (the cron was off)
    "error": "HTTP 500",
}

# Extra sites for --demo, one for each state the dashboard can show.
DEMO_SITES = {
    "Demo API": {**HEALTHY, "speed": 130, "outages": [(210, 15)]},  # fast, no recent trouble
    "Demo shop": {**HEALTHY, "speed": 760, "outages": [(0.4, 30), (30, 25), (120, 60)],
                  "error": "Timed out after 10 seconds"},  # down right now
    "Demo blog": {**HEALTHY, "speed": 300, "outages": [(50, 30)],
                  "silent": [(3, 185), (15, 120)]},  # no checks for 3 hours: "No signal"
}


def is_inside(minutes_ago, periods):
    """True if this moment falls inside one of the (hours ago, minutes long) periods."""
    return any(hours * 60 - length < minutes_ago <= hours * 60 for hours, length in periods)


def fake_response_time(speed, when):
    """A realistic response time: slower in the afternoon, some noise, sometimes a slow spike."""
    if random.random() < 0.015:
        return int(speed * random.uniform(2, 3.4))
    daily_wave = 1 + 0.12 * math.sin((when.hour - 9) / 24 * 2 * math.pi)
    return max(40, int(random.gauss(speed * daily_wave, speed * 0.08)))


def build_checks(site, profile, hours, now):
    """Make (but don't save) the fake checks for one site, oldest first."""
    checks = []
    for minutes_ago in range(hours * 60, -1, -STEP_MINUTES):
        if is_inside(minutes_ago, profile["silent"]):
            continue
        when = now - timedelta(minutes=minutes_ago)
        is_up = not is_inside(minutes_ago, profile["outages"])
        checks.append(Check(
            site=site,
            checked_at=when,
            is_up=is_up,
            status_code=200 if is_up else None,
            response_time_ms=fake_response_time(profile["speed"], when) if is_up else None,
            error="" if is_up else profile["error"],
        ))
    return checks


class Command(BaseCommand):
    """python manage.py seed_checks: add fake checks so the dashboard has history to show.

    Local development only. It refuses to run when DEBUG is off (production).
    """

    help = "Add fake checks (one every 12 min, like the real cron) for every site. DEBUG only."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=int, default=24, help="How far back to go (default 24).")
        parser.add_argument("--clear", action="store_true", help="Delete all checks and demo sites first.")
        parser.add_argument("--demo", action="store_true", help="Also add demo sites in different states.")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_checks is for local development only (DEBUG is off).")

        if options["clear"]:
            deleted, _ = Check.objects.all().delete()
            Site.objects.filter(name__in=DEMO_SITES).delete()
            self.stdout.write(f"Deleted {deleted} old checks")

        if options["demo"]:
            for name in DEMO_SITES:
                # is_active=False: the real checker skips them, because these addresses don't exist.
                address = f"https://{name.lower().replace(' ', '-')}.example"
                Site.objects.get_or_create(name=name, defaults={"url": address, "is_active": False})

        now = timezone.now()
        for site in Site.objects.all():
            checks = build_checks(site, DEMO_SITES.get(site.name, HEALTHY), options["hours"], now)
            times = [check.checked_at for check in checks]
            # checked_at has auto_now_add, so creating a row always sets it to "now".
            # Save all rows first, then write the times we wanted in a second step.
            Check.objects.bulk_create(checks)
            for check, when in zip(checks, times):
                check.checked_at = when
            Check.objects.bulk_update(checks, ["checked_at"], batch_size=500)
            self.stdout.write(self.style.SUCCESS(f"{site.name}: added {len(checks)} fake checks"))
