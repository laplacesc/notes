import { visit } from 'unist-util-visit'

// 独占一段的图片转为 figure，alt 作为图注
export function rehypeFigure() {
  return (tree) => {
    visit(tree, { tagName: 'p' }, (node) => {
      const [img] = node.children
      if (node.children.length !== 1 || img.tagName !== 'img' || !img.properties.alt) {
        return
      }

      node.tagName = 'figure'
      node.children.push({
        type: 'element',
        tagName: 'figcaption',
        properties: {},
        children: [{ type: 'text', value: img.properties.alt }],
      })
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
