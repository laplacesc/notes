import type { APIRoute } from 'astro'
import { createMarkdownProcessor } from '@astrojs/markdown-remark'
import rss from '@astrojs/rss'
import { site } from '@/config'
import { remarkAdmonition } from '@/plugins/remark-admonition.mjs'
import { getPosts } from '@/utils'

export const GET: APIRoute = async () => {
  const markdown = await createMarkdownProcessor({
    syntaxHighlight: false,
    remarkPlugins: [remarkAdmonition],
  })

  return rss({
    title: site.title,
    description: site.description,
    site: site.url,
    trailingSlash: false,
    stylesheet: '/feeds/rss-style.xsl',
    items: await Promise.all((await getPosts()).map(async ({ id, body = '', data }) => ({
      title: data.title,
      description: data.description,
      pubDate: data.publishDate,
      categories: data.tags,
      link: `/blog/${id}`,
      // 阅读器里没有站点上下文，站内链接和图片改成绝对地址
      content: (await markdown.render(body)).code
        .replace(/(<(?:a|img) [^>]*?(?:href|src)=")\//g, `$1${site.url}/`),
    }))),
  })
}
