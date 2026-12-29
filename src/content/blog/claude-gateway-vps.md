---
title: VPS 部署 Claude 反代：CLIProxyAPI 与 magpie
description: 用 CLIProxyAPI 管理 Claude OAuth，magpie 分发网关 key，再经 Cloudflare Tunnel 对外提供 HTTPS。国外 VPS 可直连 Anthropic，国内 VPS 则先架一层 ShellCrash 透明代理。
publishDate: '2026-12-22 13:50:00'
tags:
- 网络
- claude
- cliproxyapi
- magpie
- cloudflare-tunnel
- docker-compose
- shellcrash
- mihomo
---

本文从一台空白的 VPS 开始，搭一个给 Claude Code 用的反代。按线路分两种方案，后面的 CLIProxyAPI、magpie 和 Cloudflare Tunnel 部分完全相同：

- **国外 VPS**：能直连 `api.anthropic.com`，出站不需要代理，跳过第三节。
- **国内 VPS**：需要先装 ShellCrash 做透明代理，见第三节。

步骤整理自 2026-12 的一次实际部署，当时踩到的坑已经提前写进配置。文中的 IP、域名、UUID 和密钥都是占位符。

> [!WARNING/使用前确认]
> 用订阅账号的 OAuth 凭据做反代，可能不符合服务商条款，账号有被限制的风险。请先阅读 Anthropic 的服务条款和当地法规。本文只讨论自用场景。

## 一、架构

```mermaid
flowchart TB
  accTitle: Claude Code 经 Cloudflare Tunnel 进入 magpie 和 CLIProxyAPI，国外 VPS 直连 api.anthropic.com，国内 VPS 经 ShellCrash 透明代理
  A["Claude Code"]
  B["Cloudflare"]
  C["VPS：cloudflared<br/>host 网络"]
  D["VPS 容器：magpie<br/>网关、管理页"]
  E["VPS 容器：<br/>CLIProxyAPI<br/>Claude OAuth"]
  F["VPS：ShellCrash<br/>Mihomo 内核"]
  G["代理节点"]
  H["api.anthropic.com"]
  A -->|"HTTPS 443"| B
  B <-->|"隧道 TCP 7844<br/>cloudflared 主动直连"| C
  C -->|":3430"| D
  D -->|"Docker 网络 :8317"| E
  E -->|"透明代理 :7892"| F
  F -->|"GEOSITE,anthropic,AI"| G
  G --> H
  E -.->|"国外 VPS 直连"| H
```

| 组件 | 作用 | 监听地址 |
| --- | --- | --- |
| ShellCrash（Mihomo 内核） | 透明代理宿主机和容器的出站流量（仅国内 VPS） | `7890`、`7892`、`7893`、`5335`，仅本机和 Docker 网桥可访问 |
| CLIProxyAPI（CPA） | 保存并刷新 Claude OAuth 凭据，提供 Anthropic 兼容接口 | `127.0.0.1:8317` |
| Oh My CPA | CPA 的 Web 控制台 | `127.0.0.1:8080` |
| magpie | 对外网关，给每个客户端发独立的 key，可设限额 | `127.0.0.1:3430`（管理页和网关，经隧道公开）、`127.0.0.1:3425`（仅网关，本机使用） |
| cloudflared | 主动连到 Cloudflare，把公网域名转发到本机端口 | 无入站端口 |

客户端只拿到 magpie 的 key，接触不到 CPA 的 key 和 OAuth 凭据。

## 二、准备

| 项目 | 要求 |
| --- | --- |
| VPS | `amd64`，使用 systemd 和 nftables（国内 VPS 用 ShellCrash 时需要）。实测 Ubuntu 26.04，内存 3.6 GiB |
| 线路 | 国外 VPS 需能直连 `api.anthropic.com`；国内 VPS 需要下面的代理节点 |
| 代理节点 | 能访问 `api.anthropic.com` 的节点，仅国内 VPS 需要。自建方法见 [VLESS Reality 自建节点部署教程](/blog/vless-reality) |
| 域名 | 托管在 Cloudflare，下文用 `magpie.example.com` |
| Claude 账号 | 能完成 OAuth 登录 |

实测版本：ShellCrash 1.9.4、Mihomo v1.19.35、Docker 29.1.3、Compose 2.40.3、CLIProxyAPI v8.1.35、Oh My CPA v0.5.1、magpie v0.1.7042。

以下命令除特别说明外，都在 VPS 上以 root 执行。

## 三、国内 VPS：部署 ShellCrash

国内 VPS 直连 `api.anthropic.com` 不通，也不方便直接拉 Docker 镜像，需要这层透明代理。国外 VPS 可以跳过本节，直接看第四节。

### 1. 安装脚本

国内 VPS 直连 GitHub 往往不通，这里用 jsDelivr 源：

```bash
export url='https://testingcf.jsdelivr.net/gh/juewuy/ShellCrash@master'
curl -fsSL "$url/install.sh" -o /tmp/install.sh
bash /tmp/install.sh
```

按提示依次选择：

1. 版本选 `2`（稳定版）。
2. 目录选 `1`（`/etc`），再输入 `1` 确认。
3. 别名可以直接输入 `shellcrash`。

装完先不要启动，内核和配置还没有放进去。

### 2. 上传内核、数据库和面板

在**能访问 GitHub 的本机**下载并上传：

```bash
mkdir -p /tmp/sc && cd /tmp/sc
curl -fL -o CrashCore.gz https://github.com/MetaCubeX/mihomo/releases/download/v1.19.35/mihomo-linux-amd64-v1.19.35.gz
curl -fL -o Country.mmdb https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/country.mmdb
curl -fL -o GeoSite.dat https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat
curl -fL -o dist.zip https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip
unzip -q dist.zip
scp CrashCore.gz Country.mmdb GeoSite.dat root@<服务器IP>:/etc/ShellCrash/
ssh root@<服务器IP> 'mkdir -p /etc/ShellCrash/ui /etc/ShellCrash/yamls'
scp -r dist/* root@<服务器IP>:/etc/ShellCrash/ui/
```

如果内核启动时报 CPU 指令集不支持，换成同一版本的 `mihomo-linux-amd64-compatible-v1.19.35.gz`。

### 3. 编写 Mihomo 配置

写入 `/etc/ShellCrash/yamls/config.yaml`，把 `secret` 和 `proxies` 换成自己的：

```yaml
mixed-port: 7890
redir-port: 7892
tproxy-port: 7893
routing-mark: 7894
allow-lan: true
mode: rule
log-level: info
unified-delay: true
tcp-concurrent: true
find-process-mode: off
external-controller: 127.0.0.1:9999
external-ui: /etc/ShellCrash/ui
secret: <面板密钥>

profile:
  store-selected: true

dns:
  enable: true
  listen: 0.0.0.0:5335
  enhanced-mode: fake-ip
  fake-ip-range: 28.0.0.1/8
  fake-ip-filter:
    - "+.argotunnel.com"
    - "+.cfargotunnel.com"
    - "+.lan"
    - "+.local"
  default-nameserver: [223.5.5.5, 119.29.29.29]
  proxy-server-nameserver: [223.5.5.5, 119.29.29.29]
  nameserver: [223.5.5.5, 119.29.29.29]

sniffer:
  enable: true
  parse-pure-ip: true
  sniff:
    TLS: { ports: [443, 8443] }
    HTTP: { ports: [80, 8080-8880], override-destination: true }

proxies:
  - name: node
    type: vless
    server: node.example.com
    port: 443
    uuid: <UUID>
    network: tcp
    tls: true
    udp: true
    flow: xtls-rprx-vision
    servername: node.example.com
    client-fingerprint: chrome
    reality-opts:
      public-key: <Reality 公钥>
      short-id: "<short-id>"

proxy-groups:
  - name: PROXY
    type: select
    proxies: [node]
  - name: AI
    type: select
    proxies: [node]

rules:
  - GEOIP,private,DIRECT,no-resolve
  - GEOSITE,anthropic,AI
  - GEOSITE,cn,DIRECT
  - GEOIP,CN,DIRECT
  - MATCH,PROXY
```

有三处不能随意改：

| 配置 | 原因 |
| --- | --- |
| `fake-ip-range: 28.0.0.1/8` | ShellCrash 的 nftables 规则把 `28.0.0.0/8` 写死为 fake-ip 网段。用 Mihomo 默认的 `198.18.0.1/16` 时，非常用端口的流量不会被接管，会直接连向假 IP |
| `fake-ip-filter` 中的 `argotunnel.com` | 让 cloudflared 拿到真实 IP。它连接的是 7844 端口，不在 ShellCrash 默认接管的端口里，会直连出去 |
| `allow-lan: true`、DNS 监听 `0.0.0.0` | 容器流量从 Docker 网桥进来，只监听回环地址时接不到。哪些网卡能访问，由第 5 步的防火墙限制 |

检查配置：

```bash
gunzip -c /etc/ShellCrash/CrashCore.gz > /tmp/mihomo && chmod +x /tmp/mihomo
/tmp/mihomo -t -d /etc/ShellCrash -f /etc/ShellCrash/yamls/config.yaml
rm /tmp/mihomo
```

最后一行应为 `test is successful`。

### 4. 设置 ShellCrash

```bash
CFG=/etc/ShellCrash/configs/ShellCrash.cfg
for kv in crashcore=meta cpucore=amd64 disoverride=1 dns_mod=fake-ip \
  redir_mod=Tproxy模式 firewall_mod=nftables firewall_area=2 fw_wan=OFF \
  mix_port=7890 redir_port=7892 tproxy_port=7893 dns_redir_port=5335 \
  vm_redir=ON "vm_ipv4='172.16.0.0/12'"; do
  sed -i "/^${kv%%=*}=/d" "$CFG"
  echo "$kv" >> "$CFG"
done
```

| 配置 | 含义 |
| --- | --- |
| `disoverride=1` | 直接使用自己的 YAML，不让 ShellCrash 改写。因此端口要在两边保持一致 |
| `firewall_area=2` | 只接管本机流量，不做局域网网关 |
| `vm_redir=ON`、`vm_ipv4` | 额外接管来自 `172.16.0.0/12` 的容器流量。**漏掉这一项，容器会解析到假 IP，流量却没人转发** |

Docker 默认先从 `172.17.0.0/16` 开始分配网段。如果自定义过地址池，用到了 `192.168.0.0/16`，要把对应网段加进 `vm_ipv4`。

### 5. 限制代理端口

代理和 DNS 端口监听在所有网卡上，不加限制就成了公网上的开放代理。写入 `/etc/nftables-ipproxy.conf`：

```text
table inet ipproxy {
  chain input {
    type filter hook input priority -50; policy accept;
    iifname { "lo", "docker0", "br-*" } accept
    meta l4proto { tcp, udp } th dport { 5335, 7890, 7892, 7893 } counter drop
  }
}
```

> [!IMPORTANT/按网卡放行，不要按源地址]
> 本机发出的 DNS 查询被重定向到 `5335` 后，源地址仍是网卡 IP（`<网卡内网IP>`），不是 `127.0.0.1`。如果规则只放行 `127.0.0.1` 和 Docker 网段，`dig @8.8.8.8` 这类查询会被误丢，最后超时。

写入 `/etc/systemd/system/ipproxy-firewall.service`，让规则开机生效：

```ini
[Unit]
Description=Restrict proxy ports to loopback and Docker networks
After=network-pre.target
Before=network-online.target shellcrash.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c "nft delete table inet ipproxy 2>/dev/null; nft -f /etc/nftables-ipproxy.conf"

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now ipproxy-firewall
nft list table inet ipproxy
```

云厂商的安全组也只放行 SSH，作为第二层保护。

### 6. 保护 resolv.conf 符号链接

Ubuntu 的 `/etc/resolv.conf` 是指向 systemd-resolved 的符号链接。ShellCrash 启停时会对它执行 `sed -i`，把链接替换成普通文件。先给两个脚本加上判断：

```bash
cd /etc/ShellCrash/starts
sed -i.bak '/firewall_area.*resolv\.conf/ s/ && \[ -z / \&\& [ ! -L \/etc\/resolv.conf ] \&\& [ -z /' fw_start.sh
sed -i.bak 's/^sed -i .*shellcrash-dns-repair/[ -L \/etc\/resolv.conf ] || &/' fw_stop.sh
grep -n 'resolv.conf' fw_start.sh fw_stop.sh
```

输出里两处都应出现 `-L /etc/resolv.conf`。ShellCrash 升级会覆盖脚本，所以再加一个 systemd drop-in 兜底：

```bash
mkdir -p /etc/systemd/system/shellcrash.service.d
cat > /etc/systemd/system/shellcrash.service.d/10-keep-resolv-symlink.conf <<'EOF'
[Service]
ExecStartPost=/usr/bin/ln -sfn ../run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
ExecStopPost=/usr/bin/ln -sfn ../run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
EOF
systemctl daemon-reload
```

### 7. 启动并验证

第一次要用 ShellCrash 自己的脚本启动，它会把 systemd 单元里的启动命令改成 Mihomo 的格式：

```bash
USER=root bash /etc/ShellCrash/start.sh start
systemctl enable shellcrash
```

之后用 `systemctl restart shellcrash` 管理即可。

```bash
systemctl is-active shellcrash
readlink /etc/resolv.conf
getent ahostsv4 api.anthropic.com | head -1
getent ahostsv4 region1.v2.argotunnel.com | head -1
curl -s -o /dev/null -w '%{http_code}\n' https://api.anthropic.com/v1/models
```

预期结果：

- 服务为 `active`，`resolv.conf` 仍指向 `../run/systemd/resolve/stub-resolv.conf`。
- `api.anthropic.com` 解析为 `28.x.x.x`，`argotunnel.com` 解析为 `198.41.x.x`。
- 最后一条返回 `401`。请求没带 key，能收到 401 就说明网络已经通了。

面板不对公网开放，在本机建立隧道后访问 `http://127.0.0.1:9999/ui/`，后端地址填 `http://127.0.0.1:9999`，密钥填配置里的 `secret`：

```bash
ssh -L 9999:127.0.0.1:9999 root@<服务器IP>
```

## 四、安装 Docker

```bash
apt-get update
apt-get install -y docker.io docker-compose-v2
```

国外 VPS 能直连 Docker Hub，不需要给守护进程配置代理。国内 VPS 让 Docker 守护进程显式走代理拉镜像：

```bash
mkdir -p /etc/systemd/system/docker.service.d
cat > /etc/systemd/system/docker.service.d/http-proxy.conf <<'EOF'
[Service]
Environment="HTTP_PROXY=http://127.0.0.1:7890"
Environment="HTTPS_PROXY=http://127.0.0.1:7890"
Environment="NO_PROXY=localhost,127.0.0.1,::1"
EOF
systemctl daemon-reload
systemctl restart docker
```

这只影响拉镜像。容器内的出站流量由第三节的 `vm_redir` 接管，不需要给每个容器设置代理变量。

## 五、部署 CLIProxyAPI

### 1. 启动

使用 Oh My CPA 提供的完整 Compose，里面包含 CPA、控制台和更新器：

```bash
mkdir -p /opt/oh-my-cpa && cd /opt/oh-my-cpa
base=https://github.com/WizisCool/oh-my-cpa/releases/latest/download
curl -fsSL "$base/compose.full.yml" -o compose.yml
curl -fsSL "$base/cpa.config.example.yaml" -o config.yaml
(
  umask 077
  cat > .env <<EOF
CPA_MANAGEMENT_KEY=$(openssl rand -hex 24)
OMCPA_MASTER_KEY=$(openssl rand -hex 32)
CPA_BIND=127.0.0.1:8317
OMCPA_BIND=127.0.0.1:8080
EOF
)
docker compose up -d
curl -s http://127.0.0.1:8080/api/healthz
```

健康检查应包含 `"status":"ok"` 和 `"cpa_connected":true`。

- `config.yaml` 必须在首次启动前存在，否则 Docker 会创建一个同名目录。
- `OMCPA_MASTER_KEY` 用来加密控制台数据库，**丢失后无法解密**，生成后立刻备份 `.env`。
- 更新器挂载了 Docker socket，等同于拥有宿主机的 root 权限。不需要在网页上点更新时，可以从 `compose.yml` 中删掉 `oh-my-cpa-updater`。

### 2. 登录 Claude

整个流程要在 5 分钟内完成：

```bash
docker exec -it cli-proxy-api /CLIProxyAPI/CLIProxyAPI -claude-login -no-browser
```

1. 在本机浏览器打开终端打印的地址，完成授权。
2. 浏览器会跳到 `http://localhost:54545/...`，页面打不开是正常的，因为回调服务在容器里。
3. 约 15 秒后，终端会提示 `Paste the Claude callback URL`。把地址栏的完整地址粘贴进去。

凭据保存在 `/opt/oh-my-cpa/auths/`。

### 3. 创建业务 key

在本机打开隧道，访问 `http://127.0.0.1:8080/`，用 `.env` 里的 `CPA_MANAGEMENT_KEY` 登录：

```bash
ssh -L 8080:127.0.0.1:8080 root@<服务器IP>
```

在 OAuth 管理页确认 Claude 凭据可用，再到 Key 管理页创建一个 key，只给 magpie 使用。然后在 VPS 上验证：

```bash
read -rs CPA_KEY    # 粘贴刚创建的 key，回车
curl -s http://127.0.0.1:8317/v1/models -H "Authorization: Bearer $CPA_KEY" | grep -o '"id":"claude[^"]*"'
```

记下列出的模型 ID，下一节要用。

## 六、部署 magpie

### 1. 启动

```bash
mkdir -p /opt/magpie/config && cd /opt/magpie
chown -R 65532:65532 config
(umask 077; echo "MAGPIE_WEB_KEY=$(openssl rand -hex 16)" > .env)
```

`compose.yaml`：

```yaml
services:
  magpie:
    image: ghcr.io/yetone/magpie:latest
    container_name: magpie
    ports:
      - "127.0.0.1:3425:3425"
      - "127.0.0.1:3430:3430"
    environment:
      TZ: Asia/Shanghai
      MAGPIE_PUBLIC_URL: https://magpie.example.com
      MAGPIE_WEB_KEY: ${MAGPIE_WEB_KEY:?set MAGPIE_WEB_KEY}
    volumes:
      - ./config:/config
    command: [web, --addr, 0.0.0.0:3430, --no-open]
    restart: unless-stopped
    networks:
      - oh-my-cpa

networks:
  oh-my-cpa:
    external: true
```

```bash
docker compose up -d
docker compose ps
```

magpie 加入 CPA 的 `oh-my-cpa` 网络后，可以直接用容器名访问 CPA。这个网络由 CPA 的 Compose 创建，所以要先启动 CPA。

### 2. 接入 CPA

沿用上一节的 `CPA_KEY` 变量，`models` 换成实际列出的 ID：

```bash
printf %s "$CPA_KEY" | docker exec -i magpie magpie provider add CPA id=cpa \
  anthropic=http://cli-proxy-api:8317 key=- \
  models=claude-opus-5-6,claude-sonnet-5-6,claude-haiku-5-5
docker exec magpie magpie provider test cpa
unset CPA_KEY
```

- `anthropic=` 填的是根地址，不带 `/v1`。这样 Claude 的请求按 Anthropic 协议原样转发，不经过格式转换。
- `key=-` 表示从标准输入读取，key 不会出现在命令行历史里。
- 地址要写容器名，不能写 `127.0.0.1`。在 magpie 容器里，它指向 magpie 自己。

`provider test` 会真实发送一个很小的请求，看到 `✓ anthropic` 就说明从 magpie 到 Claude 的整条出站链路已经通了。

### 3. 给客户端发 key

每台设备或每个人单独一个，方便吊销和限额：

```bash
docker exec magpie magpie gateway-key add laptop
docker exec magpie magpie gateway-key list
docker exec magpie magpie gateway-key limit <key ID> week --cost 50
```

第一条命令会打印 `sk-magpie-key-…`。第三条可选，表示每周最多用 50 美元额度。

## 七、通过 Cloudflare Tunnel 对外提供服务

在 Cloudflare Zero Trust → Networks → Tunnels 新建隧道，复制 token：

```bash
mkdir -p /opt/cloudflared && cd /opt/cloudflared
(umask 077; echo 'TUNNEL_TOKEN=<隧道 token>' > .env)
cat > compose.yml <<'EOF'
services:
  cloudflared:
    image: cloudflare/cloudflared:latest
    container_name: cloudflared
    restart: unless-stopped
    network_mode: host
    env_file: .env
    command: tunnel --no-autoupdate --protocol http2 --metrics 127.0.0.1:20241 run
EOF
docker compose up -d
```

使用 `--protocol http2` 的原因见 [iStoreOS 部署 Cloudflare Tunnel 与 QUIC 断连排查](/blog/istoreos-cloudflare-tunnel)。

在隧道的 Public Hostname 中只添加一条：

| 公网域名 | 源站 |
| --- | --- |
| `magpie.example.com` | `http://127.0.0.1:3430` |

管理页和网关共用 `3430` 端口，所以这个域名同时提供管理页（`/`）和网关接口（`/v1/*`）。前者用 `MAGPIE_WEB_KEY` 登录，后者用网关 key 鉴权。

等几十秒后检查：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:20241/ready
curl -s -o /dev/null -w '%{http_code}\n' https://magpie.example.com/v1/models
```

第一条应为 `200`。第二条应为 `401`，说明公网能到达网关，并且没有 key 会被拒绝。

隧道通了以后，打开 `https://magpie.example.com/?k=<MAGPIE_WEB_KEY>` 进入管理页，key 在 `/opt/magpie/.env` 里。

> [!CAUTION/管理页也在公网上]
> magpie 管理页能修改配置和发放 key，公开后只靠 `MAGPIE_WEB_KEY` 保护。必须使用随机生成的长 key，不要把带 `?k=` 的链接发给别人。如果只想公开网关，把源站改成 `http://127.0.0.1:3425`，管理页改用 SSH 隧道访问。
>
> `8080` 和 `9999` 也是管理面，本文不公开，要用时走 SSH 隧道。

## 八、配置 Claude Code

在客户端的 `~/.claude/settings.json` 中加入：

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "https://magpie.example.com",
    "ANTHROPIC_AUTH_TOKEN": "sk-magpie-key-…",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude-opus-5-6",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "claude-sonnet-5-6",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "claude-haiku-5-5"
  }
}
```

`ANTHROPIC_BASE_URL` 不带 `/v1`。模型 ID 要和 magpie 中开放的一致。

先用 curl 验证公网链路：

```bash
curl -s https://magpie.example.com/v1/messages \
  -H "Authorization: Bearer <网关 key>" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model":"claude-sonnet-5-6","max_tokens":16,"messages":[{"role":"user","content":"ping"}]}'
```

返回 `"type":"message"` 后，再启动 Claude Code。

## 九、排障

从里往外逐层检查，先找到第一个不通的位置：

| 现象 | 常见原因 | 检查方法 |
| --- | --- | --- |
| 宿主机访问 `api.anthropic.com` 超时 | 节点不可用，或规则没有命中代理组（国内 VPS） | 在面板测节点延迟，查看连接命中的规则 |
| 宿主机正常，容器超时 | `vm_redir` 未开，或容器网段不在 `vm_ipv4` 内（国内 VPS） | `nft list chain inet shellcrash prerouting_vm` |
| magpie 返回 502 | provider 地址写错，或仍指向旧机器 | `docker exec magpie magpie provider show cpa` |
| magpie 返回 401 | 没带网关 key，或 key 已停用 | `docker exec magpie magpie gateway-key list` |
| CPA 返回 401 | magpie 中保存的业务 key 不对，或 OAuth 凭据失效 | 在 Oh My CPA 查看请求记录和凭据状态 |
| 隧道 `/ready` 返回 503 | `argotunnel.com` 被解析成假 IP（国内 VPS） | `getent ahostsv4 region1.v2.argotunnel.com` |
| `dig @8.8.8.8` 超时 | 防火墙按源地址放行，误丢了本机查询（国内 VPS） | `nft list table inet ipproxy` 看丢弃计数 |

## 十、备份与迁移

需要备份的内容：

| 路径 | 内容 |
| --- | --- |
| `/opt/oh-my-cpa/.env`、`config.yaml`、`auths/` | 主密钥、CPA 配置、OAuth 凭据 |
| Docker 卷 `oh-my-cpa_oh-my-cpa-data` | 控制台数据库 |
| `/opt/magpie/.env`、`config/` | 管理页 key、provider、网关 key、用量记录 |
| `/opt/cloudflared/.env` | 隧道 token |
| `/etc/ShellCrash/yamls/config.yaml`、`/etc/ShellCrash/configs/ShellCrash.cfg` | 代理配置（仅国内 VPS） |

迁移到新机器时，**先停掉旧机器的容器，再复制数据，最后启动新机器**。两边同时使用同一份 OAuth 凭据时，任何一边刷新 token 都可能让另一边失效；运行中复制 SQLite 文件，也可能得到不一致的数据库。

复制 Docker 卷时还要注意属主：`docker volume create` 建出来的 `_data` 目录属主是 root，而 oh-my-cpa 容器以 uid 10001 运行。只拷文件、没带上目录属主时会启动失败（日志报 `ping sqlite: apply SQLite pragma "PRAGMA auto_vacuum = INCREMENTAL": attempt to write a readonly database`）；`rsync -a --numeric-ids` 会连属主一起带过去，用 `cp` 或 `tar` 只拷文件的话，恢复后补一条 `chown`：

```bash
docker volume create oh-my-cpa_oh-my-cpa-data
rsync -a --numeric-ids root@<旧服务器IP>:/var/lib/docker/volumes/oh-my-cpa_oh-my-cpa-data/_data/ \
  /var/lib/docker/volumes/oh-my-cpa_oh-my-cpa-data/_data/
chown 10001:10001 /var/lib/docker/volumes/oh-my-cpa_oh-my-cpa-data/_data
```

升级前先备份，再到对应目录执行：

```bash
docker compose pull && docker compose up -d
```

本文的镜像都使用 `latest`，每次拉取都可能跨版本。想要稳定，就把镜像改成固定版本号。

## 十一、参考资料

- [ShellCrash](https://github.com/juewuy/ShellCrash)
- [Oh My CPA Quickstart](https://github.com/WizisCool/oh-my-cpa/blob/main/docs/quickstart.md)
- [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)
- [magpie in Docker](https://usemagpie.ai/docs/docker)
