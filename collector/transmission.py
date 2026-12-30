"""可选 Transmission 采集器：只连接本机 RPC，只读取会话统计。"""
import base64
import hashlib
import http.client
import json
import os
import re
import sqlite3
import time
from pathlib import Path
from zoneinfo import ZoneInfo

if __package__:
    from .monitor import Store, delta, integer, publish
else:
    from monitor import Store, delta, integer, publish

MAX_RESPONSE = 64 * 1024
NAME_PATTERN = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$")


class RPCError(RuntimeError):
    pass


class Transmission:
    def __init__(self, port=9091, username="", password=""):
        if not 1 <= port <= 65535:
            raise ValueError("Invalid RPC port")
        self.port = port
        self.session = None
        self.modern = False
        self.auth = None
        if username or password:
            if not username or not password or ":" in username:
                raise ValueError("RPC username and password are both required")
            self.auth = "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode("ascii")

    def stats(self):
        # 固定本机地址和会话统计方法；不接受浏览器传入 URL、方法或参数，不跟随重定向。
        for _ in range(2):
            request = ({"jsonrpc": "2.0", "id": 1, "method": "session_stats"}
                       if self.modern else {"method": "session-stats"})
            headers = {"Content-Type": "application/json", "Accept": "application/json"}
            if self.auth:
                headers["Authorization"] = self.auth
            if self.session:
                headers["X-Transmission-Session-Id"] = self.session
            conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=4)
            try:
                conn.request("POST", "/transmission/rpc", json.dumps(request), headers)
                response = conn.getresponse()
                if response.status == 409:
                    session = response.getheader("X-Transmission-Session-Id")
                    if not session or not re.fullmatch(r"[!-~]{1,256}", session):
                        raise RPCError("invalid_session")
                    self.session = session
                    version = response.getheader("X-Transmission-Rpc-Version", "")
                    self.modern = bool(re.match(r"^(?:[6-9]|[1-9][0-9]+)\.", version))
                    continue
                if response.status in (401, 403):
                    raise RPCError("authentication")
                if response.status != 200:
                    raise RPCError("http_error")
                body = response.read(MAX_RESPONSE + 1)
                if len(body) > MAX_RESPONSE:
                    raise RPCError("invalid_response")
                return parse_stats(json.loads(body), self.modern)
            finally:
                conn.close()
        raise RPCError("invalid_session")


def parse_stats(payload, modern):
    if not isinstance(payload, dict):
        raise RPCError("invalid_response")
    if modern:
        if payload.get("jsonrpc") != "2.0" or payload.get("id") != 1 or "error" in payload:
            raise RPCError("invalid_response")
        value = payload.get("result")
    else:
        value = payload.get("arguments") if payload.get("result") == "success" else None
    if not isinstance(value, dict):
        raise RPCError("invalid_response")
    cumulative = value.get("cumulative_stats" if modern else "cumulative-stats")
    if not isinstance(cumulative, dict):
        raise RPCError("invalid_response")
    keys = (("downloaded_bytes", "uploaded_bytes", "session_count", "download_speed", "upload_speed")
            if modern else ("downloadedBytes", "uploadedBytes", "sessionCount", "downloadSpeed", "uploadSpeed"))
    numbers = [integer(cumulative.get(key)) for key in keys[:3]] + [integer(value.get(key)) for key in keys[3:]]
    # 持久化 SQLite 整数；拒绝错误类型和异常大值。
    if any(n is None or n > (2**63 - 1) for n in numbers):
        raise RPCError("invalid_response")
    return dict(zip(("rx", "tx", "sessionCount", "rxRate", "txRate"), numbers))


def collect(client, store, out, name, previous, interval, now=None):
    now = time.time() if now is None else now
    key = hashlib.sha256(("transmission-rpc:" + name).encode()).hexdigest()
    row = {"key": key, "name": name, "source": "transmission-rpc",
           "rxRate": None, "txRate": None, "lifetime": None, "rpcStatus": "unavailable"}
    current = None
    try:
        stat = client.stats()
        current = {"id": str(stat["sessionCount"]), "interfaces": [], "time": now, **stat}
        diff = delta(previous, current, now, interval)
        with store.db:
            if diff is not None:
                store.add(key, name, int(now), diff[0], diff[1])
        row.update(rxRate=stat["rxRate"], txRate=stat["txRate"],
                   lifetime={"rx": stat["rx"], "tx": stat["tx"]}, rpcStatus="available")
    except (OSError, http.client.HTTPException, ValueError, RPCError) as exc:
        # 不输出地址、请求、认证信息或第三方响应。失败重建基线。
        row["rpcStatus"] = "authentication" if isinstance(exc, RPCError) and str(exc) == "authentication" else "unavailable"
    row.update(store.summary(key, int(now)))
    store.purge(int(now))
    publish(out / "history.json", {"key": key, "source": row["source"], "timezone": store.zone.key,
                                  "history": store.history(key, int(now))})
    publish(out / "latest.json", {"time": int(now), "interval": interval, "timezone": store.zone.key, "row": row})
    return current


def main():
    os.umask(0o077)
    out = Path(os.environ.get("TR_METRICS_DIR", "/trmetrics"))
    out.mkdir(parents=True, exist_ok=True)
    name = os.environ.get("TR_CONTAINER_NAME", "transmission")
    if not NAME_PATTERN.fullmatch(name):
        raise ValueError("Invalid container name")
    interval = max(10, min(120, int(os.environ.get("MONITOR_INTERVAL", "15"))))
    days = max(31, min(400, int(os.environ.get("MONITOR_RETENTION_DAYS", "400"))))
    password_file = os.environ.get("TR_RPC_PASSWORD_FILE")
    password = Path(password_file).read_text().rstrip("\r\n") if password_file else ""
    client = Transmission(int(os.environ.get("TR_RPC_PORT", "9091")), os.environ.get("TR_RPC_USERNAME", ""), password)
    store = Store(out / "metrics.sqlite3", ZoneInfo(os.environ.get("TZ", "UTC")), days)
    previous = None
    while True:
        started = time.monotonic()
        try:
            previous = collect(client, store, out, name, previous, interval)
        except (OSError, sqlite3.Error, ValueError) as error:
            print("Transmission collection failed:", type(error).__name__, flush=True)
            previous = None
        time.sleep(max(1, interval - (time.monotonic() - started)))


if __name__ == "__main__":
    main()
