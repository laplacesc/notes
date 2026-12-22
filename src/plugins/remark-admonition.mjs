import { visit } from 'unist-util-visit'

// 提示块：`> [!TIP]` 或 `> [!TIP/标题]`
export function remarkAdmonition() {
  return (tree) => {
    visit(tree, 'blockquote', (node) => {
      const text = node.children[0]?.children?.[0]
      const match = text?.type === 'text'
        && text.value.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)(?:\/([^\]\n]+))?\]\s*/i)
      if (!match) {
        return
      }

      const [marker, type, title] = match
      text.value = text.value.slice(marker.length)
      // 标记独占一段（后面紧跟列表等）时，去掉剩下的空段落
      if (!text.value && node.children[0].children.length === 1) {
        node.children.shift()
      }

      node.data = { hProperties: { className: [`admonition-${type.toLowerCase()}`] } }
      node.children.unshift({
        type: 'paragraph',
        data: { hName: 'span', hProperties: { className: ['admonition-title'] } },
        children: [{ type: 'text', value: title ?? type.toUpperCase() }],
      })
    })
  }
}
