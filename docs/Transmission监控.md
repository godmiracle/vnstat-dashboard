# Transmission host 网络监控

Transmission 使用 host 网络时，原 Docker 采集器无法把共享网卡字节独立归属给它。可选第三个服务只连接同一 NAS 的 IPv4 回环地址，调用 Transmission 官方会话统计接口，支持旧版 RPC 与新版 JSON-RPC（依据官方版本响应头协商）。它不会列举种子、修改任务、暂停下载、改变网络模式或修改原有 TR 配置。没有服务器监听端口，也不挂载 Docker socket。

## 绿联 NAS 配置

需要包含本功能的新镜像（旧 v0.2.0 不包含采集器）。保留原有两个服务及其数据卷，在同一个 Compose 中：

1. 为 `vnstat-dashboard` 的原 volumes 增加 `- vnstat-transmission-data:/trmetrics:ro`。
2. 在现有 `services` 中添加下列服务。时区须与现有 Docker 监控卷一致；端口为同一 NAS 的 TR RPC 端口，默认 9091。容器名称要与 Docker 中相同，默认 transmission。
3. 在顶层 `volumes` 添加 `vnstat-transmission-data:`，不要删除已有卷。

```yaml
  vnstat-transmission:
    image: ghcr.io/godmiracle/vnstat-dashboard:latest
    command: ["python3", "-B", "/app/collector/transmission.py"]
    network_mode: host
    restart: unless-stopped
    read_only: true
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    environment:
      TZ: Asia/Shanghai
      MONITOR_INTERVAL: "15"
      MONITOR_RETENTION_DAYS: "400"
      TR_CONTAINER_NAME: transmission
      TR_RPC_PORT: "9091"
      TR_METRICS_DIR: /trmetrics
    volumes:
      - vnstat-transmission-data:/trmetrics
```

也可使用仓库 `docker-compose.transmission.yaml` 叠加在原来的配置之后。仅当 TR 已经通过本机 IPv4 回环地址提供标准 RPC 路径时才可使用；不改变 TR 的访问控制或防火墙。不要将 RPC 端口开放到公网。

如果 Transmission 已配置认证，保留原认证。在采集器的 environment 中添加 `TR_RPC_USERNAME`（已有 TR 用户名）和 `TR_RPC_PASSWORD_FILE: /run/secrets/tr-rpc-password`，并在采集器 volumes 中添加一个私有密码文件的只读映射（例如 `./tr-rpc-password.txt:/run/secrets/tr-rpc-password:ro`）。密码文件只含原有密码，限制宿主机文件访问权限，不提交 Git、不发到聊天或公开日志。无需为采集器关闭 TR 认证。采集器成功或失败仅发布统计数据及简短状态，不发布 URL、凭据或原始响应。

## 数据口径与限制

- 卡片显示 RPC 应用上传/下载速度，今日、本月、累计和 24 小时/7 天/31 天趋势使用启用后的观测增量；详情另列 TR 自身累计字节。
- 原 Docker 监控的 CPU、内存、磁盘 I/O 继续使用 Docker 统计。同名 host 容器的卡片显示 RPC 流量，流量历史使用独立标识与单独数据库；bridge 容器的 Docker 原统计不覆盖。
- RPC 应用传输字节与物理网卡真实字节不同，不包括完整网络协议开销，不能与网卡总流量相加。
- 首次采集、失败、明显断档、会话重启、计数回退仅重建基线，不补造历史。失联后不显示上次速度为实时值。认证失败显示 RPC 认证失败。
- 可选服务不公开 HTTP 监听；它需要 host 网络访问自身主机的回环 RPC，但没有 Docker socket。网页只读独立数据卷；监控网页本身仍需局域网限制或认证反代。
- 历史卷独立保留，可用原 Compose 不启用此服务。不要用 `down -v` 删除历史卷。

协议：[Transmission 官方 RPC 规范](https://github.com/transmission/transmission/blob/main/docs/rpc-spec.md)。
