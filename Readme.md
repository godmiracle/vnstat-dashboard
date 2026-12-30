<div align="center">
  <img src="https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/logo.png" alt="Logo" width=500px>
</div>

# VNStat Dashboard

A sleek, responsive, containerized web dashboard to visualize network interface statistics using [`vnstat`](https://github.com/vergoh/vnstat).

---

## 🌐 Fork 更新说明 / What's new (v0.1.0)

本仓库基于 [Kshitiz-b/vnstat-dashboard](https://github.com/Kshitiz-b/vnstat-dashboard) 的 MIT 许可版本进行移动端体验优化，保留原作者、原有 vnStat 统计数据及接口。

**本次改动**

| 分类 | 新增及优化 |
| --- | --- |
| 中文支持 | 新增简体中文，默认中文；设置中可切换 English，语言偏好本地保存 |
| 响应式布局 | 修复全局网格样式冲突、数字溢出和卡片重叠；针对手机、平板、电脑分别调整布局，五个时间范围无需横向滚动 |
| 总览 | 累计流量突出显示，接收、发送、今日、本月独立卡片；统计起始时间和数据更新时间精简展示 |
| 网卡与刷新 | 首页直接切换网卡、手动刷新、每分钟自动刷新（可关闭），显示上次成功读取时间；后台标签暂停定时请求，刷新失败保留同网卡旧数据 |
| 历史记录 | 手机端日期时间合并，宽屏独立列；接收/发送/总计完整展示，保留零流量记录 |
| 趋势图 | 手机端缩减坐标标签、优化布局和触控查看；快捷选择最近的小时、日、月、年记录，保留时间范围筛选 |
| 统计准确性 | 修复单方向流量总计、缺失字段预测问题；按 vnStat 来源时区确定今日/本月，无对应记录显示 —，支持更大流量单位 |
| 视觉及使用体验 | 暗色与浅色主题适配、统一间距和字号、优化设置弹窗；更新 Web App manifest，可通过支持的浏览器添加至主屏幕 |
| Docker 发布 | GHCR 公开镜像支持 Linux amd64/arm64；默认使用 latest，保留版本标签回退；仅手动 Actions，分别使用原生 AMD64/ARM64 runner，成功后合并 manifest |

**兼容性与验收：** 原 Express 后端、vnStat JSON API 和数据库结构均未改变。生产构建与 4 项单元测试通过；使用合成数据在 Chrome 验证 320、375、390、430、768、1024、1440px 共 7 种宽度 × 5 个页面，以及语言、主题、刷新失败和时间筛选等交互。公开 GHCR 的 latest 与 v0.1.0 双架构 manifest 均已匿名访问验证。自动刷新是读取 vnStat 的现有统计，而非实时带宽测速。

English summary: Simplified Chinese (default) and English locale selection, mobile-first responsive cards/tables/charts, today/month traffic, homepage interface selection, one-minute refresh with stale-data fallback, compact time ranges, updated web app manifest, and multi-architecture GHCR images. Original vnStat backend, JSON API, and database format remain unchanged.

### 🐳 快速升级 / Upgrade an existing deployment

保留现有 Compose 的网络、端口、时区和历史数据挂载，仅替换镜像：

```yaml
image: ghcr.io/godmiracle/vnstat-dashboard:latest
```

```bash
docker compose pull
docker compose up -d
```

不要删除或初始化已有数据库目录。回滚时可改为已验证的旧镜像固定标签或摘要；不要执行 `docker compose down -v`。完整说明：[移动端改造与部署](docs/移动端改造与部署.md)。

---

## ✨ Features

- Periodic traffic statistics from `vnstat`
- Graphs for Hourly, Daily, Monthly, Yearly usage
- Responsive, dark-mode friendly UI
- Dockerized for portability
- Uses a single container for backend + frontend
- **Automatic Interface Detection** – no hardcoded `eth0`, `wlan0` etc.
- **Interface Aliases** – displays vnStat interface aliases alongside their interface IDs
- Custom interface filtering via environment variables
- Works on ARM (Raspberry Pi) and x86 systems

---

## 📦 Technologies Used

- **Frontend**: React + CSS + Recharts
- **Backend**: Node.js + Express
- **System**: vnStat CLI
- **Containerization**: Docker (multi-stage Alpine build)

---

## 🚀 Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/godmiracle/vnstat-dashboard.git
cd vnstat-dashboard
```

### 2. Build Docker Image

GHCR 发布使用原生 Linux x86_64（ubuntu-24.04）和 aarch64（ubuntu-24.04-arm）分别打包，不使用 QEMU。绿联 DXP4800 等 Intel/AMD NAS 自动拉取 amd64 镜像。两种镜像均通过原生运行检查后才合并发布 version 和 latest；打包超时自动终止，失败不会覆盖旧 latest。

```bash
docker build -t vnstat-dashboard .
```

### 3. Run the Container

Make sure to use `--privileged` so that `vnstat` inside the container can access system data:

```bash
docker run -d \
  --name vnstat-dashboard \
  --privileged \
  --network host \
  -v /var/lib/vnstat:/var/lib/vnstat:ro \
  ghcr.io/godmiracle/vnstat-dashboard:latest
```

### 4. Access the Dashboard

Open your browser and navigate to:

```
http://localhost:8050
```

---

## 🐳 Using Docker Compose

A ready-to-use `docker-compose.yaml` is included:

```yaml
services:
  vnstat-dashboard:
    image: ghcr.io/godmiracle/vnstat-dashboard:latest
    network_mode: host
    privileged: true
    environment:
      - TZ=UTC  # Timezone vnStat reports timestamps in, e.g. Europe/Monaco (optional)
    volumes:
      - /var/lib/vnstat:/var/lib/vnstat:ro
    restart: unless-stopped
```

Run with:

```bash
docker compose up -d
```

---

## 🧭 Environment Variables

| Variable | Description | Default |
|-----------|--------------|----------|
| `PORT` | Port the app listens on | `8050` |
| `FRONTEND_DIR` | Path to built frontend | `frontend-build` |
| `ALLOWED_PREFIXES` | Comma-separated list of allowed interface prefixes | `eth,enp,wlan,wlp,tailscale,docker` |
| `ALLOWED_INTERFACES` | Explicit interface names (overrides prefix detection) | *(none)* |
| `TZ` | Container timezone in IANA format (e.g. `Europe/Monaco`, `Asia/Almaty`). Auto-detected from host if not set | auto-detected / `UTC` |

> **Timezone note:** `TZ` sets the zone in which **vnStat reports** its wall-clock timestamps
> (and the zone the dashboard uses to interpret them). vnStat is invoked as a child process of the backend
> and is always given the same `TZ` reported by `/api/config`, so the conversion is self-consistent -
> it does **not** need to match the host's timezone. If `TZ` is unset, the container's system zone is used.

---

## 🖼️ Screenshots (upstream examples)

![Dashboard Preview](https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/home.png)
![Hourly Dashboard Preview](https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/hourly.png)
![Daily Dashboard Preview](https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/daily.png)
![Monthly Dashboard Preview](https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/monthly.png)
![Yearly Dashboard Preview](https://raw.githubusercontent.com/Kshitiz-b/vnstat-dashboard/refs/heads/main/preview/yearly.png)

---

## 🔧 Requirements

- Docker installed
- `vnstat` installed and daemon running on host (`sudo apt install vnstat`)
- Raspberry Pi or any ARMv8/AMD64 compatible Linux device

---

## 🐳 Ports & API

- **Frontend + API served on same port**: `8050`
- Backend API Endpoints:
  - `/api/interfaces` → List of available interfaces and their vnStat aliases
  - `/api/vnstat/:interface` → Detailed JSON data for that interface

### `/api/interfaces`

Returns the available interfaces along with their configured vnStat aliases:

```json
{
  "interfaces": [
    {
      "id": "docker0",
      "alias": "Docker Bridge"
    },
    {
      "id": "eth0",
      "alias": null
    }
  ]
}
```

Interfaces without a configured alias return `null`.

---

## 🧩 Directory Structure

```
.
├── backend/
│   └── server.js
├── frontend/
│   ├── public/
│   └── src/
├── preview/
├── docker-compose.yml
├── Dockerfile
└── README.md
```

---

## 📛 Customization

- Configure detection rules in `backend/server.js`
- Change UI/theme in `frontend/src/App.js` or TailwindCSS

### Interface Aliases

vnStat interface aliases can be configured using:

```bash
sudo vnstat -i <interface> --setalias "<alias>"
```

For example:

```bash
sudo vnstat -i docker0 --setalias "Docker Bridge"
```

The dashboard displays the alias alongside the underlying interface ID, for example:

`Docker Bridge (docker0)`

---

## 📝 License

MIT © [Kshitiz](https://github.com/Kshitiz-b)

## 🐳 Optional NAS & Docker monitoring / 容器资源与流量监控 (v0.2.0)

- Native host interface live RX/TX rates, observed peaks, 24-hour chart, previous-period comparison and CSV export.
- Optional isolated Docker collector with SQLite-backed traffic totals, per-container historical trends, live rates, CPU, memory, disk I/O and host resource summary.
- Host/shared network modes are explicitly not independently attributable. Container statistics include LAN/internal traffic, not only WAN. The original vnStat database stays intact.
- 容器监控为可选特性，部署时保留原有 Compose 配置，并按 [容器监控与部署说明](docs/容器监控.md) 叠加独立采集器。网页容器不直接接入 Docker socket，采集历史保存在单独的持久卷内。
- 本地验收：5 项前端、4 项采集器、2 项 Node 单测，真实 Express 合成接口测试及 35 项网卡页面 + 7 种容器页面尺寸验收通过；真实 NAS 权限与数据需在实际部署后验证。

### 绿联 NAS：一份 Compose 同时监控物理网卡和 Docker 容器

适用于已经在 NAS 上使用 vnStat、希望继续使用原网页端口和历史数据库的场景。以下以 DXP4800、`eth0`、上海时区为例。（其他 NAS 请按实际网卡、数据目录及时区调整。）

```yaml
services:
  vnstat-dashboard:
    image: ghcr.io/godmiracle/vnstat-dashboard:latest
    container_name: vnstat-dashboard
    network_mode: host
    privileged: true
    restart: unless-stopped
    volumes:
      - /volume1/docker/vnstat/data:/var/lib/vnstat
      - /etc/localtime:/etc/localtime:ro
      - /usr/share/zoneinfo/Asia/Shanghai:/usr/share/zoneinfo/Asia/Shanghai:ro
      - vnstat-monitor-data:/metrics:ro
    environment:
      TZ: Asia/Shanghai
      PORT: "8050"
      ALLOWED_INTERFACES: eth0
    command: ["sh", "-c", "vnstatd -d && exec node server.js"]

  vnstat-monitor:
    image: ghcr.io/godmiracle/vnstat-dashboard:latest
    container_name: vnstat-monitor
    command: ["python3", "-B", "/app/collector/monitor.py"]
    restart: unless-stopped
    network_mode: none
    read_only: true
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    environment:
      TZ: Asia/Shanghai
      MONITOR_INTERVAL: "15"
      MONITOR_RETENTION_DAYS: "400"
      METRICS_DIR: /metrics
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - /proc/stat:/host/proc/stat:ro
      - /proc/meminfo:/host/proc/meminfo:ro
      - vnstat-monitor-data:/metrics

volumes:
  vnstat-monitor-data:
```

- **更新现有项目**：在绿联 Docker 项目中编辑现有 Compose，确认原数据目录、时区、网卡、端口和启动方式未被误改，再拉取镜像并重新部署。若宿主机不包含示例时区文件，请沿用已经正常运行的时区配置。命令行用户也可在同一 Compose 项目目录执行 `docker compose config`、`docker compose pull`、`docker compose up -d`。
- **打开监控**：仍通过 `http://<NAS-IP>:8050` 进入原页面，切换到容器监控。等待至少两个采样周期后查看实时速率与趋势。
- **保留数据**：网卡历史继续保存在原 vnStat 数据目录；容器历史单独保存在 Compose 命名卷 `vnstat-monitor-data`。首次启用仅建立基线，之后才累计，不会补算以前的容器流量。不要执行 `docker compose down -v` 或删除数据卷。
- **采样设置**：默认每 15 秒采样，支持 10–120 秒；历史保留最长 400 天，按不同时间粒度聚合。网页容器只读采集结果，采集器不开放网络端口。
- **统计口径**：容器流量包含内网、容器间和外网通信，并非纯公网流量；host 和共享网络命名空间不能独立归属。避免与物理网卡流量相加。CPU、内存和磁盘 I/O 与流量统计是独立指标。
- 此示例与仓库的基础配置及可选采集器配置一致；绿联实际环境的权限、网卡和采样仍需部署后验证。

### 访问安全 / Access security

当前 v0.2.0 网页及 API **没有内置访问密码**。不要把 8050 端口直接映射到公网；在可信家庭局域网内使用，并限制能访问的设备。若需远程访问，优先使用可信的私有 VPN，或使用具有身份验证和 HTTPS 的反向代理，同时确保原始端口只对可信客户端或代理可达，避免绕开认证直接访问 API。仅有 HTTPS 并不能代替身份验证。

容器监控会显示容器名称、状态、流量和主机资源使用等信息。Docker socket 即使以 `:ro` 挂载也不能视为仅有 API 读取权限；其权限可能影响宿主机。只在自己的可信 NAS 上启用采集器，不把 socket 挂入网页服务，也不要对外开启 Docker daemon。若不需要容器监控，可以保留原基础 Compose 并停止采集器。可选内置访问密码属于后续功能建议，并非当前版本已提供的配置项。

更多关于历史聚合、资源指标、权限及部署限制的说明，见 [容器监控与部署](docs/容器监控.md)。

## Transmission host 网络单独统计（可选）

普通 Docker 统计无法区分 host 共享网络。新增独立 Transmission 采集器，使用本机官方 RPC 会话统计读取实时速度及累计传输量；保留原 host 网络和做种配置，网页不用接触 RPC 凭据。容器卡片标明 RPC 应用传输来源，今日、本月、趋势仅统计启用后的观测区间，并独立显示 TR 自身累计。部署及认证配置详见 [Transmission 监控](docs/Transmission监控.md)。此功能需要包含该改动的新镜像，旧 v0.2.0 不支持。

### 容器列表显示设置 / Monitor component visibility (v0.3.1)

默认隐藏本项目自身的 `vnstat-dashboard`、`vnstat-monitor`、`vnstat-transmission` 容器（含 Compose 自动命名），业务 Transmission 卡片不隐藏。“显示监控组件”开关可恢复显示，设置保存在当前浏览器。搜索及 CSV 导出跟随列表筛选；宿主机运行容器数仍为全部容器。此设置只影响页面，不停止采集，不删除容器或历史数据。

设置页按通用、监控、默认页面、展示四组布局，桌面保留紧凑弹窗，手机采用整页设置、固定标题和内部滚动；监控组件显示偏好可在设置与容器列表两处同步修改。支持中英、深浅色、键盘 Esc 关闭及焦点恢复。

### 按流量统计能力筛选（v0.3.2）

设置及容器列表均可开启“仅显示可统计流量的容器”，默认关闭。Lucky 等 host 共享网络且无历史流量数据的容器隐藏；能够独立统计的容器（包括当前零速率）、有有效历史流量的容器，以及 Transmission RPC 业务卡片（包括暂时认证失败/过期提示）均保留。与监控自身容器开关叠加，列表与 CSV 一致，宿主机资源/运行数量不变；无数据删除或采集变更。

### 项目与版本入口（v0.3.3）

页面底部提供 [当前维护项目](https://github.com/godmiracle/vnstat-dashboard) 主入口，并单独保留 [原项目](https://github.com/Kshitiz-b/vnstat-dashboard) 与原作者 Kshitiz-b 的署名和 MIT 许可。界面版本从 frontend/package.json 自动读取，发布工作流核对镜像 tag，避免显示过期版本。该修改不影响采集、配置、密码或历史数据。
