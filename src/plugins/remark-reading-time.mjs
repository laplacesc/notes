import { toString } from 'mdast-util-to-string'
import getReadingTime from 'reading-time'

export function remarkReadingTime() {
  return (tree, { data }) => {
    data.astro.frontmatter.minutes = Math.max(1, Math.round(getReadingTime(toString(tree)).minutes))
  }
}
