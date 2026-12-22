import { rehypeHeadingIds, unified } from '@astrojs/markdown-remark'
import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'
import UnoCSS from '@unocss/astro'
import { site } from './src/config'
import { rehypeCodeCopyButton } from './src/plugins/rehype-code-copy-button.mjs'
import { rehypeFigure, rehypeExternalLinks } from './src/plugins/rehype-content.mjs'
import { rehypeHeadingAnchor } from './src/plugins/rehype-heading-anchor.mjs'
import { remarkAdmonition } from './src/plugins/remark-admonition.mjs'

export default defineConfig({
  site: site.url,
  trailingSlash: 'never',
  // 生成 /blog/x.html 而非 /blog/x/index.html，避免 Cloudflare Pages 补斜杠的 308 跳转
  build: { format: 'file' },
  // v7 默认的 'jsx' 会删掉行内元素之间的空格，日期与阅读时长等间距会变窄
  compressHTML: true,
  prefetch: { prefetchAll: true, defaultStrategy: 'viewport' },
  integrations: [UnoCSS({ injectReset: true }), sitemap()],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkAdmonition],
      rehypePlugins: [
        rehypeHeadingIds,
        rehypeHeadingAnchor,
        rehypeFigure,
        rehypeExternalLinks,
        rehypeCodeCopyButton,
      ],
    }),
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
    },
  },
  devToolbar: { enabled: false },
})
