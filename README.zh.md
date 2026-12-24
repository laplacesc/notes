# 不理之山 _(notes)_

<p align="center"><img src="public/logo.svg" alt="不理之山 logo" width="160"></p>

[![standard-readme compliant](https://img.shields.io/badge/readme%20style-standard-brightgreen.svg)](https://github.com/RichardLitt/standard-readme)

个人笔记与知识库，记录 AI、开发、网络与系统相关的实践

[English](README.md) | 简体中文

使用 Markdown 编写，基于 [Astro](https://astro.build/) 和 [Retypeset](https://github.com/radishzzz/astro-theme-retypeset) 主题构建。npm 包名为 `laplacesc-notes`，而不是 `notes`。

- 站点：<https://notes.laplacesc.com>

## 安装

```bash
pnpm install
```

## 使用

```bash
pnpm dev       # 开发预览
pnpm build     # 输出静态站点到 dist/
```

## 写作

文章放在 `src/content/blog/<slug>.md`，地址为 `/blog/<slug>`。frontmatter、提示块、图表等写作规范见 [AGENTS.md](AGENTS.md)。

## 维护者

[@laplacesc](https://github.com/laplacesc)

## 致谢

- [Astro](https://astro.build/)
- [Retypeset](https://github.com/radishzzz/astro-theme-retypeset)

## 贡献

问题和建议请提交到 [GitHub Issues](https://github.com/laplacesc/notes/issues)。欢迎提交 PR。

## 许可证

[MIT](LICENSE) © laplacesc, radishzz (astro-theme-retypeset)
