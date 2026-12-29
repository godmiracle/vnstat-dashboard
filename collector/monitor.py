"""Optional local-only Docker statistics collector; no listening socket and no container mutations."""
import concurrent.futures
import datetime as dt
import hashlib
import http.client
import json
import os
import re
import socket
import sqlite3
import tempfile
import time
from pathlib import Path
from zoneinfo import ZoneInfo

ID = re.compile(r"^[0-9a-f]{64}$")
PERIODS = {"five": (300, 2), "hour": (3600, 90), "day": (86400, 400)}
MAX_BYTES = 8 * 1024 * 1024


def integer(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


class DockerConnection(http.client.HTTPConnection):
    def __init__(self, socket_path):
        super().__init__("localhost", timeout=4)
        self.socket_path = socket_path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.socket_path)


def docker_get(socket_path, path):
    # 固定 GET 端点；不实现通用代理、HTTP 监听或 Docker 写操作。
    if path != "/containers/json?all=1" and not re.fullmatch(r"/containers/[0-9a-f]{64}/stats\?stream=false", path):
        raise ValueError("Unsupported endpoint")
    conn = DockerConnection(socket_path)
    try:
        conn.request("GET", path, headers={"Accept": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError("Docker statistics unavailable")
        payload = response.read(MAX_BYTES + 1)
        if len(payload) > MAX_BYTES:
            raise RuntimeError("Docker response exceeds limit")
        return json.loads(payload)
    finally:
        conn.close()


def stats_for(container, stat):
    mode = container.get("HostConfig", {}).get("NetworkMode", "")
    key = hashlib.sha256(container["Names"][0].lstrip("/").encode()).hexdigest()
    row = {"key": key, "id": container["Id"], "name": container["Names"][0].lstrip("/"),
           "state": container.get("State", "unknown"), "mode": mode, "rx": None, "tx": None,
           "cpu": None, "mem": None, "memLimit": None, "read": None, "write": None}
    if not stat:
        row["networkStatus"] = "stopped" if row["state"] != "running" else "unavailable"
        return row
    networks = stat.get("networks") or {}
    if mode == "host" or mode.startswith("container:"):
        row["networkStatus"] = "shared"
    elif mode == "none":
        row["networkStatus"] = "none"
    elif networks:
        counters = [(integer(x.get("rx_bytes")), integer(x.get("tx_bytes"))) for x in networks.values()]
        if all(x is not None and y is not None for x, y in counters):
            row.update(rx=sum(x for x, y in counters), tx=sum(y for x, y in counters), networkStatus="available")
        else:
            row["networkStatus"] = "unavailable"
    else:
        row["networkStatus"] = "unavailable"
    cpu, pre = stat.get("cpu_stats", {}), stat.get("precpu_stats", {})
    try:
        delta = cpu["cpu_usage"]["total_usage"] - pre["cpu_usage"]["total_usage"]
        system = cpu["system_cpu_usage"] - pre["system_cpu_usage"]
        cpus = cpu.get("online_cpus") or len(cpu["cpu_usage"].get("percpu_usage", []))
        if delta >= 0 and system > 0 and cpus > 0:
            row["cpu"] = round(delta / system * cpus * 100, 2)
    except (KeyError, TypeError):
        pass
    mem = stat.get("memory_stats", {})
    usage = integer(mem.get("usage"))
    cache = mem.get("stats", {}).get("total_inactive_file", mem.get("stats", {}).get("inactive_file", 0))
    if usage is not None:
        row["mem"] = max(0, usage - (integer(cache) or 0))
    row["memLimit"] = integer(mem.get("limit"))
    io = stat.get("blkio_stats", {}).get("io_service_bytes_recursive")
    if isinstance(io, list):
        for name in ("read", "write"):
            values = [integer(x.get("value")) for x in io if str(x.get("op", "")).lower() == name]
            if values and all(x is not None for x in values):
                row[name] = sum(values)
    # 记录接口集合指纹，IP/网络重新连接时不要将不同接口的计数器相减。
    row["interfaces"] = sorted(networks)
    return row


def bucket(timestamp, period, zone):
    local = dt.datetime.fromtimestamp(timestamp, zone)
    if period == "day":
        return int(local.replace(hour=0, minute=0, second=0, microsecond=0).timestamp())
    return int(local.replace(minute=(local.minute // 5 * 5 if period == "five" else 0), second=0, microsecond=0).timestamp())


def delta(previous, current, now, interval):
    if not previous or previous["id"] != current["id"] or previous.get("interfaces") != current.get("interfaces"):
        return None
    elapsed = now - previous["time"]
    if elapsed <= 0 or elapsed > interval * 3:
        return None
    if any(x is None for x in (current["rx"], current["tx"], previous["rx"], previous["tx"])):
        return None
    rx, tx = current["rx"] - previous["rx"], current["tx"] - previous["tx"]
    if rx < 0 or tx < 0:
        return None
    return rx, tx, elapsed


class Store:
    def __init__(self, path, zone, days=400):
        self.db = sqlite3.connect(path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS totals(key TEXT PRIMARY KEY, name TEXT NOT NULL, rx INTEGER NOT NULL, tx INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS buckets(key TEXT NOT NULL, period TEXT NOT NULL, start INTEGER NOT NULL, rx INTEGER NOT NULL, tx INTEGER NOT NULL,
            PRIMARY KEY(key,period,start));
        CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        """)
        self.zone, self.days = zone, days
        # 更改统计时区不悄悄混合两种自然日边界。
        recorded = self.db.execute("SELECT value FROM settings WHERE key='timezone'").fetchone()
        if recorded and recorded[0] != zone.key:
            raise RuntimeError("Metrics DB timezone differs; choose original TZ or a new volume")
        self.db.execute("INSERT OR IGNORE INTO settings VALUES('timezone',?)", (zone.key,))
        self.db.commit()

    def add(self, key, name, now, rx, tx):
        # 只保存观测区间增量。首样本、重启、计数回退、采集断档均不补造流量。
        self.db.execute("""INSERT INTO totals VALUES(?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET
          rx=rx+excluded.rx,tx=tx+excluded.tx,last=excluded.last,name=excluded.name""", (key, name, rx, tx, now, now))
        for period in PERIODS:
            self.db.execute("""INSERT INTO buckets VALUES(?,?,?,?,?) ON CONFLICT(key,period,start)
              DO UPDATE SET rx=rx+excluded.rx,tx=tx+excluded.tx""", (key, period, bucket(now, period, self.zone), rx, tx))

    def summary(self, key, now):
        row = self.db.execute("SELECT rx,tx,first,last FROM totals WHERE key=?", (key,)).fetchone()
        if not row:
            return {"total": None, "today": None, "month": None, "first": None, "last": None}
        local = dt.datetime.fromtimestamp(now, self.zone)
        def usage(start):
            rx,tx = self.db.execute("SELECT SUM(rx),SUM(tx) FROM buckets WHERE key=? AND period='day' AND start>=?", (key,start)).fetchone()
            return {"rx":rx,"tx":tx} if rx is not None else None
        return {"total":{"rx":row[0],"tx":row[1]}, "first":row[2], "last":row[3],
                "today":usage(bucket(now,"day",self.zone)),
                "month":usage(int(local.replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp()))}

    def history(self, key, now):
        result = {}
        for period, (_, retention) in PERIODS.items():
            rows = self.db.execute("SELECT start,rx,tx FROM buckets WHERE key=? AND period=? AND start>=? ORDER BY start",
                                   (key, period, now - min(retention,self.days)*86400)).fetchall()
            result[period] = [{"time":x,"rx":y,"tx":z} for x,y,z in rows]
        return result

    def purge(self, now):
        for period, (_, retention) in PERIODS.items():
            self.db.execute("DELETE FROM buckets WHERE period=? AND start<?", (period, now-min(retention,self.days)*86400))
        self.db.commit()


def publish(path, value):
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as f:
        tmp = Path(f.name)
        try:
            json.dump(value, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            f.flush()
            os.fchmod(f.fileno(), 0o644)
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    os.replace(tmp, path)


def host_stats(proc, previous):
    try:
        line = (proc / "stat").read_text().splitlines()[0].split()
        n = list(map(int, line[1:9]))
        total, idle = sum(n), n[3] + n[4]
        cpu = None
        if previous and total > previous[0] and idle >= previous[1]:
            cpu = round(100*(1-(idle-previous[1])/(total-previous[0])),2)
        mem = {x.split(":")[0]: int(x.split()[1])*1024 for x in (proc/"meminfo").read_text().splitlines() if ":" in x}
        return {"cpu":cpu, "mem":mem["MemTotal"]-mem["MemAvailable"], "memTotal":mem["MemTotal"]}, (total,idle)
    except (OSError, ValueError, IndexError, KeyError):
        return None, None


def collect_once(socket_path, previous, store, out, interval, proc, prev_host, export_history):
    containers = docker_get(socket_path, "/containers/json?all=1")
    if not isinstance(containers, list):
        raise RuntimeError("Invalid Docker list")
    containers = [c for c in containers if ID.fullmatch(c.get("Id","")) and c.get("Names")]
    # container:<name/id> 共享某个容器的网络命名空间：无法将包含对方的
    # 网卡统计归到单个容器，所有相关容器都标为 shared。
    targets = [c.get("HostConfig", {}).get("NetworkMode","").split(":",1)[1]
               for c in containers if c.get("HostConfig", {}).get("NetworkMode","").startswith("container:")]
    shared_ids = {c["Id"] for c in containers if any(
        c["Id"].startswith(target) or target in [name.lstrip("/") for name in c["Names"]] for target in targets if target)}
    def sample(c):
        stat = None
        if c.get("State") == "running":
            try:
                stat = docker_get(socket_path, "/containers/"+c["Id"]+"/stats?stream=false")
            except (OSError, RuntimeError, ValueError, http.client.HTTPException):
                pass
        row = stats_for(c, stat)
        if c["Id"] in shared_ids:
            row.update(rx=None,tx=None,networkStatus="shared")
        row["time"] = time.time()
        return row
    # 有界并发，避免几 dozen 容器逐一读取导致采样拖延。
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(sample, containers))
    latest = {}
    now = int(time.time())
    with store.db:
        for row in rows:
            key = row["key"]
            diff = delta(previous.get(key), row, row["time"], interval)
            row["rxRate"] = row["txRate"] = None
            if diff is not None:
                rx,tx,elapsed = diff
                store.add(key,row["name"],int(row["time"]),rx,tx)
                row["rxRate"],row["txRate"] = round(rx/elapsed,2),round(tx/elapsed,2)
            latest[key] = row.copy()
            row.update(store.summary(key,now))
            for private in ("interfaces","id","rx","tx"):
                row.pop(private,None)
        # 容器已删除仍保留历史；同名重建用新的 ID 作为新基线。
        for key,name in store.db.execute("SELECT key,name FROM totals").fetchall():
            if key not in latest:
                rows.append({"key":key,"name":name,"state":"removed","mode":"","networkStatus":"unavailable",
                             "rxRate":None,"txRate":None,"cpu":None,"mem":None,"memLimit":None,
                             "read":None,"write":None,**store.summary(key,now)})
    host, prev_host = host_stats(proc,prev_host)
    if export_history:
        store.purge(now)
        for row in rows:
            publish(out/"history"/(row["key"]+".json"),{"key":row["key"],"timezone":store.zone.key,"history":store.history(row["key"],now)})
    publish(out/"latest.json",{"time":now,"interval":interval,"timezone":store.zone.key,"host":host,"containers":rows})
    return latest, prev_host


def main():
    os.umask(0o077)
    out=Path(os.environ.get("METRICS_DIR","/metrics"))
    out.mkdir(parents=True,exist_ok=True)
    (out/"history").mkdir(mode=0o755,exist_ok=True)
    (out/"history").chmod(0o755)
    interval=max(10,min(120,int(os.environ.get("MONITOR_INTERVAL","15"))))
    days=max(31,min(400,int(os.environ.get("MONITOR_RETENTION_DAYS","400"))))
    store=Store(out/"metrics.sqlite3",ZoneInfo(os.environ.get("TZ","UTC")),days)
    old,host,exported={},None,0
    while True:
        started=time.monotonic()
        try:
            export=time.monotonic()-exported>=60
            old,host=collect_once(os.environ.get("DOCKER_SOCKET","/var/run/docker.sock"),old,store,out,interval,
                                  Path(os.environ.get("HOST_PROC","/host/proc")),host,export)
            if export: exported=time.monotonic()
        except (OSError,RuntimeError,ValueError,http.client.HTTPException,sqlite3.Error) as error:
            print("Collection failed:",type(error).__name__,flush=True)
            old={}
        time.sleep(max(1,interval-(time.monotonic()-started)))


if __name__=="__main__":
    main()
