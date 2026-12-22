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
