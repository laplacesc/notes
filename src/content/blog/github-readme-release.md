---
title: GitHub README 与 Release 规范
description: 整理 GitHub 仓库的 README 结构、Topics、语义化版本号、Release Notes 和发布产物命名规范，附可复制的模板与发布检查清单。
publishDate: '2026-12-25 09:00:00'
tags:
- 版本控制
- github
- semver
- cheatsheet
---

一个仓库对外的部分，主要是 README、Topics、版本号、Release Notes 和可下载的文件。本文把这五项的规范整理到一起，每一项都给出规则和可以直接套用的模板。

规则的约束力不同，文中分三类说明：

- **规范要求**：standard-readme、SemVer 等文档明确规定的内容，声明遵循它就要做到。
- **平台限制**：GitHub 或包管理器强制执行，违反会报错、被改名或无法安装。
- **约定**：社区和工具的通行做法，没有强制力，但照做能让用户和自动化工具少猜。

## 一、README 规范

[standard-readme](https://github.com/RichardLitt/standard-readme/blob/main/spec.md) 主要面向开源库，规定了 README 的章节、顺序和标题。其他类型的项目也可以沿用这个结构。

### 章节顺序

章节必须按下表顺序出现，可选章节可以省略。README 用中文写时，标题也要译成中文。

| 顺序 | 章节 | 是否必需 | 要点 |
| --- | --- | --- | --- |
| 1 | 标题 | 必需 | 与仓库名、目录名、包名一致；不一致时在详细描述里说明原因 |
| 2 | 横幅图 Banner | 可选 | 紧跟标题，使用仓库内的图片，不单独加标题 |
| 3 | 徽章 Badges | 可选 | 每行一个，不单独加标题 |
| 4 | 简短描述 | 必需 | 少于 120 个字符，独占一行，不以 `> ` 开头 |
| 5 | 详细描述 | 可选 | 说明为什么有这个项目，不单独加标题 |
| 6 | 目录 | 必需 | 不足 100 行时可省略；至少列出全部二级标题 |
| 7 | 安全 Security | 可选 | 有重要安全事项时放在这里，否则放到「其他章节」的位置 |
| 8 | 背景 Background | 可选 | 动机、抽象依赖、思路来源 |
| 9 | 安装 Install | 必需 | 要有代码块；有特殊依赖时加「依赖」小节 |
| 10 | 使用 Usage | 必需 | 要有代码块；提供命令行时加 CLI 小节 |
| 11 | 其他章节 | 可选 | 用各自的实际标题，例如「配置」 |
| 12 | API | 可选 | 导出的函数和对象；内容多时链接到 `API.md` |
| 13 | 维护者 Maintainers | 可选 | 列出负责人和至少一种联系方式 |
| 14 | 致谢 Thanks | 可选 | 对项目有明显帮助的人或项目 |
| 15 | 贡献 Contributing | 必需 | 在哪里提问、是否接受 PR、有什么要求 |
| 16 | 许可证 License | 必需 | SPDX 标识和版权所有者，必须是最后一节 |

纯文档仓库可以省略「安装」和「使用」。

### 其他要求

- 文件名是大写的 `README` 加对应格式的扩展名，如 `README.md`。
- 多语言时，`README.md` 留给英文，其他语言用 BCP 47 标签命名，如 `README.zh.md`。标签优先不带地区。只有一份 README 时，`README.md` 可以直接写中文。
- 简短描述要与 GitHub 仓库的 description、包管理器的 `description` 字段一致。
- 不能有失效链接；示例代码要和项目代码用同一套 lint 规则。

GitHub 自身还有几条[平台规则](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes)：

- 存在多份 README 时，按 `.github/`、根目录、`docs/` 的顺序选一份显示。
- 超过 500 KiB 的部分会被截断。
- 仓库内的文件和图片建议用相对链接，切换分支或克隆到本地后仍然有效。

### README 模板

````markdown
# csv-lint

![csv-lint 校验结果截图](docs/banner.png)

[![CI](https://github.com/<owner>/csv-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/<owner>/csv-lint/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/<owner>/csv-lint)](LICENSE)

校验 CSV 文件的编码、列数和字段类型的命令行工具。

适合在数据入库前或 CI 中使用：发现问题时输出行号并返回非零退出码。

## 目录

- [安装](#安装)
- [使用](#使用)
- [维护者](#维护者)
- [贡献](#贡献)
- [许可证](#许可证)

## 安装

```shell
pipx install csv-lint
```

也可以从 [Releases](https://github.com/<owner>/csv-lint/releases/latest) 下载预编译文件。

### 依赖

需要 Python 3.12 或更高版本。

## 使用

### CLI

```shell
csv-lint data.csv --schema schema.json
```

## 维护者

[@<owner>](https://github.com/<owner>)

## 贡献

问题和建议请提交到 [Issues](https://github.com/<owner>/csv-lint/issues)，欢迎 PR。
提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[MIT](LICENSE) © <版权所有者>
````

## 二、Topics 规范

Topics 用来给仓库分类，让人能从同类项目中找到它。[GitHub 的限制](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics)如下：

- 只用小写字母、数字和连字符。
- 每个不超过 50 个字符。
- 每个仓库最多 20 个。
- 名称始终公开，私有仓库也一样，不要写入内部项目代号。

按下面几个维度选，每个维度挑一两个就够：

| 维度 | 要回答的问题 | 示例 |
| --- | --- | --- |
| 用途 | 解决什么问题 | `data-validation` |
| 领域 | 处理什么对象 | `csv` |
| 技术生态 | 语言或框架是否是重要组成部分 | `python` |
| 项目形式 | 命令行工具、库、网页应用还是数据集 | `cli` |

选择时注意：

- 只写已经实现的功能，计划中的功能等做完再加。
- 不加无关的热门标签，也不必凑满 20 个。
- 加完后点开主题页，看看同类项目是否真的相近。
- 项目的用途、技术栈或形式变化后再复查，不用追热点。

可以在仓库主页的 About 里编辑，也可以用命令行，顺便把描述改成和 README 一致：

```shell
gh repo edit <owner>/csv-lint \
  --description "校验 CSV 文件的编码、列数和字段类型的命令行工具。" \
  --add-topic python,cli,csv,data-validation
```

## 三、版本号规范

版本号遵循[语义化版本 2.0.0](https://semver.org/lang/zh-CN/)，格式为：

```text
主版本号.次版本号.修订号[-先行版本号][+编译信息]
```

### 递增规则

前提是先定义公共 API。对命令行工具来说，参数、配置文件格式、退出码和供脚本解析的输出，都可以算作公共 API。

| 改动 | 递增 | 示例 |
| --- | --- | --- |
| 不兼容的 API 修改 | 主版本号，后两位归零 | `1.4.2` → `2.0.0` |
| 向下兼容的新功能；把公共 API 标记为弃用 | 次版本号，修订号归零 | `1.4.2` → `1.5.0` |
| 向下兼容的问题修正 | 修订号 | `1.4.2` → `1.4.3` |

- 数字不能补零，按数值递增：`1.9.0` 的下一个次版本是 `1.10.0`。
- `0.y.z` 是初始开发阶段，API 随时可能变化。可以从 `0.1.0` 开始，之后每次发行递增次版本号。
- 软件已用于正式环境，或已有用户依赖稳定的 API，就应该发布 `1.0.0`。
- 移除功能之前，至少要有一个次版本带有弃用说明。
- **已发布的版本不能再改内容**，任何修改都要发新版本。

### 先行版本与编译信息

先行版本号写在连字符后面，优先级低于对应的正式版：

```text
1.0.0-alpha < 1.0.0-alpha.1 < 1.0.0-beta < 1.0.0-beta.2 < 1.0.0-beta.11 < 1.0.0-rc.1 < 1.0.0
```

序号前要加点，写成 `rc.1`，不要写成 `rc1`。带点时序号按数值比较；不带点时整段按字符比较，`rc10` 会排在 `rc2` 前面。

编译信息写在加号后面，如 `1.0.0+20261225`，不参与优先级比较。不要靠它区分两个需要升级的版本。

### Git 标签

`v1.2.3` 本身不是语义化版本号，`v` 只是标签名的常用前缀，版本号是 `1.2.3`。两种标签写法都有项目在用，选定一种后不要混用。本文约定：

- Git 标签带 `v`：`v1.2.3`。
- 包清单和文件名里的版本号不带 `v`：`1.2.3`。

```shell
git tag -a v1.4.0 -m "Release version 1.4.0"
git push origin v1.4.0
```

## 四、Release Notes 规范

Release Notes 写给准备升级的用户，回答两个问题：值不值得升级，升级要做什么。它和 Changelog 有重叠，但侧重不同：Changelog 持续记录历次变化，Release Notes 解释这一次发布对用户的影响，两者可以互相链接。

### Release Notes 模板

模板改自 [GitHubStart 的 Release Notes 指南](https://githubstart.com/zh-Hans/guides/github-release-notes-template/)。GitHub 的 Release 有单独的标题栏，版本号和发布日期写在那里，如 `v1.4.0 — 2026-12-25`，正文从二级标题开始。不适用的章节直接删除。

```markdown
## 重点变化

- <用户能感知的改进，以及谁会受益>

## 升级

- 起始版本：<支持从哪些旧版本升级>
- 操作：<必需的迁移步骤，或「无需额外操作」>
- 验证：<如何确认升级成功>

## 破坏性变更

- <变化内容、受影响的用户、迁移文档链接>

## 修复

- <已解决的问题> (#123)

## 已知问题

- <剩余限制和临时解决办法>

## 贡献者

感谢 @<user>。

**完整变更日志**：https://github.com/<owner>/<repo>/compare/v1.3.0...v1.4.0
```

### 写法

- 写用户看到的结果，不写内部实现：

  | 不推荐 | 推荐 |
  | --- | --- |
  | 修复解析器边缘情况 | 最后一列为空的 CSV 文件现在可以正常导入 (#123) |
  | 重构配置模块 | 配置文件出错时，会提示具体的行号 |

- 不夸大修复范围。只修了一种情况，就不要写「解决了所有解析问题」。
- 重点变化只放对用户有意义的改进，细碎改动留给变更日志。
- 有破坏性变更时必须写迁移步骤，并递增主版本号（`0.y.z` 阶段除外）。
- 「无需额外操作」也要实际走一遍升级流程后再写。
- 修复安全漏洞时，GitHub 建议同时发布[安全公告](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/repository-security-advisories)。

### 自动生成草稿

GitHub 可以根据已合并的 PR [生成版本说明](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)，包含 PR 列表、贡献者和完整变更日志链接。用 `.github/release.yml` 按标签归类：

```yaml
changelog:
  exclude:
    labels:
      - ignore-for-release
  categories:
    - title: 破坏性变更
      labels:
        - breaking-change
    - title: 新功能
      labels:
        - enhancement
    - title: 修复
      labels:
        - bug
    - title: 其他变更
      labels:
        - "*"
```

自动生成的内容只能当草稿。PR 标题通常不包含迁移步骤、用户影响和已知问题，发布前要人工补上。

## 五、发布产物命名规范

GitHub 没有规定 Release Assets 的命名格式，只有少数硬性限制。安装包格式的命名由各自的平台规定，其余的预编译文件按社区约定来。

### GitHub 的限制

- 文件名含特殊字符，或以点开头、结尾时，[GitHub 会自动改名](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset)。
- 同一个 Release 里不能有同名文件，重新上传前要先删除旧文件。
- 单个文件必须小于 2 GiB，每个 Release [最多 1000 个文件](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases#storage-and-bandwidth-quotas)。
- 每个 Release 都会自动附上标签对应的源码 zip 和 tar.gz，不用再手动上传一份相同的源码。

因此文件名只用 ASCII 字母、数字、点、下划线和连字符，不用空格、中文和括号。

### 通用格式

预编译文件的名称要包含项目名、版本号、操作系统和架构。常见写法有两种：

| 风格 | 格式 | 实例 |
| --- | --- | --- |
| Go / GoReleaser | `<name>_<version>_<os>_<arch>.<ext>` | `gh_2.108.0_linux_amd64.tar.gz` |
| Rust 目标三元组 | `<name>-<version>-<target>.<ext>` | `ripgrep-16.0.0-aarch64-apple-darwin.tar.gz` |

第一种是 [GoReleaser 归档文件](https://goreleaser.com/customization/package/archives/)的默认格式（个别架构会附加变体后缀），第二种能被 [cargo-binstall](https://github.com/cargo-bins/cargo-binstall/blob/main/SUPPORT.md) 直接识别，不需要额外配置。

怎么选：

- Rust 项目用目标三元组，其他项目用 `<name>_<version>_<os>_<arch>`。
- 同一个项目只用一种风格，跨版本保持不变。改名会让安装脚本和包管理器的下载地址失效，应当写进 Release Notes。
- 全部用小写，版本号不带 `v`。
- 需要区分 C 运行库时，在架构后面加 `_musl` 或 `_gnu`；目标三元组已经包含这一项。

:::fold[文件名里要不要带版本号]
建议带，下载到本地后仍然能看出是哪个版本。

不带版本号的好处是有固定的下载地址，适合写进安装脚本：

```text
https://github.com/<owner>/<repo>/releases/latest/download/<name>_linux_amd64.tar.gz
```

[uv](https://github.com/astral-sh/uv/releases) 就采用这种写法，如 `uv-aarch64-apple-darwin.tar.gz`。如果安装脚本需要固定地址，就统一不带版本号，不要两种各传一份。
:::

### 系统与架构的写法

同一种架构在不同生态里名称不同，要跟随所用格式的写法，不要在一个文件名里混用：

| 平台 | Go 风格 | Rust 目标三元组 | deb | rpm |
| --- | --- | --- | --- | --- |
| Linux x86-64 | `linux_amd64` | `x86_64-unknown-linux-gnu` | `amd64` | `x86_64` |
| Linux ARM64 | `linux_arm64` | `aarch64-unknown-linux-gnu` | `arm64` | `aarch64` |
| macOS Intel | `darwin_amd64` | `x86_64-apple-darwin` | — | — |
| macOS Apple 芯片 | `darwin_arm64` | `aarch64-apple-darwin` | — | — |
| Windows x86-64 | `windows_amd64` | `x86_64-pc-windows-msvc` | — | — |
| Windows ARM64 | `windows_arm64` | `aarch64-pc-windows-msvc` | — | — |

- 避免只写 `x64`、`64bit`、`win`、`mac`，这类写法含义不够明确，也不利于工具匹配。
- macOS 通用二进制的架构写 `universal`，不要省略。

### 扩展名

| 内容 | 扩展名 |
| --- | --- |
| Linux、macOS 命令行程序 | `.tar.gz`，能保留可执行权限 |
| Windows 命令行程序 | `.zip`，系统自带解压 |
| macOS 桌面应用 | `.dmg` 或 `.pkg` |
| Windows 安装程序 | `.msi`，或文件名带 `setup` 的 `.exe` |
| Linux 软件包 | `.deb`、`.rpm`、`.AppImage` |

归档文件里除了可执行文件，还应该放入 `LICENSE` 和 `README.md`。

### 平台规定的命名

下列格式由打包工具生成文件名，包管理器会解析或依赖它，**不要为了统一风格而手动改名**：

| 格式 | 官方命名 | 示例 |
| --- | --- | --- |
| [Debian 包](https://www.debian.org/doc/manuals/debian-faq/pkg-basics.en.html) | `<name>_<version>-<revision>_<arch>.deb` | `csv-lint_1.4.0-1_amd64.deb` |
| [RPM 包](https://rpm-packaging-guide.github.io/) | `<name>-<version>-<release>.<arch>.rpm` | `csv-lint-1.4.0-1.x86_64.rpm` |
| [Python wheel](https://packaging.python.org/en/latest/specifications/binary-distribution-format/) | `<name>-<version>(-<build>)-<python>-<abi>-<platform>.whl` | `csv_lint-1.4.0-py3-none-any.whl` |
| [Python 源码包](https://packaging.python.org/en/latest/specifications/source-distribution-format/) | `<name>-<version>.tar.gz` | `csv_lint-1.4.0.tar.gz` |

> [!WARNING/先行版本号不能原样用于所有格式]
> Debian 会把 `1.0.0-rc.1` 里的 `rc.1` 当成打包修订号，结果排在 `1.0.0` 之后。RPM 的版本字段不允许出现连字符，会直接构建失败。两者都应写成 `1.0.0~rc.1`，`~` 表示排在正式版之前。Python 则用 `1.0.0rc1`。
>
> `~` 属于特殊字符，这样的 deb 和 rpm 文件上传到 GitHub 后名称可能会变，要以 Release 页面显示的名称为准。

### 校验和与来源证明

GitHub 会在 API 的 `digest` 字段里返回文件摘要。仍建议附上校验文件，方便用户和安装脚本离线核对，命名有两种：

| 方式 | 文件名 | 说明 |
| --- | --- | --- |
| 汇总文件 | `csv-lint_1.4.0_checksums.txt` | [GoReleaser 默认](https://goreleaser.com/customization/package/checksum/)，算法为 SHA-256 |
| 逐个文件 | `<完整文件名>.sha256` | [eget](https://github.com/zyedidia/eget) 会自动查找并校验 |

签名文件同样在完整文件名后面追加扩展名，如 `.asc`、`.sig`。

校验和只能发现文件损坏或不一致。要证明文件由哪个仓库的工作流构建，用[构件证明](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)：

```yaml
permissions:
  contents: read
  id-token: write
  attestations: write

steps:
  # 前面是检出和构建步骤
  - uses: actions/attest@v4
    with:
      subject-path: 'dist/*'
```

用户下载后验证：

```shell
gh attestation verify csv-lint_1.4.0_linux_amd64.tar.gz --repo <owner>/csv-lint
```

### 完整示例

```text
csv-lint_1.4.0_checksums.txt
csv-lint_1.4.0_darwin_amd64.tar.gz
csv-lint_1.4.0_darwin_arm64.tar.gz
csv-lint_1.4.0_linux_amd64.tar.gz
csv-lint_1.4.0_linux_arm64.tar.gz
csv-lint_1.4.0_windows_amd64.zip
csv-lint_1.4.0-1_amd64.deb
csv-lint-1.4.0-1.x86_64.rpm
```

## 六、发布流程与检查清单

先建草稿，传完全部文件再发布。仓库启用[不可变发布](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)后，发布完成就不能再增删文件或移动标签，只能修改标题、说明，以及预发布和最新版标记。

```shell
# 1. 生成校验文件（产物已放在 dist/，且目录里没有旧的校验文件）
(cd dist && sha256sum -- * > ../checksums.txt)
mv checksums.txt dist/csv-lint_1.4.0_checksums.txt

# 2. 生成版本说明草稿，然后人工修改 notes.md
gh api repos/<owner>/csv-lint/releases/generate-notes \
  -f tag_name=v1.4.0 --jq .body > notes.md

# 3. 创建草稿并上传产物；先行版本加 --prerelease
gh release create v1.4.0 dist/* \
  --draft --verify-tag --title "v1.4.0 — $(date +%F)" --notes-file notes.md

# 4. 核对 GitHub 上的实际文件名
gh release view v1.4.0 --json assets --jq '.assets[].name'

# 5. 确认无误后发布
gh release edit v1.4.0 --draft=false
```

发布前逐项确认：

- 版本号：递增位正确，Git 标签、包清单和程序的 `--version` 输出一致。
- README：安装命令能执行，链接有效，简短描述与仓库 description 一致。
- Topics：与当前已实现的功能相符。
- Release Notes：升级步骤实际走过，破坏性变更和已知问题没有遗漏。
- 发布产物：各平台文件齐全，命名与上一版一致，校验和能通过。
- 先行版本：已勾选 pre-release，没有被标为最新版。

## 参考资料

- [standard-readme 规范](https://github.com/RichardLitt/standard-readme/blob/main/spec.md)
- [语义化版本 2.0.0](https://semver.org/lang/zh-CN/)
- [GitHubStart：Release Notes 模板](https://githubstart.com/zh-Hans/guides/github-release-notes-template/)
- [GitHubStart：仓库 Topics 怎么选](https://githubstart.com/zh-Hans/guides/github-repository-topics/)
- [GitHub 文档：管理仓库的发布](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
