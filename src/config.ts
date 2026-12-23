export const site = {
  title: '不理之山',
  subtitle: '网络、系统与开发实践',
  description: '个人笔记与知识库，记录 AI、开发、网络与系统相关的实践。',
  author: '不理之山',
  url: 'https://notes.laplacesc.com',
  startYear: 2026,
}

// Waline 服务端地址，留空则不显示评论
export const walineServer = 'https://waline.laplacesc.com'

// Umami 统计，websiteId 留空则不加载；自建服务改 script 地址
export const umami = {
  websiteId: 'a7afd32a-8b66-479e-88d7-ef53a45506d8',
  script: 'https://cloud.umami.is/script.js',
}

export const footerLinks = [
  { name: 'RSS', url: '/rss.xml' },
  { name: 'GitHub', url: 'https://github.com/laplacesc/notes' },
]

export const color = {
  light: {
    primary: 'oklch(25% 0.005 298)', // 标题、悬停
    secondary: 'oklch(40% 0.005 298)', // 正文
    background: 'oklch(96% 0.005 298)',
    highlight: 'oklch(0.93 0.195089 103.2532 / 0.5)', // 导航、选中文字
  },
  dark: {
    primary: 'oklch(92% 0.005 298)',
    secondary: 'oklch(77% 0.005 298)',
    background: 'oklch(22% 0.005 298)',
    highlight: 'oklch(0.93 0.195089 103.2532 / 0.2)',
  },
}
