---
title: macOS 用 rdp-tunnel 端口转发与 hosts 访问 RDP 隔离内网
description: 不装 FlClash 这类 TUN 代理时，用 rdp-tunnel 的 TCP 规则把 RDP 隔离内网里的服务映射到 127.0.0.1 的本地端口， 纯 IP 服务直接访问本地端口，需要域名的服务在 /etc/hosts 里指向 127.0.0.1 后用「域名:本地端口」访问，并说明端口选择、 80/443、SSH 和常见报错的处理。
publishDate: '2026-12-21 17:11:33'
tags:
- 网络
- macos
- rdp-tunnel
- 端口转发
- hosts
---

[另一篇](/blog/rdp-tunnel-flclash)用 FlClash 的 TUN 加 rdp-tunnel 的 SOCKS5，让所有程序直接用原地址访问 RDP 后面的内网。这篇是不用 FlClash 的做法：每个服务在 rdp-tunnel 里开一条 **TCP 规则**，映射到本机 `127.0.0.1:<本地端口>`；需要域名的服务，再在 `/etc/hosts` 里把域名指向 `127.0.0.1`，用 `<域名>:<本地端口>` 访问。

## 什么时候用这个方案

- 本机没有 TUN 代理，或者不想让 FlClash 接管公司流量。
- 要访问的服务不多，几个到十几个，地址和端口相对固定。
- 有程序不支持配置代理（JDBC、部分 IDE、桌面客户端），没法直接用 SOCKS5。

两种方案对比：

| | TCP 规则 + hosts（本篇） | FlClash + SOCKS5（[另一篇](/blog/rdp-tunnel-flclash)） |
| --- | --- | --- |
| 访问地址 | `127.0.0.1:<本地端口>` 或 `<域名>:<本地端口>` | 原 IP、原域名、原端口 |
| 新增一个服务 | 加一条 TCP 规则，需要域名的再改一次 hosts | 覆写脚本里加一行 `targets`，重启 FlClash |
| 管理员权限 | 改 hosts 需要 `sudo` | 不需要 |
| 和公司 VPN 路由的关系 | 只走回环地址，不受 VPN 路由影响 | 要用 `route-address` 把目标拉回 TUN |
| 主要限制 | 本地端口和原端口不同时，应用生成的跳转链接可能指回原端口 | 依赖 FlClash 和覆写脚本 |

rdp-tunnel 里的 TCP 规则和 SOCKS5 规则互不影响，两种方案可以同时配着，切换时规则不用删。

## 一、配置 Windows 端

和另一篇相同：在 Windows 的**用户会话**里运行 `win-agent.exe`，按需编辑出口白名单 `%APPDATA%\rdp-tunnel\agent.toml`。

TCP 规则的目标写域名时，Windows 端先解析，再按 `allowed_cidrs` 校验解析出的 IP。目标不在默认私有网段里的，要先加进白名单，否则连接会被 Agent 拒绝。

## 二、添加 TCP 规则

在 macOS 控制台里选中主机，为每个服务添加一条 TCP 规则。规则可以在线新增、启停和删除，不用断开 RDP。配置保存在 `~/Library/Application Support/rdp-tunnel/config.toml`，结构如下（已脱敏，`id` 等由应用生成的字段省略）：

```toml
[[hosts]]
name = "RDP-A"
host = "10.20.0.5"
port = 3389
username = "<user>"
tls_policy = "tofu"

[[hosts.rules]]
name = "gitlab"
kind = "tcp"
bind_addr = "127.0.0.1"
bind_port = 4433
target_host = "gitlab.dev.example.com" # 写域名：由 Windows 端解析
target_port = 4433

[[hosts.rules]]
name = "nexus"
kind = "tcp"
bind_addr = "127.0.0.1"
bind_port = 8081
target_host = "10.30.0.10"
target_port = 8081

[[hosts.rules]]
name = "jenkins"
kind = "tcp"
bind_addr = "127.0.0.1"
bind_port = 8252
target_host = "10.30.0.11"
target_port = 80

[[hosts]]
name = "RDP-B"
host = "10.40.0.8"
port = 3389
username = "<user>"
tls_policy = "tofu"

[[hosts.rules]]
name = "jump-ssh"
kind = "tcp"
bind_addr = "127.0.0.1"
bind_port = 2222
target_host = "10.50.0.200"
target_port = 22

[[hosts.rules]]
name = "kibana"
kind = "tcp"
bind_addr = "127.0.0.1"
bind_port = 8088
target_host = "kibana.ops.corp.example.com"
target_port = 80
```

### 本地端口怎么选

1. 原端口在 1024 以上的，本地就用原端口，比如 GitLab 的 `4433`、Nexus 的 `8081`。访问时只是把 IP 换成 `127.0.0.1`；用域名访问的话，URL 和原来一模一样，应用生成的链接和跳转也不会出问题。
2. 原端口是 80、443、22 这类 1024 以下的，换一个空闲的高位端口，比如 `80 → 8252`、`22 → 2222`。macOS 上普通用户不能在 `127.0.0.1` 上监听 1024 以下的端口，规则会报 `Permission denied`，起不来。
3. 原端口和别的规则或本机程序冲突的，也换高位端口。比如两台 Nexus 都是 `8081`，第二台映射成 `8082`；macOS 的 `7000` 默认被「隔空播放接收器」占着，`7000` 的服务就映射成 `17000`。

所有主机的规则加起来，本地地址和端口不能重复，控制台保存时会检查跨主机的端口冲突。

`bind_addr` 保持 `127.0.0.1`。改成 `0.0.0.0` 确实能绕开 1024 以下端口的限制，可同一局域网的其他机器也就能通过你的电脑访问公司内网了，不建议这样做。应用也不会直接接受非回环地址，要显式设置 `allow_non_loopback = true` 才放行。

### 先测规则本身

连上 RDP 之后，先确认端口在监听、直接用 `127.0.0.1` 能访问：

```bash
lsof -nP -iTCP:4433,8081,8252,2222,8088 -sTCP:LISTEN
curl --noproxy '*' -I  http://127.0.0.1:8081/
curl --noproxy '*' -Ik https://127.0.0.1:4433/   # 证书域名不匹配，-k 只用来测通
nc -z 127.0.0.1 2222 && echo ok
```

shell 里设置了 `http_proxy`/`https_proxy` 时，`curl` 会把 `127.0.0.1` 的请求也交给代理，所以要加 `--noproxy '*'`。

## 三、纯 IP 服务：直接用 127.0.0.1:本地端口

没有域名、用 IP 访问的服务，把原来的 `<内网 IP>:<原端口>` 换成 `127.0.0.1:<本地端口>` 就行：

| 原地址 | 改成 |
| --- | --- |
| `http://10.30.0.10:8081/repository/maven-public/` | `http://127.0.0.1:8081/repository/maven-public/` |
| `http://10.30.0.11/`（Jenkins） | `http://127.0.0.1:8252/` |
| `ssh <user>@10.50.0.200` | `ssh -p 2222 <user>@127.0.0.1` |

### SSH 写进 `~/.ssh/config`

多个 SSH 目标都映射到 `127.0.0.1` 的不同端口时，`known_hosts` 会把它们记成 `[127.0.0.1]:2222` 这类条目，换端口或者换映射后容易报主机密钥不匹配。用 `HostKeyAlias` 让主机密钥按原地址记录：

```ssh-config
Host jump
  HostName 127.0.0.1
  Port 2222
  User <user>
  HostKeyAlias 10.50.0.200
```

之后用 `ssh jump`、`scp file jump:/tmp/` 即可。以前直连过 `10.50.0.200` 的话，`known_hosts` 里已有的记录也能直接复用。

## 四、需要域名的服务：hosts + 域名:本地端口

HTTPS 证书绑定域名、服务按 `Host` 区分虚拟主机，或者应用会跳回自己的域名时，只用 `127.0.0.1` 访问会报证书错误，或者打开的是另一个站点。这时在 `/etc/hosts` 里把域名指向 `127.0.0.1`：

```bash
sudo tee -a /etc/hosts <<'EOF'
# rdp-tunnel BEGIN
127.0.0.1 gitlab.dev.example.com
127.0.0.1 kibana.ops.corp.example.com
# rdp-tunnel END
EOF
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder
```

用首尾注释把这些条目框起来，以后删的时候不容易漏。然后用 `<域名>:<本地端口>` 访问：

```bash
dscacheutil -q host -a name gitlab.dev.example.com   # ip_address 应为 127.0.0.1
curl --noproxy '*' -I https://gitlab.dev.example.com:4433/
curl --noproxy '*' -I http://kibana.ops.corp.example.com:8088/
git clone https://gitlab.dev.example.com:4433/<group>/<repo>.git
```

浏览器、`curl`、`git` 用 URL 里的域名做 SNI 和证书校验，不管它解析到哪个 IP，所以证书照常有效，不用加 `-k`。本地端口不是 80/443 时，请求头会变成 `Host: kibana.ops.corp.example.com:8088`。nginx、Apache 按 `server_name` 匹配时不看端口，大多数虚拟主机照样能命中。

本地端口和原端口相同时最省事。`gitlab.dev.example.com:4433` 和原 URL 一模一样，GitLab 页面里的克隆地址、跳转链接都能直接用，已有仓库的 `remote` 也不用改。

### 原端口是 80/443：跳转会指回原端口

原端口是 80/443 时，本地只能用高位端口，比如 `kibana.ops.corp.example.com:8088`。页面本身能打开，但应用按自己配置的外部地址（GitLab 的 `external_url`、Jenkins 的 Jenkins URL、SSO 回调地址等）生成绝对链接或跳转时，会跳到不带端口的 `http://kibana.ops.corp.example.com/`。这个地址解析到 `127.0.0.1:80`，本机没有监听，浏览器显示「无法连接」。

偶尔碰到，手动在地址栏补上 `:8088` 就行。经常碰到的话，这个服务改用 rdp-tunnel 的 SOCKS5 访问，不走 hosts。比如单独开一个走 SOCKS5 的 Chrome 窗口，域名交给 Windows 端解析，端口保持原样：

```bash
open -na "Google Chrome" --args \
  --user-data-dir="$HOME/.chrome-rdp-b" \
  --proxy-server="socks5://127.0.0.1:1081"
```

改走 SOCKS5 的域名要从 `/etc/hosts` 删掉，否则本地又会把它解析成 `127.0.0.1`。

### 多个域名用同一个原端口

两个域名原来都是 `443`，本地只能各占一个端口，比如 `14431`、`14432`。hosts 里两个域名都指向 `127.0.0.1`，访问时用各自的本地端口区分。跳转问题同上一节。

## 五、和代理软件一起用

浏览器走系统代理或自己设了代理时，请求交给代理，域名也在代理那边解析，不会查本机 `/etc/hosts`，请求自然到不了 `127.0.0.1`。要在代理的「绕过」列表里加上这些域名和 `127.0.0.1`，或者对它们关掉代理。命令行工具同理：把这些域名加进 `no_proxy`，或者像上面那样给 `curl` 加 `--noproxy '*'`。

已经改用 FlClash 方案的域名，要从 hosts 里删掉。macOS 先查 hosts，查到了就不会再交给 FlClash 的 DNS，详见[另一篇](/blog/rdp-tunnel-flclash)。

## 六、Java 程序和写死 IP 的程序

Maven、Gradle、JDBC 连接串这类能改配置的，直接改成 `127.0.0.1:<本地端口>`，或者配合 hosts 改成 `<域名>:<本地端口>`。Java 程序能加启动参数的，用 `-DsocksProxyHost=127.0.0.1 -DsocksProxyPort=1080` 走 SOCKS5，地址不用改。

地址写死在程序里、又改不了的，最后一招是给回环网卡加上这个 IP，再让规则监听在这个 IP 上：

```bash
sudo ifconfig lo0 alias 10.30.0.10/32
```

规则的 `bind_addr` 填 `10.30.0.10`，`bind_port` 填原端口，还要设置 `allow_non_loopback = true`：应用按地址本身判断，`10.30.0.10` 不算回环地址。这个别名会生成一条 `/32` 路由，比 VPN 的 `10/8` 更具体，所以访问这个 IP 会进回环网卡。代价是这个 IP 上的其他端口也都会被本机截走。别名重启后就没了，用完执行 `sudo ifconfig lo0 -alias 10.30.0.10` 删掉。

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 规则启动失败，报 `Permission denied` | 在 `127.0.0.1` 上监听了 1024 以下的端口 | 换成高位端口 |
| 规则启动失败，提示端口被占用 | 本机其他程序或另一条规则占了这个端口 | `lsof -nP -iTCP:<端口> -sTCP:LISTEN` 找到占用的程序，或者换端口 |
| `curl` 访问 `127.0.0.1:端口` 超时 | `curl` 把请求交给了 `http_proxy` | 加 `--noproxy '*'` |
| 改了 hosts 还是解析到旧 IP | DNS 缓存 | `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder` |
| 浏览器还是访问原 IP 或报代理错误 | 浏览器走了系统代理 | 在代理绕过列表里加上这些域名 |
| 能建立连接但马上断开 | Windows 端白名单拒绝了这个目标 | 检查 `agent.toml` 的 `allowed_cidrs`、`allowed_ports` |
| 页面能打开，点链接跳到无法访问的地址 | 应用按原端口生成了绝对链接 | 见「原端口是 80/443」一节 |

## 回退

- 删除 `/etc/hosts` 里 `# rdp-tunnel BEGIN` 到 `# rdp-tunnel END` 之间的条目，再刷新 DNS 缓存。
- rdp-tunnel 里的 TCP 规则可以在控制台停用或删除，不影响 SOCKS5 规则。
