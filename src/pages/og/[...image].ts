import { OGImageRoute } from 'astro-og-canvas'
import { getDescription, getPosts } from '@/utils'

const posts = await getPosts()

export const { getStaticPaths, GET } = await OGImageRoute({
  pages: Object.fromEntries(posts.map(post => [
    post.id,
    { title: post.data.title, description: getDescription(post, 70, true) },
  ])),
  getImageOptions: (_path, page) => ({
    title: page.title,
    description: page.description,
    logo: { path: './public/logo.png', size: [250] },
    border: { color: [242, 241, 245], width: 20 },
    font: {
      title: { families: ['Noto Sans SC'], weight: 'Bold', color: [34, 33, 36], lineHeight: 1.5 },
      description: { families: ['Noto Sans SC'], color: [72, 71, 74], lineHeight: 1.5 },
    },
    // 只在构建期使用，不放 public/，避免随站点发布
    fonts: ['./src/assets/og/NotoSansSC-Bold.otf', './src/assets/og/NotoSansSC-Regular.otf'],
    bgGradient: [[242, 241, 245]],
  }),
})
