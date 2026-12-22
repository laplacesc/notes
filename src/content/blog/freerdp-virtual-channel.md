---
title: macOS 通过 FreeRDP 虚拟通道转发内网服务
description: 记录在 macOS 上使用 FreeRDP（sdl-freerdp）的 rdp2tcp 静态虚拟通道搭配 RDPFlux，将仅内网 Windows 主机可访问的 HTTPS 服务（如 GitLab）转发到本地端口的完整搭建、补丁修复与排障过程。
publishDate: '2026-12-16 13:47:35'
tags:
- 网络
- macos
- freerdp
- rdp2tcp
- 端口转发
---

办公机（macOS）只能通过 `3389`（RDP）连上一台内网 Windows 主机，其他端口（`22`、`445`、`5985`、`4433` 等）全被防火墙拦截，但我想在 macOS 本地浏览器和 `git` 里直接访问内网的 Web/GitLab 服务。这时可以复用已建立的 RDP 连接，通过静态虚拟通道（Static Virtual Channel，`rdp2tcp`）把 TCP 流量转发出来。

## 方案对比

| 方案 | 前提条件 | 优点 | 局限 |
| --- | --- | --- | --- |
| **反向隧道（SSH `-R` / chisel）** | Windows 能主动连回 Mac | 配置简单、吞吐高 | 网络单向隔离时不可用；需在 Mac 开放监听端口 |
| **Windows `netsh portproxy`** | 管理员权限 + 防火墙/网络放行新端口 | 无需额外工具 | 仅开放 `3389` 的环境无法连通 |
| **RDP 虚拟通道（`rdp2tcp` + RDPFlux）** | 仅需 `3389` 可达 | 复用 RDP 加密通道、不开新端口、无需管理员权限 | 需在 macOS 补编 FreeRDP 插件并在 Windows 会话内运行 Agent |

## FreeRDP 命令行速查（macOS）

Homebrew 安装的 FreeRDP 3.x 同时提供 `xfreerdp` 和 `sdl-freerdp`：

- `xfreerdp` 依赖 X11，macOS 没有 X server，会直接报 `failed to open display`。
- **macOS 上用 `sdl-freerdp`**（原生 Metal 渲染），参数风格和 `xfreerdp` 一致（`/key:value`、`+flag`/`-flag`）。

```bash
brew install freerdp

sdl-freerdp /v:<rdp-host> /u:<user> \
  /cert:ignore \
  /dynamic-resolution \
  /clipboard \
  /drive:share,/path/to/local/dir
```

| 常用参数 | 作用 |
| --- | --- |
| `/v:host[:port]` | 目标地址，非标准端口可写 `/v:host:3390` |
| `/u:user` `/d:DOMAIN` | 用户名与域名；省略 `/p:` 启动后交互输入密码，避免密码进入 shell 历史和 `ps` |
| `/cert:ignore` 或 `/cert:tofu` | 跳过证书校验或首次信任（自签证书环境） |
| `/dynamic-resolution` | 窗口缩放时自适应远端分辨率 |
| `/clipboard` | 剪贴板共享 |
| `/drive:name,/local/path` | 将本地目录映射为远端共享驱动器（`\\tsclient\name`） |
| `/rdp2tcp:<cmd>` | 通过 `rdp2tcp` 静态虚拟通道拉起本地转发子进程 |

## 隧道架构

```mermaid
flowchart TB
  accTitle: FreeRDP 虚拟通道隧道架构
  A["macOS：浏览器<br/>git / Maven"]
  B["macOS：<br/>rdpflux.client<br/>转发 :4433<br/>SOCKS5 :1080"]
  C["macOS：<br/>sdl-freerdp<br/>rdp2tcp 插件"]
  D["Windows：<br/>wtsapi32.dll<br/>rdp2tcp 通道"]
  E["Windows：<br/>rdpflux.agent<br/>解析域名<br/>校验白名单"]
  F["内网服务<br/>GitLab :4433"]
  A --> B
  B <-->|"stdin / stdout"| C
  D <--> E
  C <-->|"RDP 3389<br/>静态虚拟通道 rdp2tcp"| D
  E --> F
```

防火墙只放行 RDP `3389`，`22`、`445`、`5985`、`4433` 都被拦截。域名先在 Windows 侧解析，再按 `--allow-target` 白名单校验 IP。

FreeRDP 3.x 在客户端用 `rdp2tcp` 静态虚拟通道桥接子进程的 `stdin`/`stdout`；Windows 侧通过标准 `wtsapi32.dll` 的 `WTSVirtualChannelOpenEx("rdp2tcp", 0)` 读写同一通道。多路复用、端口转发和 SOCKS5 代理由 [RDPFlux](https://github.com/lighttransport/RDPFlux) 负责。

## 搭建步骤

以下示例把工作目录放在 `~/.rdp-tunnel`（别长期放在 `/tmp`，重启会被清理），目标服务以 `gitlab.internal.example:4433` 与内网 Maven 仓库 `10.0.0.10:8081` 为例。

### 1. 编译安装 `librdp2tcp-client.dylib`

Homebrew 版的 FreeRDP（如 `3.34.2`）默认不编入 `rdp2tcp` 通道，直接传 `/rdp2tcp:` 会报：

```text
[WARN][com.freerdp.addin] - [freerdp_load_channel_addin_entry]: Failed to load channel rdp2tcp [(null)]
```

不过 FreeRDP 会动态扫描 `$(brew --prefix freerdp)/lib/freerdp3/librdp2tcp-client.dylib`，查找 `VirtualChannelEntryEx` 符号。所以直接下载对应版本的 `channels/rdp2tcp/client/rdp2tcp_main.c` 编译就行：

```bash
FREERDP_PREFIX="$(brew --prefix freerdp)"
FREERDP_VER="$(sdl-freerdp /version | awk '{print $5}')"
mkdir -p ~/.rdp-tunnel/rdp2tcp-plugin
curl -fsSL "https://raw.githubusercontent.com/FreeRDP/FreeRDP/${FREERDP_VER}/channels/rdp2tcp/client/rdp2tcp_main.c" \
  -o ~/.rdp-tunnel/rdp2tcp-plugin/rdp2tcp_main.c
```

上游 `rdp2tcp_main.c` 已无人维护（unmaintained），编译成动态插件前要改三处。先复制一份，原文件留作对照，改动都在副本 `rdp2tcp_dyn.c` 里做：

```bash
cp ~/.rdp-tunnel/rdp2tcp-plugin/rdp2tcp_main.c ~/.rdp-tunnel/rdp2tcp-plugin/rdp2tcp_dyn.c
```

1. **导出动态插件入口符号**：删掉文件末尾的 `#define VirtualChannelEntryEx rdp2tcp_VirtualChannelEntryEx`，使编译产物直接导出 `_VirtualChannelEntryEx`。
2. **等待通道连接后再转发**：原 `copyThread` 在 `CHANNEL_EVENT_INITIALIZED` 就开始读子进程 `stdout` 并调 `pVirtualChannelWriteEx`，此时 `CHANNEL_EVENT_CONNECTED` 还没触发，`openHandle` 为 `0`，子进程一发首包就会导致 `rdp2tcp copyThread failed`，线程随即退出。需要新增一个手动重置事件 `channelConnected`：`CHANNEL_EVENT_CONNECTED` 成功后 `SetEvent`，`CHANNEL_EVENT_DISCONNECTED` 时 `ResetEvent`，`copyThread` 每次读写前先等这个事件。
3. **去掉通道压缩标志**：将 `channelDef.options` 从 `CHANNEL_OPTION_INITIALIZED | CHANNEL_OPTION_ENCRYPT_RDP | CHANNEL_OPTION_COMPRESS_RDP` 改为 `CHANNEL_OPTION_INITIALIZED | CHANNEL_OPTION_ENCRYPT_RDP`，免得 Windows 侧拒收带 `CHANNEL_PACKET_COMPRESSED` 标志的帧。

改完后编译并安装到 FreeRDP 插件目录：

```bash
clang -std=c23 -shared -fPIC \
  -I"${FREERDP_PREFIX}/include/freerdp3" \
  -I"${FREERDP_PREFIX}/include/winpr3" \
  -L"${FREERDP_PREFIX}/lib" \
  -lfreerdp3 -lwinpr3 \
  -Wl,-rpath,"${FREERDP_PREFIX}/lib" \
  -o ~/.rdp-tunnel/rdp2tcp-plugin/librdp2tcp-client.dylib \
  ~/.rdp-tunnel/rdp2tcp-plugin/rdp2tcp_dyn.c

cp ~/.rdp-tunnel/rdp2tcp-plugin/librdp2tcp-client.dylib "${FREERDP_PREFIX}/lib/freerdp3/"
nm -gU "${FREERDP_PREFIX}/lib/freerdp3/librdp2tcp-client.dylib"
# 预期输出包含：T _VirtualChannelEntryEx
```

### 2. 准备 RDPFlux 与 Windows 免安装 Python

RDPFlux 只用 Python 标准库（前提是不用桌面控制和 mstsc 插件）。在 Mac 上准备好目录，连同 Windows 嵌入式 Python 一起通过 `/drive` 映射给远端，远端 Windows 不用预装 Python：

```bash
mkdir -p ~/.rdp-tunnel
git clone --depth 1 https://github.com/lighttransport/RDPFlux.git ~/.rdp-tunnel/RDPFlux

# 下载 Windows x64 免安装嵌入式 Python 3.12
mkdir -p ~/.rdp-tunnel/win-python
curl -fsSL https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip \
  -o ~/.rdp-tunnel/python-embed.zip
unzip -q -o ~/.rdp-tunnel/python-embed.zip -d ~/.rdp-tunnel/win-python
rm -f ~/.rdp-tunnel/python-embed.zip
```

编辑 `~/.rdp-tunnel/win-python/python312._pth`，加入 `..\RDPFlux`，嵌入式 Python 就能直接 `import rdpflux`：

```text
python312.zip
.
..\RDPFlux
```

配合 FreeRDP 静态虚拟通道使用时，`RDPFlux` 源码建议做四处适配：

- **无限等待远端 Agent 握手**（`rdpflux/mux.py`、`rdpflux/forwarding.py`）：默认 `wait_ready(timeout=15.0)` 会让客户端在 RDP 刚连上、还没来得及在桌面里双击脚本时就超时退出。将 `ClientForwarder.start()` 改为 `await self.peer.wait_ready(timeout=None)`。
- **握手完成前允许对端重启**（`rdpflux/mux.py`）：`_dispatch` 收到 `HELLO` 时，若 `not self._ready.is_set()` 且对端 nonce 变化，记录日志并重发 `HELLO`，不再直接抛 `ProtocolError("peer HELLO changed during handshake")`。
- **静态虚拟通道自动识别 raw / PDU 读取格式**（`rdpflux/windows_wts.py`）：在 Windows 实测中，`WTSVirtualFileHandle` 读 `rdp2tcp` 静态虚拟通道返回的字节直接以 `R2TP` 帧头开头（`52 32 54 50 ...`），不带 8 字节 `CHANNEL_PDU_HEADER`。在 `WTSChannelTransport._accept()` 对 `dynamic=False` 的通道做首包探测：若 `data.startswith(b"R2TP")` 则切为 raw 模式直接返回，否则按 `ChunkReassembler` 重组。
- **（可选）Agent 日志落盘**（`rdpflux/agent.py`）：增加 `--log-file` 参数将日志同步写到映射盘（如 `\\tsclient\tunnel\agent.log`），方便在 macOS 直接排查 Windows 端状态。

### 3. 编写配置文件与两端启动脚本

转发规则和运行时控制 API 都放在 `~/.rdp-tunnel/client.json`（权限建议设为 `600`），以后加端口不用改启动命令：

```json
{
  "local_forwards": [
    {
      "name": "gitlab",
      "listen": "127.0.0.1:4433",
      "target": "gitlab.internal.example:4433"
    },
    {
      "name": "nexus-maven",
      "listen": "127.0.0.1:8081",
      "target": "10.0.0.10:8081"
    }
  ],
  "socks": [
    {
      "listen": "127.0.0.1:1080"
    }
  ],
  "control": {
    "listen": "127.0.0.1:18080",
    "token": "<替换为至少16位的随机字符串>",
    "forwards": true,
    "max_forwards": 32
  }
}
```

> `control.forwards` 允许不断开 RDP 就动态增删本地转发；只开 `forwards`（不开 `exec` 和 `file_transfer`），就不会暴露远端执行能力。

**macOS 侧** `~/.rdp-tunnel/run-client.sh`（记得 `chmod +x`）：

```sh
#!/bin/sh
DIR=$(cd "$(dirname "$0")" && pwd)
export PYTHONPATH="$DIR/RDPFlux"
exec /opt/homebrew/bin/python3 -m rdpflux.client run \
  --transport freerdp \
  --config "$DIR/client.json" \
  --log-file "$DIR/client.log"
```

> FreeRDP 会把子进程的 `stdout` 用作虚拟通道数据流，所有日志必须输出到 `stderr` 或 `--log-file`，不能往 `stdout` 打印任何内容。

**macOS 侧热管理脚本** `~/.rdp-tunnel/ctl.sh`（记得 `chmod +x`）：

```sh
#!/bin/sh
DIR=$(cd "$(dirname "$0")" && pwd)
export PYTHONPATH="$DIR/RDPFlux"
RDPFLUX_TOKEN=$(/opt/homebrew/bin/python3 -c "import json, sys; print(json.load(open(sys.argv[1]))['control']['token'])" "$DIR/client.json")
export RDPFLUX_TOKEN
exec /opt/homebrew/bin/python3 -m rdpflux.control.ctl --url http://127.0.0.1:18080 "$@"
```

**Windows 侧** `~/.rdp-tunnel/start-agent.bat`：

```bat
@echo off
echo Starting RDPFlux agent over RDP virtual channel (rdp2tcp)...
"%~dp0win-python\python.exe" -m rdpflux.agent --transport svc --log-file "%~dp0agent.log" --allow-target 10.0.0.0/8:* --allow-target 172.16.0.0/12:* --allow-target 192.168.0.0/16:* --allow-target 0.0.0.0/0:4433
pause
```

> `rdpflux.agent` 默认只允许访问 `127.0.0.0/8` 和 `::1/128`，转发到内网其他地址必须用 `--allow-target` 显式放行，建议收紧到目标网段和端口。

## 启动与验证

### 1. macOS 建立 RDP 会话

```bash
sdl-freerdp /v:<rdp-host> /u:<user> \
  /cert:ignore \
  /dynamic-resolution \
  /clipboard \
  /drive:tunnel,"$HOME/.rdp-tunnel" \
  /rdp2tcp:"$HOME/.rdp-tunnel/run-client.sh"
```

### 2. Windows 桌面内启动 Agent

进入远端桌面后，打开「此电脑 → `tunnel`」（路径 `\\tsclient\tunnel`），双击 `start-agent.bat` 并保持命令行窗口开启。

连接成功时，两端日志会分别出现：

- **Windows（`agent.log`）**：
  ```text
  INFO RDP channel rdp2tcp: overlapped file I/O
  INFO attached to RDP channel rdp2tcp
  INFO RDP channel rdp2tcp: read mode=raw (head=52 32 54 50 01 02 00 00 00 00 00 00)
  INFO tunnel ready on rdp2tcp; waiting for streams
  ```
- **macOS（`client.log`）**：
  ```text
  INFO rdpflux.forwarding local forward 127.0.0.1:4433 -> gitlab.internal.example:4433
  INFO rdpflux.forwarding SOCKS5 listening on 127.0.0.1:1080
  ```

#### 登录后自动启动 Agent（可选）

每次手动双击 `start-agent.bat` 太繁琐，可以让 Windows 登录时自动运行。

**`/shell:` 在本环境无效。** FreeRDP 的 `/shell:` 参数（RDP Alternate Shell）在实测的主机上被忽略，登录后仍是普通桌面。可能是服务端的组策略「在连接时启动程序」或 `fInheritInitialProgram=0` 挡掉了它。这两处都要管理员权限才能改，不建议为此修改。

改用 Windows 启动目录：在远端按 `Win+R` 输入 `shell:startup`，新建 `rdp-tunnel.bat`：

```bat
@echo off
:w
if not exist "\\tsclient\tunnel\start-agent.bat" (timeout /t 1 /nobreak >nul & goto w)
start "" "\\tsclient\tunnel\start-agent.bat"
```

- 循环等 `\\tsclient\tunnel` 挂载完成再启动，不用猜延迟。
- 目标机上只落一个小文件，`win-python` 和 `RDPFlux` 仍留在共享盘。但这依然是在目标机留文件，需确认符合团队安全策略。
- 登录没带 `/drive:tunnel` 时脚本会一直轮询，没有副作用，关掉窗口即可。

**断开连接时 agent 不会自动停。** Windows 默认保留已断开的会话，`python.exe` 继续在后台运行：

| 操作 | agent |
| --- | --- |
| 关 FreeRDP 窗口 / `Ctrl+C`（普通断开） | 不停，进程留在断开的会话里 |
| 在远程桌面里「开始 → 用户 → 注销」 | 随会话结束被杀 |

- 用完建议**注销**而不是直接关窗口。
- `shell:startup` 只在登录时触发，重连已有会话不会再跑一遍。重连后需要手动双击 `start-agent.bat`（或确认旧实例已退出），否则可能有两个 agent 争用同一通道。
- 未验证：`rdpflux.agent` 在虚拟通道断开后是否自行退出。可在断开后用 `tasklist | findstr python` 和 `agent.log` 末尾确认。

### 3. macOS 本地访问

HTTPS 证书绑定的是原域名，把域名指向 `127.0.0.1`，端口和 SNI 就都不用变：

```bash
echo "127.0.0.1 gitlab.internal.example" | sudo tee -a /etc/hosts
```

确认端口已监听并测试连通性：

```bash
lsof -nP -iTCP:4433,1080 -sTCP:LISTEN
curl -Ik https://gitlab.internal.example:4433/
```

如果本机代理（如 Clash fake-ip）抢了域名解析，可以把该域名加入代理直连/绕过列表，或者让 `git` 直接走同一通道提供的 SOCKS5 代理（域名由远端解析，不依赖本地 `/etc/hosts`）：

```bash
git -c http.proxy=socks5h://127.0.0.1:1080 clone https://gitlab.internal.example:4433/<group>/<repo>.git
```

纯 IP 的内网 HTTP 服务（如 Maven 私服 `http://10.0.0.10:8081/repository/maven-public/`）没法用 `/etc/hosts` 映射：

- 配置了 `local_forwards` 后，直接在本地工具/浏览器改用 `http://127.0.0.1:8081/repository/maven-public/`；
- 或让 Maven 直接走 SOCKS5：`MAVEN_OPTS="-DsocksProxyHost=127.0.0.1 -DsocksProxyPort=1080"`；
- 若调用方写死了原 IP 且无法改配置，可临时给回环网卡加别名：`sudo ifconfig lo0 alias 10.0.0.10`。

### 4. 日常增删端口映射

- **持久生效**：修改 `~/.rdp-tunnel/client.json` 的 `local_forwards`，下次重连 RDP 时生效。
- **不重连热更新**：用 `ctl.sh` 动态添加、查看或移除，无需重启 RDP 会话：

```bash
~/.rdp-tunnel/ctl.sh forward list
~/.rdp-tunnel/ctl.sh forward add 127.0.0.1:9000=10.0.0.11:9000 --name myservice
~/.rdp-tunnel/ctl.sh forward remove f1
```

### 5. 同时连接多台 Windows 主机（多隧道并存）

多台跳板/运维机可以共用 `~/.rdp-tunnel` 里的 `RDPFlux/`、`win-python/` 和同一个 `/drive:tunnel` 共享盘。新主机只需单独建一套配置文件、启动脚本和日志，各自跑一个独立的 `sdl-freerdp` 进程，互不干扰。

要点：

- **本地端口隔离**：不同 `client-*.json` 的 `local_forwards`、`socks`（如 `1081`）和 `control` 端口不能冲突；不需要热管理时可直接省略 `control`。
- **避开系统端口与特权端口**：普通用户无法绑定 `< 1024` 端口（如 `80` 会报 `Permission denied`）；macOS 上 `7000` 默认被 AirPlay Receiver 占用。转发时改用空闲高位端口（如 `8088`、`17000`）。
- **域名按 Host 路由的非 80 端口访问**：域名在 `/etc/hosts` 指向 `127.0.0.1` 后，直接用 `http://kibana.internal.example:8088/` 访问即可，不必强绑本机 `80` 端口。
- **Agent 白名单同步放行**：`rdpflux.agent` 对域名目标，会先在 Windows 侧解析 DNS，再校验 `--allow-target` IP 白名单。新增转发规则时要同时更新 `start-agent-*.bat`，并重启对应会话的两端进程。

以新增第二台 Windows 主机（`<rdp-host-2>`），同时转发 SSH（`10.0.0.20:22`）、内网 Web（`172.16.0.20:7000`）和内网 Kibana（`kibana.internal.example:80`）为例：

**`~/.rdp-tunnel/client-ops.json`**：

```json
{
  "local_forwards": [
    {
      "name": "jump-ssh",
      "listen": "127.0.0.1:2222",
      "target": "10.0.0.20:22"
    },
    {
      "name": "internal-web",
      "listen": "127.0.0.1:17000",
      "target": "172.16.0.20:7000"
    },
    {
      "name": "kibana",
      "listen": "127.0.0.1:8088",
      "target": "kibana.internal.example:80"
    }
  ],
  "socks": [
    {
      "listen": "127.0.0.1:1081"
    }
  ]
}
```

**`~/.rdp-tunnel/run-client-ops.sh`**（`chmod +x`）：

```sh
#!/bin/sh
DIR=$(cd "$(dirname "$0")" && pwd)
export PYTHONPATH="$DIR/RDPFlux"
exec /opt/homebrew/bin/python3 -m rdpflux.client run \
  --transport freerdp \
  --config "$DIR/client-ops.json" \
  --log-file "$DIR/client-ops.log"
```

**`~/.rdp-tunnel/start-agent-ops.bat`**：

```bat
@echo off
echo Starting RDPFlux agent (ops) over RDP virtual channel (rdp2tcp)...
"%~dp0win-python\python.exe" -m rdpflux.agent --transport svc --log-file "%~dp0agent-ops.log" --allow-target 10.0.0.20:22 --allow-target 172.16.0.20:7000 --allow-target 10.0.0.0/8:80 --allow-target 172.16.0.0/12:80 --allow-target 192.168.0.0/16:80
pause
```

启动与访问：

```bash
sdl-freerdp /v:<rdp-host-2> /u:<user> \
  /cert:ignore /dynamic-resolution /clipboard \
  /drive:tunnel,"$HOME/.rdp-tunnel" \
  /rdp2tcp:"$HOME/.rdp-tunnel/run-client-ops.sh"
```

在远端 `\\tsclient\tunnel` 双击 `start-agent-ops.bat` 后即可在 macOS 使用：

- SSH：`ssh -p 2222 <user>@127.0.0.1`（多条隧道复用 `127.0.0.1` 易触发 host key 冲突，建议在 `~/.ssh/config` 配 `HostKeyAlias`）
- Web：`http://127.0.0.1:17000/`
- Kibana（`/etc/hosts` 已将域名指到 `127.0.0.1`）：`http://kibana.internal.example:8088/`

## 排障记录

| 现象 | 根因 | 处理方式 |
| --- | --- | --- |
| `xfreerdp` 报 `failed to open display` | `xfreerdp` 为 X11 客户端，macOS 无 X server | 改用 `sdl-freerdp` |
| `Failed to load channel rdp2tcp` | Homebrew 版 FreeRDP 默认未编入 `rdp2tcp` 插件 | 按上文从同版本源码编译 `librdp2tcp-client.dylib` 放入 `lib/freerdp3/` |
| 加了 `/shell:` 后登录仍是普通桌面 | 服务端忽略客户端 Alternate Shell（组策略或 `fInheritInitialProgram` 限制） | 改用 `shell:startup` 小脚本自动启动，见「登录后自动启动 Agent」 |
| `rdp2tcp copyThread failed 126` 且本地 `4433` 未监听 | 上游 `rdp2tcp_main.c` 在 `CHANNEL_EVENT_CONNECTED` 前就启动写线程，首帧 `HELLO` 写入无效句柄后线程退出 | 在 `rdp2tcp_dyn.c` 增加 `channelConnected` 事件同步后重编 |
| `peer HELLO changed during handshake` | Windows 侧读到压缩帧或无 `CHANNEL_PDU_HEADER` 的 raw 帧报错后自动重连换了新 nonce，导致 Mac 侧 client 退出 | 去掉 `CHANNEL_OPTION_COMPRESS_RDP`、在 `windows_wts.py` 兼容 raw 读取模式，并允许握手完成前接受新 `HELLO` |
| 添加 `/etc/hosts` 后浏览器仍解析到 `198.18.x.x` | 本机代理的 fake-ip 接管了 DNS | 关闭代理、将域名加入代理 bypass 列表，或改走 `socks5h://127.0.0.1:1080` |
| `curl --socks5-hostname` 访问内网 IP 超时 | 环境变量 `no_proxy` 包含 `10.0.0.0/8` 等内网段，`curl` 绕过 SOCKS5 直连 | 加上 `--noproxy ""`（如 `curl --noproxy "" --socks5-hostname 127.0.0.1:1080 ...`） |
| 监听 `80` 报 `Permission denied` 或浏览器访问 `http://<domain>/` 报 `ERR_CONNECTION_REFUSED` | macOS 普通用户无权绑定 `< 1024` 特权端口，实际转发监听在高位端口（如 `8088`） | 保持 `/etc/hosts` 指向 `127.0.0.1`，访问时带高位端口（`http://<domain>:8088/`）或改走 SOCKS5 |
| 监听 `7000` 端口冲突或请求未进隧道 | macOS 系统服务 AirPlay Receiver 默认占用 `7000`（可用 `lsof -nP -iTCP:7000 -sTCP:LISTEN` 确认） | 本地监听改用高位空闲端口（如 `17000`） |
| 新增转发后连接失败，agent 日志报 `destination ... is not allowed` | `rdpflux.agent` 默认仅允许回环，需通过 `--allow-target` 显式放行 | 在对应 `start-agent-*.bat` 补充 `--allow-target` 并重启 agent |

## 维护与安全注意

- **FreeRDP 升级**：`brew upgrade freerdp` 会切换 Cellar 版本目录，需要重新编译并拷入 `librdp2tcp-client.dylib`。
- **凭据安全**：不要在命令行里明文使用 `/p:`，也不要把真实密码写进脚本或提交到仓库。
- **合规确认**：把内网受限服务映射到办公机访问前，确认符合所在团队和公司的网络安全策略。
