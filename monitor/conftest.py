import pytest


@pytest.fixture(autouse=True)
def no_real_discord(monkeypatch):
    """Runs before every test: remove the real webhook URL so tests never post to Discord."""
    monkeypatch.delenv("DISCORD_WEBHOOK_URL", raising=False)
