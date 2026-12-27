"""Opens the addresses of websites. Anybody can add an address, so we don't trust any of them.

The danger is called SSRF: a stranger lets OUR server open an address that only our server can reach.
So we look at the real IP address of every connection, also after a redirect.
"""

import ipaddress
import logging
import socket
import threading
import time
from dataclasses import dataclass
from urllib.parse import urljoin

import requests
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection, HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool, HTTPSConnectionPool
from urllib3.exceptions import NameResolutionError

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 10  # for everything together, also redirects
MAX_REDIRECTS = 10
MAX_BYTES = 2_000_000  # stop reading here: a huge page must not fill our memory
ALLOWED_PORTS = {80, 443}  # the normal ports of websites

PRIVATE = "private address"
NOT_FOUND = "address not found"


@dataclass
class Answer:
    """What we learned about a website. status_code is None if it didn't answer."""

    status_code: int | None = None
    first_ms: int | None = None  # when the answer began
    total_ms: int | None = None  # when it was complete
    error: str = ""


class PrivateAddress(Exception):
    """The address leads to a private network or an unusual port."""


def is_public(ip):
    """False for our own computer (127.0.0.1), home and company networks (10.x, 192.168.x) and so on."""
    address = ipaddress.ip_address(ip)
    return address.is_global and not address.is_multicast


class Guard:
    """Ends a connection when the time is over, whatever the website is doing.

    The normal timeout starts again with every piece that arrives. A nasty website could send
    one letter every 9 seconds and keep us busy for hours.
    """

    def __init__(self):
        self.expired = False
        self.sock = None

    def watch(self, sock):
        self.sock = sock
        if self.expired:
            self.stop()

    def stop(self):
        self.expired = True
        try:
            if self.sock:
                self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass  # already closed


current = threading.local()  # every thread has its own current.guard


class SafeConnection:
    """Added to the normal connections: check the IP address, then connect to exactly that one."""

    def _new_conn(self):
        if self.port not in ALLOWED_PORTS:
            raise PrivateAddress(f"port {self.port}")
        name = self._dns_host
        try:
            # Only IPv4: some IPv6 addresses have a private IPv4 address hidden inside.
            found = socket.getaddrinfo(name, self.port, socket.AF_INET, socket.SOCK_STREAM)
        except (OSError, UnicodeError) as exc:
            raise NameResolutionError(name, self, exc) from exc
        ips = [address[0] for *_, address in found]
        if not all(is_public(ip) for ip in ips):
            raise PrivateAddress(name)
        # Connect to the IP address we checked. Asking for the name again could give another one.
        self._dns_host = ips[0]
        try:
            return super()._new_conn()
        finally:
            self._dns_host = name  # HTTPS compares the certificate with the name

    def connect(self):
        super().connect()
        current.guard.watch(self.sock)


class SafeHTTPConnection(SafeConnection, HTTPConnection):
    pass


class SafeHTTPSConnection(SafeConnection, HTTPSConnection):
    pass


class SafeHTTPPool(HTTPConnectionPool):
    ConnectionCls = SafeHTTPConnection


class SafeHTTPSPool(HTTPSConnectionPool):
    ConnectionCls = SafeHTTPSConnection


class SafeAdapter(HTTPAdapter):
    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {"http": SafeHTTPPool, "https": SafeHTTPSPool}


class SafeSession(requests.Session):
    def __init__(self):
        super().__init__()
        self.headers["User-Agent"] = "UptimeMonitor/1.0"  # say who we are: some websites refuse unknown programs
        self.trust_env = False  # a proxy would connect for us, without our check
        self.mount("http://", SafeAdapter())
        self.mount("https://", SafeAdapter())

    def get_redirect_target(self, response):
        return None  # requests would read the whole page before every redirect, so open_page() follows them


def open_page(session, url, deadline):
    """Open the address, follow redirects, and return the last response."""
    for _ in range(MAX_REDIRECTS + 1):
        time_left = deadline - time.perf_counter()
        if time_left <= 0:
            raise requests.Timeout
        response = session.get(url, stream=True, timeout=time_left)
        if not response.is_redirect:
            return response
        url = urljoin(url, response.headers["location"])
        response.close()
    raise requests.TooManyRedirects


def explain_error(exc):
    """Say in a few words why we got no answer. People read this in Discord and on the page."""
    # The order matters: a timeout while connecting is also a ConnectionError, and so is an SSLError.
    if isinstance(exc, PrivateAddress):
        return PRIVATE
    if isinstance(exc, requests.Timeout):
        return f"no answer within {TIMEOUT_SECONDS} seconds"
    if isinstance(exc, requests.exceptions.SSLError):
        return "secure connection (HTTPS) failed"
    if isinstance(exc, requests.TooManyRedirects):
        return "too many redirects"
    if isinstance(exc, requests.ConnectionError):
        # requests hides the exact reason one level deeper, in the error it was made from.
        reason = getattr(exc.args[0], "reason", None) if exc.args else None
        return NOT_FOUND if isinstance(reason, NameResolutionError) else "could not connect"
    return "the request failed"


def fetch(url):
    """Open a website once and return an Answer. It never raises, so one bad site can't stop the others."""
    guard = current.guard = Guard()
    alarm = threading.Timer(TIMEOUT_SECONDS, guard.stop)
    alarm.daemon = True
    alarm.start()
    start = time.perf_counter()

    def ms():
        return int((time.perf_counter() - start) * 1000)

    try:
        with SafeSession() as session:
            response = open_page(session, url, start + TIMEOUT_SECONDS)
            first_ms = ms()
            size = 0
            while size < MAX_BYTES and (piece := response.raw.read(65536, decode_content=False)):
                size += len(piece)
            total_ms = ms()
            if guard.expired:
                raise requests.Timeout
            return Answer(response.status_code, first_ms, total_ms)
    except Exception as exc:  # really everything: strangers choose what we open here
        if guard.expired:
            exc = requests.Timeout("the time was over")
        # The full technical text goes to the server's log, for the developer.
        logger.warning("Opening %r failed: %r", url, exc)
        return Answer(error=explain_error(exc))
    finally:
        alarm.cancel()
