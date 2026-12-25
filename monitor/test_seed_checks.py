from datetime import timedelta

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone

from monitor.models import Check, Site


@pytest.fixture
def site(db):
    return Site.objects.create(name="Spotly", url="https://example.com/")


def test_refuses_to_run_in_production(site, settings):
    settings.DEBUG = False

    with pytest.raises(CommandError):
        call_command("seed_checks")

    assert Check.objects.count() == 0


def test_checks_are_spread_over_time(site, settings):
    settings.DEBUG = True

    call_command("seed_checks", hours=2)

    times = list(site.checks.values_list("checked_at", flat=True))  # newest first
    assert len(times) == 11  # every 12 min for 2 hours, both ends included
    assert times[0] - times[-1] == timedelta(hours=2)
    assert timezone.now() - times[0] < timedelta(minutes=1)


def test_demo_sites_are_never_really_checked_and_clear_removes_them(site, settings):
    settings.DEBUG = True

    call_command("seed_checks", hours=1, demo=True)
    demo = Site.objects.exclude(pk=site.pk)
    assert demo.count() == 3
    assert not demo.filter(is_active=True).exists()
    assert not demo.get(name="Demo shop").checks.first().is_up  # down right now

    call_command("seed_checks", hours=1, clear=True)
    assert list(Site.objects.all()) == [site]
