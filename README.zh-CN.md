<p align="center"><img src="public/logo.svg" alt="不理之山 logo" width="160"></p>

# 不理之山

[English](README.md) | 简体中文

个人笔记与知识库，记录 AI、开发、网络与系统相关的实践。使用 Markdown 编写，基于 [Astro](https://astro.build/) 和 [Retypeset](https://github.com/radishzzz/astro-theme-retypeset) 主题 构建。

- 站点：<https://notes.laplacesc.com>

## 本地运行

```bash
pnpm install
pnpm dev       # 开发预览
pnpm build     # 输出静态站点到 dist/
```

## 写作

文章放在 `src/content/blog/<slug>.md`，地址为 `/blog/<slug>`。frontmatter、提示块、图表等写作规范见 [AGENTS.md](AGENTS.md)。
