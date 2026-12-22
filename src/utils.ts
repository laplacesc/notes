import type { CollectionEntry } from 'astro:content'
import { getCollection } from 'astro:content'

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

// 每个汉字和每个西文单词各算一个词，每分钟 200 词
export function getMinutes(body = ''): number {
  const words = body.match(/\p{Script=Han}|[\p{Script=Latin}\d]+/gu)?.length ?? 0
  return Math.max(1, Math.round(words / 200))
}

// build.format 为 'file' 时，构建期的 pathname 带 .html，线上地址不带
export function getPagePath(url: URL): string {
  return url.pathname.replace(/(?:index)?\.html$/, '')
}
