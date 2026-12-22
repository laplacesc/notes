import type { CollectionEntry } from 'astro:content'
import { getCollection } from 'astro:content'
import MarkdownIt from 'markdown-it'

export type Post = CollectionEntry<'blog'>

// 按发布时间倒序；草稿只在开发模式可见
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', ({ data }) => import.meta.env.DEV || !data.draft)
  return posts.sort((a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf())
}

// 按文章数从多到少
export function getTags(posts: Post[]): string[] {
  const counts = new Map<string, number>()
  for (const tag of posts.flatMap(post => post.data.tags)) {
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([tag]) => tag)
}

const markdown = new MarkdownIt()

// 优先用 frontmatter 的 description，没有则截取正文；truncate 时 description 也按 length 截断
export function getDescription({ data, body = '' }: Post, length = 120, truncate = false): string {
  if (data.description && !truncate) {
    return data.description
  }

  const text = (data.description ?? markdown.render(body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^\s*#{1,6}\s+\S.*$/gm, '')
    .replace(/^\s*::.*$/gm, '')
    .replace(/^(\s*>\s*)\[!.*\]$/gm, '$1')))
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/([。？！："」』])\s+/g, '$1')
    .trim()

  return text.length > length
    ? `${text.slice(0, length).trim().replace(/\p{P}+$/u, '')}...`
    : text
}

// build.format 为 'file' 时，构建期的 pathname 带 .html，线上地址不带
export function getPagePath(url: URL): string {
  return url.pathname.replace(/(?:index)?\.html$/, '')
}
