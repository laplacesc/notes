import { createMarkdownProcessor } from '@astrojs/markdown-remark'
import { Feed } from 'feed'
import remarkDirective from 'remark-directive'
import remarkMath from 'remark-math'
import { site } from '@/config'
import { remarkAdmonition } from '@/plugins/remark-admonition.mjs'
import { remarkDirectives } from '@/plugins/remark-directives.mjs'
import { getDescription, getPosts } from '@/utils'

export async function createFeed(format: 'rss' | 'atom'): Promise<Feed> {
  // 阅读器不执行脚本，嵌入内容和 Mermaid 图换成普通链接，公式以 LaTeX 源码显示
  const markdown = await createMarkdownProcessor({
    syntaxHighlight: false,
    remarkPlugins: [remarkDirective, remarkMath, [remarkDirectives, { embeds: false }], remarkAdmonition],
  })
  const author = { name: site.author, link: site.url }
  const feed = new Feed({
    title: site.title,
    description: site.description,
    id: `${site.url}/`,
    link: `${site.url}/`,
    language: 'zh-CN',
    stylesheet: `/feeds/${format}-style.xsl`,
    feedLinks: { rss: `${site.url}/rss.xml`, atom: `${site.url}/atom.xml` },
    author,
  })

  for (const post of (await getPosts()).slice(0, 25)) {
    const { title, tags, publishDate, updatedDate } = post.data
    const link = `${site.url}/blog/${post.id}`
    feed.addItem({
      title,
      id: link,
      link,
      description: getDescription(post, 70),
      // 阅读器里没有站点上下文，站内链接和图片改成绝对地址
      content: (await markdown.render(post.body ?? '')).code
        .replace(/<pre[^>]*><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g, (_, code: string) =>
          `<p><a href="${link}">查看原文图表：${code.match(/accTitle: (.+)/)?.[1] ?? title}</a></p>`)
        .replace(/(<(?:a|img) [^>]*?(?:href|src)=")\/(?!\/)/g, `$1${site.url}/`),
      author: [author],
      category: tags.map(tag => ({ name: tag, term: tag })),
      published: publishDate,
      date: updatedDate ?? publishDate,
    })
  }

  return feed
}
