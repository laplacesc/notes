import { visit } from 'unist-util-visit'

// mermaid 代码块转为 <pre class="mermaid">，由 MediaEmbed.astro 在浏览器里渲染
export function rehypeMermaid() {
  return (tree) => {
    visit(tree, { tagName: 'pre' }, (node) => {
      const [code] = node.children
      if (code?.properties?.className?.includes('language-mermaid')) {
        node.properties = { className: ['mermaid'] }
        node.children = code.children
      }
    })
  }
}

export function rehypeExternalLinks() {
  return (tree) => {
    visit(tree, { tagName: 'a' }, ({ properties }) => {
      if (/^https?:/.test(properties.href)) {
        properties.target = '_blank'
        properties.rel = ['noopener', 'noreferrer']
      }
    })
  }
}
