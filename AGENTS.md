# Repository Guidelines

## 项目概述

「不理之山」，部署在 <https://notes.laplacesc.com> 的个人中文技术笔记站，主题是网络、代理、远程桌面、系统运维等实践记录。基于 Astro 7 生成纯静态站点，主题是精简为单语言的 [Retypeset](https://github.com/radishzzz/astro-theme-retypeset)，源码直接放在 `src/` 中，不是 npm 依赖。仓库里绝大部分改动是**写文章**。

## 架构与数据流

- 文章：`src/content/blog/*.md` → `src/content.config.ts`（zod 校验，tags 小写去重）→ `src/pages/blog/[id].astro` → `src/layouts/Layout.astro`。
- markdown 管线（`astro.config.ts`）：指令语法（嵌入、折叠块、画廊）→ 提示块 → 阅读时长 → KaTeX → Mermaid → heading ids → 标题锚点 → 图片转 figure → 外链新窗口打开 → 代码复制按钮；高亮用 Shiki（github-light/dark）。
- 首页、标签页、订阅源和分享图都通过 `src/utils.ts` 的 `getPosts` 读取文章。
- RSS 和 Atom（`src/feed.ts`）单独渲染正文，嵌入内容换成普通链接，并把站内链接改成绝对地址。
- 分享图（`src/pages/og/[...image].ts`）构建时按文章生成 `/og/<slug>.png`，字体在 `src/assets/og/`。
- 构建产物是 `dist/*.html`（`build.format: 'file'`）。构建期的 `Astro.url.pathname` 带 `.html`，取线上路径用 `getPagePath`。

## 主要目录

|路径|用途|
|---|---|
|`src/config.ts`|站点标题、副标题、页脚链接、配色、Waline 地址、Umami 统计|
|`src/content/blog/`|文章，`<slug>.md` 对应 `/blog/<slug>`|
|`src/content/about.md`|关于页正文，含项目列表|
|`src/components/`|页面组件和客户端脚本|
|`src/plugins/`|remark / rehype 插件|
|`src/styles/`|全局样式，由 `Layout.astro` 导入|
|`public/logo.svg`、`public/logo.png`|站点 logo 与 favicon，来自 <https://laplace.live>|
|`public/fonts/`|STIX、初夏明朝（按 unicode-range 切片）、Snell Roundhand|
|`public/_redirects`|Cloudflare Pages 重定向，承接旧主题的页面地址|
|`public/downloads/lucky/scripts/`|`lucky-xiaomi-router.md` 引用的配套脚本，改动时要和文章保持同步|

## 开发命令

```bash
pnpm install
pnpm dev            # 本地预览
pnpm check          # astro check：类型检查 + 内容 schema 校验
pnpm build          # 先跑 astro check，再 astro build，产物在 dist/
pnpm preview
```

## 代码约定与常见模式

### 写文章（最常见的改动）

- frontmatter 按现有文章的写法（schema 见 `src/content.config.ts`：`title` 不超过 60 字，`description` 不超过 200 字）：

  ```yaml
  ---
  title: VLESS Reality 自建节点部署教程
  description: 一行摘要。   # 可选，省略时截取正文前 120 字
  publishDate: '2026-07-06 08:00:00'   # 带单引号，本地时间
  tags:
  - 网络            # 第一个是中文大类：网络 / 系统 / 后端 / 版本控制
  - clash           # 后面是小写 kebab-case 的工具名
  pin: true         # 可选，置顶
  ---
  ```

- 正文从 `##` 开始，章节编号写成 `## 一、…` 或 `## 1. …`，同一篇文章内保持统一。
- 提示块写成 `> [!TIP/标题]`，可选类型有 NOTE、TIP、IMPORTANT、WARNING、CAUTION（由 `src/plugins/remark-admonition.mjs` 处理）。
- 公式：行内 `$…$`，独立成行 `$$…$$`。正文里同一段出现两个 `$` 会被当成公式，普通美元符号写成 `\$` 或放进行内代码。
- 折叠块：`:::fold[标题]` 到 `:::`。画廊：`:::gallery` 到 `:::`，里面放多张图片。图片 alt 以 `_` 开头时不显示图注。
- 嵌入（独占一行）：`::github{repo="owner/name"}`、`::youtube{id="…"}`、`::bilibili{id="BV…"}`、`::tweet{url="…"}`、`::codepen{url="…"}`、`::spotify{url="…"}`。名称或参数写错会让构建失败。
- 代码块要标注语言。不支持 `title="…"`，文件名或说明写在代码块前的正文里。
- 敏感信息一律用占位符：`<服务器IP>`、`<UUID>`、`<user>`，域名用 `example.com`、`node.example.com`、`corp.example.com`。
- 站内链接写成 `[文字](/blog/<slug>)`，**不要带结尾斜杠**（配置为 `trailingSlash: 'never'` 加 `build.format: 'file'`）。

### 图表：只用 Mermaid

- 架构图、流程图、链路图一律写成正文里的 ` ```mermaid ` 代码块，不用 ASCII 图或图片。目录树仍用普通代码块。
- 由 `src/components/MediaEmbed.astro` 在浏览器里渲染，明暗主题自动切换，不要在图里写死颜色。
- 正文栏宽约 650px，优先用 `flowchart TB`；节点文字用 `<br/>` 手动换行，避免自动折行。
- 流程图第一行写 `accTitle: 中文说明`，作用等同图片的 alt；RSS 和 Atom 里图会换成带这个标题的原文链接。
- 图里只放链路、判断节点和失败路径，长配置、日志和命令放正文。

### 修改主题

- 样式基于 UnoCSS（`presetWind3` + `unocss-preset-theme`）。颜色只用 `primary`、`secondary`、`background`、`highlight` 和提示块颜色，前四个定义在 `src/config.ts`。
- CSS 文件里用 `--at-apply` 写工具类；正文容器的 class 是 `heti`，内部要跳过正文样式的元素加 `no-heti`。
- 站点启用了 `ClientRouter`：客户端脚本要用事件委托，或监听 `astro:page-load` / `astro:before-swap`，不要在模块加载时直接绑定 DOM。
- 主题默认跟随系统，手动切换后存入 `localStorage.theme`。
- 路径别名只有 `@/*` → `src/*`。

## 评论

- `src/config.ts` 的 `walineServer` 留空时关闭评论；单篇文章用 `comment: false` 关闭。
- Waline 服务端：Vercel 项目 `waline`，数据库是 Neon，地址 `https://waline.laplacesc.com`，管理端在 `/ui`。
- 评论按 `/blog/<slug>` 存储，改 slug 会丢失对应评论。

## 运行时与工具

- 包管理器用 **pnpm**（`pnpm-lock.yaml`、`pnpm-workspace.yaml` 中的 `allowBuilds: esbuild, sharp`）。不要用 npm 或 yarn。仓库没有锁定 Node 和 pnpm 版本，本机当前是 Node 26、pnpm 12。
- 唯一的 CI 是 `.github/workflows/codeberg-mirror.yml`：把 GitHub 仓库镜像到 Codeberg，不做构建也不做部署。站点部署在 Cloudflare Pages（见 `astro.config.ts` 中 `build.format` 的注释），部署配置不在仓库里。
- 提交信息用中文。可以带 `feat:` 前缀，也可以直接写一句描述；正文用 `-` 列出要点。

## 测试与 QA

- **没有测试框架**，也没有 lint 或 formatter 配置。
- 唯一的质量门是 `pnpm check`。它同时校验 TS 类型和文章 frontmatter，`pnpm build` 会先跑它。
- 改完文章或样式后：`pnpm build` 要 0 errors，再用 `pnpm dev` 或 `pnpm preview` 在浏览器里查看页面，亮色和暗色都要看，图表尤其要看。
- 新增或修改图表后要实际渲染截图检查，亮色和暗色都要看。
