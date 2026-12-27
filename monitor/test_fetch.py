import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
import requests
from urllib3.exceptions import MaxRetryError, NameResolutionError

from monitor import fetch as fetch_module
from monitor.fetch import PrivateAddress, explain_error, fetch, is_public


class NastyWebsite(BaseHTTPRequestHandler):
    """A real little web server on our own computer that plays good and bad websites."""

    def do_GET(self):
        self.server.visited.append(self.path)
        if self.path == "/slow-letters":  # never silent, never finished
            try:
                while True:
                    self.wfile.write(b"H")
                    time.sleep(0.05)
            except OSError:
                return
        if self.path == "/loop" or self.path.startswith("/to?"):
            self.send_response(302)
            self.send_header("Location", self.path[4:] if "?" in self.path else self.path)
            self.end_headers()
            return
        self.send_response(500 if self.path == "/broken" else 200)
        self.end_headers()
        try:
            for _ in range(200 if self.path == "/huge" else 1):
                self.wfile.write(b"x" * 100_000)
                self.server.sent += 100_000
        except OSError:
            pass  # the visitor left

    def log_message(self, *args):
        pass


@pytest.fixture
def server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), NastyWebsite)
    server.visited, server.sent = [], 0
    threading.Thread(target=server.serve_forever, daemon=True).start()
    server.url = f"http://127.0.0.1:{server.server_port}"
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def allowed(server, monkeypatch):
    """The same server, but our protection thinks it is a normal public website."""
    monkeypatch.setattr(fetch_module, "is_public", lambda ip: ip == "127.0.0.1")
    monkeypatch.setattr(fetch_module, "ALLOWED_PORTS", {server.server_port})
    return server


# --- Which addresses are public? ---


@pytest.mark.parametrize("ip", ["8.8.8.8", "76.76.21.21"])
def test_public_addresses(ip):
    assert is_public(ip)


@pytest.mark.parametrize("ip", [
    "127.0.0.1",        # our own computer
    "10.0.0.5", "172.16.0.1", "192.168.1.1",  # home and company networks
    "169.254.169.254",  # where cloud servers keep their secrets
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
])
def test_private_addresses(ip):
    assert not is_public(ip)


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost", "2130706433", "0x7f.1", "[::1]"])
def test_our_own_computer_is_never_opened(server, monkeypatch, host):
    monkeypatch.setattr(fetch_module, "ALLOWED_PORTS", {server.server_port})

    answer = fetch(f"http://{host}:{server.server_port}/")

    assert answer.status_code is None
    assert answer.error  # some spellings are "private", others "not found": both are fine
    assert server.visited == []


def test_unusual_ports_are_never_opened(server, monkeypatch):
    monkeypatch.setattr(fetch_module, "is_public", lambda ip: True)

    assert fetch(server.url).error == "private address"
    assert server.visited == []


def test_a_name_that_leads_to_a_private_address_is_refused(monkeypatch):
    monkeypatch.setattr("socket.getaddrinfo", lambda *args: [(2, 1, 6, "", ("192.168.1.1", 80))])

    assert fetch("http://looks-normal.example/").error == "private address"


@pytest.mark.parametrize("target", ["http://192.168.1.1/", "http://169.254.169.254/", "file:///etc/passwd"])
def test_a_redirect_to_a_private_address_is_refused(allowed, target):
    answer = fetch(f"{allowed.url}/to?{target}")

    assert answer.status_code is None
    assert answer.error in ("private address", "the request failed")


# --- Normal and difficult websites ---


@pytest.mark.parametrize("path, code", [("/", 200), ("/broken", 500), ("/to?/", 200)])
def test_normal_answers(allowed, path, code):
    answer = fetch(allowed.url + path)

    assert (answer.status_code, answer.error) == (code, "")
    assert 0 <= answer.first_ms <= answer.total_ms


def test_endless_redirects_are_stopped(allowed):
    assert fetch(f"{allowed.url}/loop").error == "too many redirects"


def test_a_huge_page_is_not_read_to_the_end(allowed):
    assert fetch(f"{allowed.url}/huge").status_code == 200
    assert allowed.sent < 20_000_000


def test_a_website_that_sends_letter_by_letter_is_stopped(allowed, monkeypatch):
    monkeypatch.setattr(fetch_module, "TIMEOUT_SECONDS", 1)
    start = time.perf_counter()

    answer = fetch(f"{allowed.url}/slow-letters")

    assert answer.error == "no answer within 1 seconds"
    assert time.perf_counter() - start < 3


# What requests raises when an address doesn't exist: the real reason is hidden inside.
NOT_FOUND = requests.ConnectionError(
    MaxRetryError(None, "/", reason=NameResolutionError("example.invalid", None, OSError("unknown")))
)


@pytest.mark.parametrize(
    "exc, expected",
    [
        (PrivateAddress("localhost"), "private address"),
        (NOT_FOUND, "address not found"),
        (requests.ConnectionError("refused"), "could not connect"),
        (requests.ConnectionError(), "could not connect"),
        (requests.ConnectTimeout("slow"), "no answer within 10 seconds"),
        (requests.ReadTimeout("slow"), "no answer within 10 seconds"),
        (requests.exceptions.SSLError("bad certificate"), "secure connection (HTTPS) failed"),
        (requests.TooManyRedirects("loop"), "too many redirects"),
        (requests.RequestException("something else"), "the request failed"),
    ],
)
def test_explain_error(exc, expected):
    assert explain_error(exc) == expected
