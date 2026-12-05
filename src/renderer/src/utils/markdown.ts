import type { DocNode, Mark } from '../../../shared/exportBuilders'

function parseInline(text: string): DocNode[] {
  const nodes: DocNode[] = []
  let rest = text
  const tokenRe =
    /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\([^)]+\))/

  while (rest.length > 0) {
    const m = tokenRe.exec(rest)
    if (!m) {
      nodes.push({ type: 'text', text: rest })
      break
    }
    if (m.index > 0) {
      nodes.push({ type: 'text', text: rest.slice(0, m.index) })
    }
    const tok = m[0]
    let inner = tok
    const marks: Mark[] = []

    if (
      (tok.startsWith('**') && tok.endsWith('**')) ||
      (tok.startsWith('__') && tok.endsWith('__'))
    ) {
      inner = tok.slice(2, -2)
      marks.push({ type: 'bold' })
    } else if (tok.startsWith('~~') && tok.endsWith('~~')) {
      inner = tok.slice(2, -2)
      marks.push({ type: 'strike' })
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      inner = tok.slice(1, -1)
      marks.push({ type: 'code' })
    } else if (
      (tok.startsWith('*') && tok.endsWith('*')) ||
      (tok.startsWith('_') && tok.endsWith('_'))
    ) {
      inner = tok.slice(1, -1)
      marks.push({ type: 'italic' })
    } else if (tok.startsWith('[')) {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (lm) {
        inner = lm[1]
        marks.push({ type: 'link', attrs: { href: lm[2] } })
      }
    }

    if (marks.length > 0) {
      nodes.push({ type: 'text', text: inner, marks })
    } else {
      nodes.push({ type: 'text', text: tok })
    }
    rest = rest.slice(m.index + tok.length)
  }

  return nodes
}

export function markdownToTipTap(md: string): DocNode {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const content: DocNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (!line.trim()) {
      i++
      continue
    }

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing ```
      content.push({
        type: 'codeBlock',
        content: codeLines.length ? [{ type: 'text', text: codeLines.join('\n') }] : []
      })
      continue
    }

    // Horizontal rule / scene break
    if (/^\s*(\*\s*\*\s*\*|-\s*-\s*-|_\s*_\s*_)\s*$/.test(line)) {
      content.push({ type: 'horizontalRule' })
      i++
      continue
    }

    // Heading (#, ##, ###)
    const hm = line.match(/^(#{1,6})\s+(.*)$/)
    if (hm) {
      const level = Math.min(3, hm[1].length)
      content.push({
        type: 'heading',
        attrs: { level },
        content: parseInline(hm[2].trim())
      })
      i++
      continue
    }

    // Standalone image ![alt](src)
    const im = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (im) {
      content.push({
        type: 'image',
        attrs: {
          src: im[2].trim(),
          alt: im[1].trim(),
          caption: '',
          width: 'medium',
          align: 'center'
        }
      })
      i++
      continue
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      const inner = markdownToTipTap(quoteLines.join('\n')).content ?? []
      content.push({
        type: 'blockquote',
        content: inner.length ? inner : [{ type: 'paragraph', content: [] }]
      })
      continue
    }

    // Bullet list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: DocNode[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*[-*+]\s+/, '')
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInline(text) }]
        })
        i++
      }
      content.push({ type: 'bulletList', content: items })
      continue
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const startMatch = line.match(/^\s*(\d+)[.)]\s+/)
      const start = startMatch ? Number(startMatch[1]) : 1
      const items: DocNode[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+[.)]\s+/, '')
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInline(text) }]
        })
        i++
      }
      content.push({ type: 'orderedList', attrs: { start }, content: items })
      continue
    }

    // Paragraph (collect consecutive non-empty plain lines)
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !lines[i].trimStart().startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*(\*\s*\*\s*\*|-\s*-\s*-|_\s*_\s*_)\s*$/.test(lines[i]) &&
      !/^!\[([^\]]*)\]\(([^)]+)\)$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i])
      i++
    }
    content.push({
      type: 'paragraph',
      content: parseInline(paraLines.join(' '))
    })
  }

  return {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }]
  }
}
