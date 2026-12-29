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
