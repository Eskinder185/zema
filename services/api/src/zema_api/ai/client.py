"""Outbound calls to a user-configured AI provider.

SSRF defences (the browser-side validator is only a UX hint):
 * scheme must be http/https; no credentials, query or fragment in the configured base URL;
 * the host is resolved when the connection is made and EVERY resolved address must be public
   (unless ZEMA_AI_ALLOW_PRIVATE_ENDPOINTS, which is refused outside development/test);
 * the TCP connection goes to the validated address itself (DNS-rebinding safe) while TLS still verifies
   the original host name;
 * redirects are never followed; timeouts and response size are bounded;
 * the provider's response is untrusted: it is parsed as JSON and reduced to plain text.
"""

import http.client
import ipaddress
import json
import re
import socket
import ssl
import time
from dataclasses import dataclass
from urllib.parse import urlsplit

from zema_api.config import Settings

BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".lan", ".home.arpa")


class EndpointRejected(ValueError):  # noqa: N818
    """The configured endpoint is not acceptable (the message is safe to show to the user)."""


class ProviderError(RuntimeError):
    """The provider could not be reached or answered badly (the message is safe to show to the user)."""


def _is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


@dataclass(frozen=True)
class Endpoint:
    scheme: str
    host: str
    port: int
    base_path: str


def parse_endpoint(raw: str, settings: Settings) -> Endpoint:
    try:
        u = urlsplit(raw.strip())
        port = u.port
    except ValueError as exc:
        raise EndpointRejected("The endpoint is not a valid URL") from exc
    if u.scheme not in ("http", "https") or not u.hostname:
        raise EndpointRejected("The endpoint must be an http(s) URL")
    if u.username or u.password:
        raise EndpointRejected("Credentials in the endpoint URL are not allowed")
    if u.query or u.fragment:
        raise EndpointRejected("The endpoint must not contain a query string or fragment")
    host = u.hostname.lower()
    if re.fullmatch(r"\d+|0x[0-9a-f]+", host):
        raise EndpointRejected("Numeric host forms are not allowed")
    if not settings.ai_allow_private_endpoints:
        if u.scheme != "https":
            raise EndpointRejected("Public providers must use https")
        if host == "localhost" or host.endswith(BLOCKED_SUFFIXES):
            raise EndpointRejected("Local or internal host names are not allowed on the server")
        try:
            literal = ipaddress.ip_address(host)
        except ValueError:
            literal = None
        if literal is not None and not _is_public(literal):
            raise EndpointRejected("Private or reserved addresses are not allowed")
    return Endpoint(u.scheme, host, port or (443 if u.scheme == "https" else 80), u.path.rstrip("/"))


def resolve_public(endpoint: Endpoint, settings: Settings) -> str:
    """Resolve now and return one validated address; every resolved address must be acceptable."""
    try:
        infos = socket.getaddrinfo(endpoint.host, endpoint.port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ProviderError("The provider host name could not be resolved") from exc
    addresses = [ipaddress.ip_address(i[4][0]) for i in infos]
    if not addresses:
        raise ProviderError("The provider host name could not be resolved")
    if not settings.ai_allow_private_endpoints and not all(_is_public(a) for a in addresses):
        raise EndpointRejected("The host resolves to a private or reserved address")
    return str(addresses[0])


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, host: str, port: int, address: str, timeout: float) -> None:
        super().__init__(host, port, timeout=timeout)
        self._address = address

    def connect(self) -> None:
        self.sock = socket.create_connection((self._address, self.port), self.timeout)


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, port: int, address: str, timeout: float) -> None:
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._address = address

    def connect(self) -> None:
        sock = socket.create_connection((self._address, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # type: ignore[attr-defined]


def request_json(
    settings: Settings,
    endpoint: Endpoint,
    method: str,
    path: str,
    api_key: str | None,
    body: dict[str, object] | None = None,
) -> tuple[int, object]:
    address = resolve_public(endpoint, settings)
    timeout = settings.ai_request_timeout_s
    conn: http.client.HTTPConnection = (
        _PinnedHTTPSConnection(endpoint.host, endpoint.port, address, timeout)
        if endpoint.scheme == "https"
        else _PinnedHTTPConnection(endpoint.host, endpoint.port, address, timeout)
    )
    headers = {"Accept": "application/json", "User-Agent": "zema-ai-client"}
    payload = None
    if body is not None:
        payload = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        conn.request(method, f"{endpoint.base_path}{path}", body=payload, headers=headers)
        resp = conn.getresponse()
        data = resp.read(settings.ai_max_response_bytes + 1)
        status = resp.status
    except (OSError, http.client.HTTPException) as exc:
        raise ProviderError("The provider could not be reached") from exc
    finally:
        conn.close()
    if len(data) > settings.ai_max_response_bytes:
        raise ProviderError("The provider response was too large")
    if 300 <= status < 400:
        raise ProviderError("The provider tried to redirect; redirects are not followed")
    try:
        return status, json.loads(data.decode("utf-8", errors="replace"))
    except json.JSONDecodeError:
        return status, None


def list_models(settings: Settings, endpoint: Endpoint, api_key: str | None) -> list[str]:
    status, data = request_json(settings, endpoint, "GET", "/models", api_key)
    if status != 200 or not isinstance(data, dict):
        raise ProviderError(f"The provider did not list models (HTTP {status})")
    ids: list[object] = []
    for m in data.get("data", []) if isinstance(data.get("data"), list) else []:
        if isinstance(m, dict):
            ids.append(m.get("id"))
    for m in data.get("models", []) if isinstance(data.get("models"), list) else []:
        if isinstance(m, dict):
            ids.append(m.get("name") or m.get("model"))
    clean = [i for i in ids if isinstance(i, str) and 0 < len(i) < 200 and not re.search(r"[\x00-\x1f]", i)]
    return list(dict.fromkeys(clean))[:200]


_TAGS = re.compile(r"<[^>]*>")
_LINKS = re.compile(r"!?\[([^\]]*)\]\([^)]*\)|https?://\S+|\bwww\.\S+", re.I)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f‪-‮⁦-⁩]")


def sanitize_text(text: str, limit: int = 1200) -> str:
    t = _CONTROL.sub("", text)
    t = _TAGS.sub("", t)
    t = _LINKS.sub(lambda m: m.group(1) or "", t)
    t = t.strip()
    return t[:limit].rstrip() + ("…" if len(t) > limit else "")


def chat(
    settings: Settings,
    endpoint: Endpoint,
    api_key: str | None,
    model: str,
    system: str,
    user: str,
    max_tokens: int = 300,
) -> tuple[str, int]:
    started = time.monotonic()
    status, data = request_json(
        settings,
        endpoint,
        "POST",
        "/chat/completions",
        api_key,
        {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": 0.2,
            "stream": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        },
    )
    latency_ms = int((time.monotonic() - started) * 1000)
    if status != 200 or not isinstance(data, dict):
        raise ProviderError(f"The provider returned HTTP {status}")
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise ProviderError("The provider response had an unexpected shape") from exc
    if not isinstance(content, str):
        raise ProviderError("The provider response had an unexpected shape")
    return sanitize_text(content), latency_ms
