---
title: 自建 Tailscale DERP 中继：无域名，用 IP 证书自动续期
description: 在国内云服务器上部署 derper，不用域名，直接给公网 IP 申请 Let's Encrypt 证书并自动续期，再用 verify-clients 限制只有自己的设备能用。
publishDate: '2026-12-23 00:15:00'
tags:
- 网络
- tailscale
- derp
- lets-encrypt
- systemd
- nftables
---

两台设备打洞失败时，Tailscale 会改走 DERP 中继。官方中继都在境外，我的两台 Mac 经香港中继互 ping 要 338–785 ms，换成自建的国内中继后是 31–36 ms。

本文整理自 2026-12-22 的一次实际部署。文中的 IP 都是占位符：`<服务器IP>` 是公网 IP，`<内网IP>` 是网卡上的地址。

## 一、架构

```mermaid
flowchart TB
  accTitle: 两台设备经自建 DERP 中继通信的架构
  A["设备 A"]
  B["设备 B"]
  C["Tailscale 控制面<br/>下发 derpMap"]
  D["云服务器：derper<br/>TCP 443 中继<br/>UDP 3478 STUN"]
  T["同机 tailscaled<br/>已登录同一 tailnet"]
  LE["Let's Encrypt<br/>签发 IP 证书"]
  C -.-> A
  C -.-> B
  A <-->|"加密流量"| D
  B <-->|"加密流量"| D
  D -->|"核对设备公钥"| T
  D <-->|"TCP 80 验证"| LE
```

| 组件 | 作用 |
| --- | --- |
| derper | 中继服务，同时提供 STUN，并自己申请和续期证书 |
| tailscaled | 让 derper 能查到 tailnet 里有哪些设备，不承担转发 |
| `derpMap` | 写在 tailnet 策略文件里，告诉所有设备这台中继的存在 |

中继只转发 WireGuard 密文，看不到明文内容。官方中继仍然保留，自建的这台不可用时会自动回退。

## 二、准备

| 项目 | 要求 |
| --- | --- |
| 服务器 | 有固定公网 IP，使用 systemd 和 nftables。实测 Ubuntu 26.04，2 核 1 GiB 内存 |
| Tailscale 账号 | 能编辑 tailnet 的策略文件 |

实测版本：derper v1.106.7、Tailscale 1.106.6、Go 1.27.5。

在云厂商的防火墙或安全组放行以下入站端口，来源为 `0.0.0.0/0`：

| 协议 | 端口 | 用途 |
| --- | --- | --- |
| TCP | 443 | DERP 中继 |
| UDP | 3478 | STUN，设备靠它测延迟、选中继 |
| TCP | 80 | Let's Encrypt 验证，**续期也要用，必须一直开着** |

以下命令除特别说明外，都在服务器上以 root 执行。

## 三、安装 Tailscale 客户端

```bash
. /etc/os-release
curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/$VERSION_CODENAME.noarmor.gpg" \
  -o /usr/share/keyrings/tailscale-archive-keyring.gpg
curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/$VERSION_CODENAME.tailscale-keyring.list" \
  -o /etc/apt/sources.list.d/tailscale.list
apt-get update && apt-get install -y tailscale

tailscale up --accept-dns=false --netfilter-mode=off --shields-up --hostname=derp-bj
```

打开命令输出的链接，用自己的账号授权。这几个参数让它尽量不影响服务器：不接管 DNS，不改 iptables，拒绝来自 tailnet 的入站连接。

> [!IMPORTANT/关闭密钥过期]
> 在 [Machines](https://console.tailscale.com/admin/machines) 页面打开这台机器的菜单，选 **Disable key expiry**。否则密钥到期后 tailscaled 会掉线，derper 无法核对设备，会拒绝所有连接。

## 四、编译 derper

服务器在国内，Go 从 `golang.google.cn` 下载，模块走 `goproxy.cn`：

```bash
B=/var/tmp/derper-build
mkdir -p $B && cd $B
curl -fsSL https://golang.google.cn/dl/go1.27.5.linux-amd64.tar.gz -o go.tgz
sha256sum go.tgz    # 与 https://golang.google.cn/dl/ 页面上的值核对
tar xzf go.tgz

export GOPATH=$B/gopath GOCACHE=$B/cache GOPROXY=https://goproxy.cn,direct
export CGO_ENABLED=0 GOFLAGS=-p=1
./go/bin/go install -ldflags="-s -w" tailscale.com/cmd/derper@v1.106.7

install -m755 gopath/bin/derper /usr/local/bin/derper
cd / && chmod -R u+w $B && rm -rf $B
```

`-p=1` 限制并行编译，避免 1 GiB 内存的机器被撑爆。

## 五、让 derper 认得公网 IP

derper 的 `-acme-ip-certs` 参数可以直接给 IP 申请证书，但它按**每条连接的本机地址**决定给哪个 IP 申请。云服务器的公网 IP 通常由云厂商做 NAT，网卡上只有内网 IP，于是它会去给内网 IP 申请证书，必然失败。

解决办法是把公网 IP 绑到 `lo`，再用 nftables 把 443 的流量转到这个地址：

```mermaid
flowchart TB
  accTitle: DNAT 规则让 derper 看到公网 IP
  P["客户端访问<br/>公网 IP 的 443"] --> N["云厂商 NAT<br/>目的地址变成<br/>内网 IP"]
  N --> Q{"有 DNAT 规则？"}
  Q -->|"没有"| X["derper 看到内网 IP<br/>证书申请失败"]
  Q -->|"有"| Y["目的地址改回<br/>公网 IP，由 lo 接收"]
  Y --> Z["derper 看到公网 IP<br/>证书申请成功"]
```

写入 `/etc/derper.nft`，`eth0` 换成自己的网卡名：

```text
table ip derper
delete table ip derper
table ip derper {
	chain prerouting {
		type nat hook prerouting priority dstnat; policy accept;
		iifname "eth0" tcp dport 443 dnat to <服务器IP>
	}
}
```

开头两行先声明再删除，是为了重复加载时不报错。如果公网 IP 本来就在网卡上，跳过这一节，并去掉下一节里的 `ExecStartPre` 和 `ExecStopPost`。

## 六、配置 systemd 服务

写入 `/etc/systemd/system/derper.service`：

```ini
[Unit]
Description=Tailscale DERP relay
After=network-online.target tailscaled.service
Wants=network-online.target tailscaled.service

[Service]
ExecStartPre=+/usr/sbin/ip addr replace <服务器IP>/32 dev lo
ExecStartPre=+/usr/sbin/nft -f /etc/derper.nft
ExecStart=/usr/local/bin/derper -c /var/lib/derper/derper.key -a :443 -http-port 80 -stun -stun-port 3478 -hostname <服务器IP> -certmode letsencrypt -acme-ip-certs -certdir /var/lib/derper/acme -verify-clients
ExecStopPost=-+/usr/sbin/nft delete table ip derper
ExecStopPost=-+/usr/sbin/ip addr del <服务器IP>/32 dev lo
DynamicUser=yes
StateDirectory=derper
StateDirectoryMode=0700
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectHome=yes
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

- `-verify-clients`：只允许自己 tailnet 里的设备使用，防止被别人蹭流量。
- `DynamicUser=yes`：以非 root 用户运行。行首的 `+` 表示这条命令仍以 root 执行，因为改地址和 nftables 需要权限。

启动，并触发首次签发：

```bash
nft -c -f /etc/derper.nft    # 只检查语法
systemctl daemon-reload
systemctl enable --now derper
curl -sS -m 60 -o /dev/null -w '%{http_code}\n' https://<服务器IP>/
journalctl -u derper -n 20 --no-pager
```

证书在第一次有人连接时才申请，实测十几秒。`curl` 没有加 `-k`，返回 `200` 就说明证书有效。日志里应有：

```log
derper: acme: got cert for <服务器IP> (expires 2026-12-29 07:05:12 +0000 UTC)
```

## 七、把中继加入 tailnet

在 [Access controls → JSON editor](https://console.tailscale.com/admin/acls/file) 的顶层加入：

```jsonc
"derpMap": {
  "Regions": {
    "900": {
      "RegionID": 900,
      "RegionCode": "bj",
      "RegionName": "Tencent",
      "Nodes": [{
        "Name": "900a",
        "RegionID": 900,
        "HostName": "<服务器IP>",
        "IPv4": "<服务器IP>",
      }],
    },
  },
},
```

自定义区域的编号用 900–999。不要设置 `OmitDefaultRegions`，保留官方中继作为后备。

## 八、验证

在任意一台设备上执行：

```bash
tailscale netcheck
tailscale ping --until-direct=false <另一台设备>
```

- `netcheck` 的 `Nearest DERP` 应为新中继。
- `ping` 应显示 `via DERP(bj)`。如果显示的是 IP 和端口，说明两台设备已经直连，用不到中继。

保存策略后，设备不会立刻切换。实测最慢的一台等了约 3 分钟，期间仍走原来的中继。

## 九、证书续期

```mermaid
sequenceDiagram
  accTitle: derper 自动续期证书的过程
  participant D as derper
  participant L as Let's Encrypt
  Note over D: 每小时检查一次有效期<br/>剩余不足 1/3 时续期
  D->>L: 为公网 IP 申请新证书
  L->>D: 访问 TCP 80 验证
  alt 验证通过
    L-->>D: 签发，有效期约 6 天
    Note over D: 直接换用，不重启、不断线
  else 验证失败
    Note over D: 继续用旧证书并重试<br/>过期后中继不可用
  end
```

Let's Encrypt 的 IP 证书只有短期的，有效期约 6 天。续期由 derper 自己完成，不需要 certbot 或定时任务。连续失败时，大约有 2 天时间处理。

查看当前证书的到期时间：

```bash
echo | openssl s_client -connect <服务器IP>:443 2>/dev/null | openssl x509 -noout -issuer -enddate
```

> [!NOTE/验证范围]
> 截至发文，首次签发和重启后加载已有证书都已实测。自动续期的行为来自 derper v1.106.7 的源码（`cmd/derper/ipcert.go`），还没有等到第一次实际续期。整机重启也没有测试。

### 为什么不用自签证书

derper 的 `-certmode manual` 会给 IP 生成有效期一年的自签证书，不需要开放 80 端口，但要在 `derpMap` 里用 `CertName` 固定证书指纹。每次换证书，指纹都会变，必须同步改策略文件，没法只在服务器上自动续期。

从自签切换过来时注意两点：

1. `-certdir` 要换一个新目录。两种模式的证书文件同名，沿用旧目录会直接加载还没过期的自签证书，不去申请新的。
2. 确认新证书生效后，删掉 `derpMap` 里的 `CertName`，否则设备会因为指纹不符而连不上。

## 十、排障

| 现象 | 常见原因 | 检查方法 |
| --- | --- | --- |
| 外网连不上 443 | 云防火墙没有放行 | 在服务器上运行 `tcpdump -nni eth0 tcp port 443`，看有没有包到达 |
| `netcheck` 里没有新中继的延迟 | UDP 3478 没有放行 | 同上，改抓 `udp port 3478` |
| 证书申请失败 | TCP 80 没有放行，或 DNAT 没生效 | `journalctl -u derper`、`nft list table ip derper` |
| 日志出现 `not authorized` | 设备不在 tailnet 里，或服务器上的 tailscaled 掉线 | `tailscale status` |

用 `tailscale debug derp 900` 诊断时，服务器日志也会出现几条 `not authorized`。这个命令使用临时密钥，被拒绝是正常的。

## 十一、维护

- **升级：** derper 不会自动更新，需要按第四节重新编译，再执行 `systemctl restart derper`。重启时中继连接会短暂断开。
- **不要移除服务器节点：** 在后台删除 `derp-bj` 或让它退出登录，中继就会拒绝所有设备。
- **带宽：** 中继速度受服务器公网带宽限制，大文件传输尽量让设备直连。

## 十二、参考资料

- [Tailscale：Custom DERP servers](https://tailscale.com/s/custom-derp)
- [derper 源码](https://github.com/tailscale/tailscale/tree/v1.106.7/cmd/derper)
- [Let's Encrypt：Profiles](https://letsencrypt.org/docs/profiles/)
