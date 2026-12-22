---
title: macOS 用 rdp-tunnel 与 FlClash 透明访问 RDP 隔离内网
description: 公司 VPN 只能连到一台 Windows 的 3389，真正要用的内网服务只有这台 Windows 能访问时，用 rdp-tunnel 把 RDP 连接变成 SOCKS5，再用 FlClash 覆写脚本按域名和 IP 分流，让浏览器、git、ssh 以及不支持代理的程序直接用原地址访问，不改 /etc/hosts，也不再给每个服务映射本地端口。
publishDate: '2026-12-20 22:48:17'
tags:
- 网络
- clash
- macos
- rdp-tunnel
- flclash
- mihomo
- socks5
---

[上一篇](/blog/freerdp-virtual-channel)用 FreeRDP + RDPFlux 打通了 RDP 虚拟通道。现在这套已经换成独立的桌面应用 [rdp-tunnel](https://github.com/laplacesc/rdp-tunnel)，不再依赖 FreeRDP。这篇记录它和本机 FlClash 的配合方法：访问内网服务时直接用原来的域名和 IP，不用再改 `/etc/hosts`，也不用记一堆 `127.0.0.1:端口`。

## 适用场景

满足下面几条，就可以照着这篇配：

- macOS 办公机开着公司 VPN（下文统称 **VPN**，它会建一张 `utun` 网卡），同时开着 FlClash 的 **TUN 模式**。
- 通过 VPN 只能连到某台 Windows 主机的 `3389`，真正要用的服务（GitLab、Jenkins、Kibana、跳板机 SSH……）只有这台 Windows 能访问。
- 有些服务**必须用域名访问**：HTTPS 证书绑定域名、按 `Host` 区分虚拟主机，或者应用会跳回自己的固定域名。还有些程序**不支持配置代理**，比如 JDBC、部分 IDE 和桌面客户端。

## 整体链路

```mermaid
flowchart TB
  accTitle: rdp-tunnel 与 FlClash 分流链路
  A["浏览器 / git<br/>ssh / JDBC"]
  F{"FlClash TUN<br/>规则匹配"}
  O["订阅节点<br/>或 DIRECT"]
  S["rdp-tunnel SOCKS5<br/>127.0.0.1:1080"]
  R["RdpTunnelApp"]
  V["公司 VPN<br/>utun 网卡"]
  P["其他公司内网"]
  W["Windows 主机<br/>win-agent.exe"]
  I["隔离内网服务<br/>GitLab / Jenkins<br/>Kibana"]
  A --> F
  F -->|"外网"| O
  F -->|"隧道目标<br/>域名原样"| S
  F -->|"其他公司内网"| V
  S --> R
  R -->|"自己的 RDP 连接<br/>规则强制走 VPN"| V
  V --> P
  V -->|"RDP 3389"| W
  W --> I
```

- 命中隧道规则的连接，FlClash 会把**域名原样**交给 rdp-tunnel 的 SOCKS5，由 Windows 端解析。只有那一侧 DNS 才认识的域名也能访问。
- RdpTunnelApp 自己的 RDP 连接必须照旧走 VPN，否则会被送进它自己的 SOCKS5，形成回环。

## 一、配置 rdp-tunnel

1. 从 [Releases](https://github.com/laplacesc/rdp-tunnel/releases) 下载：
   - macOS 用 `RdpTunnelDesktop-macos-arm64.dmg`。
   - Windows 端用 `win-agent.exe`（x64）或 `win-agent-windows-arm64.zip`。
2. 在 Windows 的**用户会话**里双击运行 `win-agent.exe`。不需要管理员权限，运行后会常驻托盘，托盘菜单里可以勾选 `Start with Windows` 开机自启。
3. 按需编辑出口白名单 `%APPDATA%\rdp-tunnel\agent.toml`，保存后自动生效。默认只放行私有网段：

   ```toml
   [policy]
   allowed_cidrs = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"]
   allowed_domains = []  # 为空时先在 Windows 端解析，再按 allowed_cidrs 校验解析出的 IP
   allowed_ports = []    # 为空表示所有端口
   ```

4. 在 macOS 控制台里添加主机，每台主机开一个 **SOCKS5 规则**。配置保存在 `~/Library/Application Support/rdp-tunnel/config.toml`，结构如下（已脱敏，证书指纹等字段省略）：

   ```toml
   [[hosts]]
   name = "RDP-A"
   host = "10.20.0.5"
   port = 3389
   username = "<user>"
   tls_policy = "tofu"

   [[hosts.rules]]
   name = "SOCKS5 1080"
   kind = "socks5"
   bind_addr = "127.0.0.1"
   bind_port = 1080

   [[hosts]]
   name = "RDP-B"
   host = "10.40.0.8"
   port = 3389
   username = "<user>"
   tls_policy = "tofu"

   [[hosts.rules]]
   name = "SOCKS5 1081"
   kind = "socks5"
   bind_addr = "127.0.0.1"
   bind_port = 1081
   ```

   多台主机同时在线时，SOCKS5 端口不能重复。以前配的 `kind = "tcp"` 本地端口转发可以留着当备用，和下面的方案不冲突。

5. 连上之后，先在不经过 FlClash 的情况下测一下 SOCKS5 本身能不能用：

   ```bash
   curl --noproxy '' --socks5-hostname 127.0.0.1:1080 -I http://10.30.0.10/
   nc -z -X 5 -x 127.0.0.1:1081 10.50.0.200 22 && echo ok
   ```

## 二、FlClash 覆写脚本

FlClash 的一个配置文件（订阅）只能绑定一个覆写脚本，所以把「公司 VPN 分流」和「rdp-tunnel 分流」写在同一个脚本里。把下面整段粘进 FlClash 的脚本页，**只需要改开头标注的那一段**，再到配置文件的覆写设置里选中这个脚本。

脚本只增删自己管理的出口、代理组、规则和 DNS 项，订阅里的节点和其他规则原样保留，跟用哪家机场无关。脚本可以重复执行，每次执行前会先清掉自己上一次加的内容，不会越叠越多。

```js
const main = (config) => {
  // ===== 按自己的网络修改这一段 =====
  // 公司域名、公司 DNS、公司 VPN 下发的内网网段
  const domains = ["corp.example.com"];
  const companyDns = ["10.0.0.53", "10.0.0.54"];
  const companyCidrs = ["10.0.0.0/8", "172.16.0.0/16", "192.168.0.0/24"];
  // 公司 VPN 的 utun 候选范围和探测地址：FlClash 自动选出能访问内网的那张网卡
  const vpnInterfaces = Array.from({ length: 16 }, (_, i) => `utun${i}`);
  const vpnProbeUrl = "https://intranet.corp.example.com/";
  // 每台 RDP 主机一项：rdp-tunnel 里这台主机的 SOCKS5 端口，以及只有它能访问的目标
  const rdpTunnels = [
    {
      name: "RDP-A",
      rdpHost: "10.20.0.5", // RDP 主机本身，必须照旧直连
      port: 1080,
      targets: [
        "DOMAIN,gitlab.dev.example.com",
        "DOMAIN,sso.corp.example.com",
        "IP-CIDR,10.30.0.41/32", // 可选：sso 在公司 DNS 里的真实 IP，兜底直接用 IP 的程序
        "IP-CIDR,10.30.0.10/32",
        "IP-CIDR,10.30.0.11/32",
      ],
    },
    {
      name: "RDP-B",
      rdpHost: "10.40.0.8",
      port: 1081,
      targets: [
        "DOMAIN,kibana.ops.corp.example.com",
        "IP-CIDR,10.50.0.200/32",
        "IP-CIDR,172.16.20.21/32",
      ],
    },
  ];
  // =================================

  // 公司域名：不用 fake-ip，用公司 DNS 拿真实 IP
  const dns = (config.dns ??= {});
  const fakeIpFilter = (dns["fake-ip-filter"] ??= []);
  const nameserverPolicy = (dns["nameserver-policy"] ??= {});
  for (const domain of domains) {
    const pattern = `+.${domain}`;
    if (!fakeIpFilter.includes(pattern)) fakeIpFilter.push(pattern);
    nameserverPolicy[pattern] = companyDns;
  }

  // VPN 出口：每个 utun 一个候选出口，fallback 组自动选第一个能访问内网的
  const vpnCandidates = vpnInterfaces.map((iface) => ({
    name: `VPN-${iface}`,
    type: "direct",
    "interface-name": iface,
  }));
  const vpnNames = new Set(["VPN", ...vpnCandidates.map((p) => p.name)]);
  config.proxies = [
    ...vpnCandidates,
    ...(config.proxies ?? []).filter((p) => !vpnNames.has(p.name)),
  ];
  config["proxy-groups"] = [
    {
      name: "VPN",
      type: "fallback",
      proxies: vpnCandidates.map((p) => p.name),
      url: vpnProbeUrl,
      interval: 30,
      timeout: 3000,
      lazy: false,
      "max-failed-times": 1,
    },
    ...(config["proxy-groups"] ?? []).filter((g) => g.name !== "VPN"),
  ];

  // 公司域名解析到内网 IP → VPN；解析到公网 IP → DIRECT；直接访问内网 IP → VPN
  const companyIps = `OR,(${companyCidrs.map((cidr) => `(IP-CIDR,${cidr})`).join(",")})`;
  const companyRules = [
    ...domains.map((domain) => `AND,((DOMAIN-SUFFIX,${domain}),(${companyIps})),VPN`),
    ...domains.map((domain) => `DOMAIN-SUFFIX,${domain},DIRECT`),
    ...companyCidrs.map((cidr) => `IP-CIDR,${cidr},VPN,no-resolve`),
  ];
  const isCompanyRule = (rule) =>
    domains.some(
      (domain) =>
        rule.startsWith(`DOMAIN-SUFFIX,${domain},`) ||
        rule.includes(`(DOMAIN-SUFFIX,${domain})`)
    ) || companyCidrs.some((cidr) => rule.startsWith(`IP-CIDR,${cidr},`));
  config.rules = [...companyRules, ...(config.rules ?? []).filter((rule) => !isCompanyRule(rule))];

  // rdp-tunnel：只有 RDP 主机那一侧能访问的目标，交给本机 rdp-tunnel 的 SOCKS5（域名由 Windows 端解析）
  const rdpNames = new Set(rdpTunnels.map((t) => t.name));
  config.proxies = [
    // rdp-tunnel 的 SOCKS5 不支持 UDP ASSOCIATE
    ...rdpTunnels.map(({ name, port }) => ({ name, type: "socks5", server: "127.0.0.1", port, udp: false })),
    ...config.proxies.filter((p) => !rdpNames.has(p.name)),
  ];
  const rdpRules = [
    // RDP 连接本身必须照旧走 VPN，否则会绕回自己的 SOCKS5；
    // 只限内网目标，RdpTunnelApp 访问 GitHub 检查更新等外网请求照常走订阅规则
    `AND,((PROCESS-NAME,RdpTunnelApp),(${companyIps})),VPN`,
    ...rdpTunnels.map(({ rdpHost }) => `IP-CIDR,${rdpHost}/32,VPN,no-resolve`),
    ...rdpTunnels.flatMap(({ name, targets }) =>
      targets.map((t) => (t.startsWith("IP-CIDR") ? `${t},${name},no-resolve` : `${t},${name}`))
    ),
  ];
  const rdpRuleSet = new Set(rdpRules);
  config.rules = [...rdpRules, ...config.rules.filter((rule) => !rdpRuleSet.has(rule))];

  // 系统路由里 VPN 的 10/8、172.16/16 比 FlClash TUN 的默认分段更具体，直连 IP 根本进不了 TUN；
  // 给隧道目标 IP 加更具体的路由拉回 TUN。设了 route-address 就不再走默认分段，所以把默认分段原样带上。
  const tunDefaultRoutes = [
    "1.0.0.0/8", "2.0.0.0/7", "4.0.0.0/6", "8.0.0.0/5", "16.0.0.0/4", "32.0.0.0/3", "64.0.0.0/2", "128.0.0.0/1",
    "100::/8", "200::/7", "400::/6", "800::/5", "1000::/4", "2000::/3", "4000::/2", "8000::/1",
  ];
  const rdpTargetCidrs = rdpTunnels.flatMap(({ targets }) =>
    targets.filter((t) => t.startsWith("IP-CIDR,")).map((t) => t.split(",")[1])
  );
  const tun = (config.tun ??= {});
  tun["route-address"] = [...new Set([...tunDefaultRoutes, ...(tun["route-address"] ?? []), ...rdpTargetCidrs])];

  // 隧道域名必须拿 fake-ip：真实 IP 要么解析不到，要么绕开 TUN 直走 VPN。
  // blacklist 模式无法在 +.corp.example.com 里挖洞，改成等价的 rule 模式，隧道域名排最前。
  const rdpFakeIpRules = rdpTunnels.flatMap(({ targets }) =>
    targets.filter((t) => t.startsWith("DOMAIN,")).map((t) => `${t},fake-ip`)
  );
  const toFakeIpRule = (entry) => {
    if (entry.includes(",")) return entry; // 已经是 rule 写法
    if (entry.startsWith("rule-set:")) return `RULE-SET,${entry.slice(9)},real-ip`;
    if (entry.startsWith("geosite:")) return `GEOSITE,${entry.slice(8)},real-ip`;
    if (entry.startsWith("+.")) return `DOMAIN-SUFFIX,${entry.slice(2)},real-ip`;
    if (entry.startsWith(".")) return `DOMAIN-WILDCARD,*${entry},real-ip`;
    if (entry.includes("*")) return `DOMAIN-WILDCARD,${entry},real-ip`;
    return `DOMAIN,${entry},real-ip`;
  };
  // blacklist 模式下 mihomo 会自动把 fallback DoH 的域名也排除出 fake-ip，rule 模式不会，手动补上
  const fallbackHosts = (dns.fallback ?? [])
    .map((s) => { try { return new URL(s).hostname; } catch { return ""; } })
    .filter((h) => h && !/^[\d.]+$|:/.test(h))
    .map((h) => `DOMAIN,${h},real-ip`);
  const rdpFakeIpSet = new Set(rdpFakeIpRules);
  dns["fake-ip-filter"] = [
    ...new Set([
      ...rdpFakeIpRules,
      ...fakeIpFilter.map(toFakeIpRule).filter((r) => !rdpFakeIpSet.has(r)),
      ...(dns["fake-ip-filter-mode"] === "rule" ? [] : fallbackHosts),
    ]),
  ];
  dns["fake-ip-filter-mode"] = "rule";

  return config;
};
```

### 改哪些地方

| 变量 | 填什么 |
| --- | --- |
| `domains` / `companyDns` | 公司内部域名后缀，以及解析这些域名的公司 DNS |
| `companyCidrs` | 公司 VPN 下发的网段。用 `netstat -rn -f inet` 查，Netif 是 VPN 那张 `utun` 的行就是 |
| `vpnProbeUrl` | 只有连着 VPN 才能打开的内网地址，FlClash 用它判断哪张 `utun` 是 VPN |
| `rdpTunnels[].rdpHost` | RDP 主机自己的 IP |
| `rdpTunnels[].port` | rdp-tunnel 里这台主机的 SOCKS5 端口 |
| `rdpTunnels[].targets` | 只有这台 Windows 能访问的目标：域名写 `DOMAIN,…`，IP 写 `IP-CIDR,…/32` |

`targets` 里的 IP 会自动加进 TUN 路由，域名会自动加进 fake-ip 白名单，不用再改别的地方。

公司 DNS 能解析出真实 IP 的域名，建议把这个 IP 也写一条 `IP-CIDR`，兜住绕过 FlClash DNS、直接用缓存 IP 的程序。

不用公司 VPN 时，可以删掉 VPN 那几段。但「RDP 连接本身走 VPN」那几条规则不能删，出口要改成 `DIRECT`；`companyIps` 也要留着，或者换成 RDP 主机所在的网段。

### 生效

保存脚本后，**完全退出 FlClash 再重新打开**。只切换开关不会重新读取脚本。退出时网络会断几秒，rdp-tunnel 可能需要手动重连一次。

## 三、验证

```bash
# 路由：隧道目标 IP 必须走 FlClash 的 utun，不能走 VPN 的 utun
route -n get 10.30.0.10 | grep interface
# DNS：隧道域名必须是 198.18.x.x（fake-ip），公司其他域名还是真实 IP
dscacheutil -q host -a name gitlab.dev.example.com
dscacheutil -q host -a name intranet.corp.example.com
# 连通性
curl --noproxy '*' -I http://10.30.0.10/
curl --noproxy '*' -Ik https://gitlab.dev.example.com:4433/
ssh <user>@10.50.0.200
```

再到 FlClash 的「连接」页看一眼，这些连接的链路应该是 `RDP-A` 或 `RDP-B`。公司其他内网地址照旧走 `VPN`，外网照旧走订阅节点。

## 踩过的坑

### 规则写对了还是不通：VPN 路由比 TUN 更具体

FlClash 打开 TUN 后，只往系统路由表里加 `1/8`、`2/7` … `128/1` 这类宽泛的默认分段。公司 VPN 下发的却是 `10/8`、`172.16/16` 这种更具体的路由。macOS 按最长前缀匹配选路由，所以访问 `10.x` 时**直接走了 VPN 网卡，连 FlClash 都没进**。这时候 FlClash 里写什么规则都没用。

用 `route -n get <目标IP>` 看一下就知道：`interface` 显示的是 VPN 的 `utun`，不是 FlClash 那张（它的地址是 `198.18.0.1`）。解决办法就是脚本里的 `tun.route-address`，给每个目标加 `/32` 路由，把它拉回 TUN。

FlClash 只要看到 `route-address` 有值，就不再自己加默认分段，所以脚本把这 16 段原样带上了。副作用是：FlClash 设置里的「绕过私有地址」和自定义路由，对这份配置不再起作用。

### 域名不通：fake-ip 过滤把它放走了

常见的写法是把 `+.corp.example.com` 放进 `fake-ip-filter`，让公司域名用公司 DNS 拿真实 IP，这本身没错。但隧道域名也在这个后缀下面，于是会出两种问题：

- 公司 DNS 能解析出内网 IP：这个 IP 又被 VPN 路由抢走，原因同上一节。
- 公司 DNS 里根本没有这条记录：程序直接报 `Could not resolve host`。

`blacklist` 和 `whitelist` 模式都没办法在 `+.corp.example.com` 里单独挖掉几个域名。mihomo 的 `fake-ip-filter-mode: rule` 可以：规则从上往下匹配，动作写 `fake-ip` 或 `real-ip`，只能用域名类规则。脚本把隧道域名用 `fake-ip` 放在最前面，原有的过滤项逐条换成等价的 `real-ip` 规则：

| 原写法 | rule 模式写法 |
| --- | --- |
| `+.a.com` | `DOMAIN-SUFFIX,a.com,real-ip` |
| `*.a.com`、`stun.*.*` | `DOMAIN-WILDCARD,…,real-ip` |
| `a.com` | `DOMAIN,a.com,real-ip` |
| `rule-set:x` / `geosite:x` | `RULE-SET,x,real-ip` / `GEOSITE,x,real-ip` |

拿到 fake-ip 之后，连接一定会进 TUN，FlClash 再按域名命中 `DOMAIN,…,RDP-A`，把**域名**交给 SOCKS5，由 Windows 端解析。

另外，`blacklist` 模式会自动让 `dns.fallback` 里 DoH 服务器的域名用真实 IP，`rule` 模式不会做这件事，所以脚本手动补上了。

### `/etc/hosts` 比 FlClash 优先

以前为了配合本地端口转发，在 `/etc/hosts` 里写过 `127.0.0.1 gitlab.dev.example.com` 这类条目，要删掉。macOS 先查 hosts，查到了就不会再去问 FlClash 的 DNS。删掉之后访问地址也要改回原端口，例如 `https://gitlab.dev.example.com:4433/`，不再是本地转发出来的端口。

### RDP 连接被自己的 SOCKS5 吃掉

如果 `targets` 里写了一个大网段，正好盖住了 RDP 主机的 IP，RdpTunnelApp 的 `3389` 连接就会被转进它自己的 SOCKS5，隧道马上断开。脚本用两条规则防住这个情况：RdpTunnelApp 访问公司网段时走 VPN，加上每台 RDP 主机的 `/32`。这两条都排在最前面，即使某天进程名变了，`/32` 那条也能兜底。

### rdp-tunnel 检查更新总是失败

最早的写法是 `PROCESS-NAME,RdpTunnelApp,VPN`，把这个进程的**所有**连接都送进 VPN。rdp-tunnel 控制台检查更新要访问 `api.github.com`，下载要访问 `release-assets.githubusercontent.com`，这些请求也一起进了 VPN 网卡，而 VPN 出不了公网。表现是左下角每次都显示「检查失败」，错误是 `unexpected end of file`。

现在的写法用 `AND` 把进程名和公司网段绑在一起：只有 RdpTunnelApp 访问公司网段时才强制走 VPN，访问外网的请求落到后面的订阅规则，按其他程序的方式走代理。

## 为什么不在 rdp-tunnel 里做 hosts 管理

我考虑过让 rdp-tunnel 直接改系统 hosts，最后没做，原因有三个：

- hosts 只能把域名映射到 IP，管不了端口。多个域名都用 `443` 时，得给每个域名一个回环地址（`127.0.0.2`、`127.0.0.3`……）。macOS 上用这些地址要用 root 执行 `ifconfig lo0 alias`，而且重启后就没了。
- 写 hosts 每次都要管理员授权。隧道断开或者应用崩溃后，hosts 里留下的条目会让这些域名一直打不开。
- 本机已经有 FlClash TUN 的话，上面的 SOCKS5 方案对所有程序都生效，包括不支持代理的程序，也没有上面这些问题。

没有 FlClash 这类 TUN 代理时，能设代理的工具直接用 `socks5h://127.0.0.1:1080`。不能设代理的，再退回去用「TCP 规则 + 手动改 hosts」，做法见[这篇](/blog/rdp-tunnel-hosts)。

## 回退

- 在 FlClash 配置文件的覆写里取消选择这个脚本，或者换回旧脚本，然后完全退出 FlClash 再打开。
- rdp-tunnel 里的 TCP 端口转发规则一直保留着，回退后照旧用 `127.0.0.1:端口` 访问即可，详见[不用 FlClash 的方案](/blog/rdp-tunnel-hosts)。
