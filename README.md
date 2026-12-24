# 不理之山 _(notes)_

<p align="center"><img src="public/logo.svg" alt="不理之山 logo" width="160"></p>

[![standard-readme compliant](https://img.shields.io/badge/readme%20style-standard-brightgreen.svg)](https://github.com/RichardLitt/standard-readme)

Personal notes and knowledge base on AI, development, networking and systems

English | [简体中文](README.zh.md)

Hands-on notes written in Markdown (in Chinese) and built with [Astro](https://astro.build/) and the [Retypeset](https://github.com/radishzzz/astro-theme-retypeset) theme. The npm package is named `laplacesc-notes`, not `notes`.

- Site: <https://notes.laplacesc.com>

## Install

```bash
pnpm install
```

## Usage

```bash
pnpm dev       # development preview
pnpm build     # build the static site into dist/
```

## Writing

Posts live in `src/content/blog/<slug>.md` and are served at `/blog/<slug>`. See [AGENTS.md](AGENTS.md) for the writing conventions, including frontmatter, callouts and diagrams.

## Maintainers

[@laplacesc](https://github.com/laplacesc)

## Thanks

- [Astro](https://astro.build/)
- [Retypeset](https://github.com/radishzzz/astro-theme-retypeset)

## Contributing

Ask questions and report problems in [GitHub Issues](https://github.com/laplacesc/notes/issues). Pull requests are accepted.

## License

[MIT](LICENSE) © laplacesc, radishzz (astro-theme-retypeset)
