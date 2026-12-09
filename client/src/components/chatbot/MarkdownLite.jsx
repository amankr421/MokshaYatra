import React from 'react'

export function safeChatHref(href) {
  if (typeof href !== 'string' || /[\s\\\u0000-\u001f\u007f]/u.test(href)) return null
  if (/^(?:\/(?!\/)|#)/.test(href)) return href
  try {
    const url = new URL(href)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return null
  }
  return null
}

function inline(text, links = true) {
  const pattern = /\[([^\[\]\n]+)\]\(([^\s()]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|(?<!\w)_([^_]+)_(?!\w)/g
  return text.split(pattern).length === 1 ? text : Array.from(text.matchAll(pattern)).reduce(({ parts, end }, match, index, matches) => {
    const [token, label, target, bold, boldAlt, italic, italicAlt] = match
    const href = links && label && safeChatHref(target)
    parts.push(text.slice(end, match.index),
      label ? (href ? <a key={match.index} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">{inline(label, false)}</a> : label)
        : bold || boldAlt ? <strong key={match.index}>{inline(bold || boldAlt, links)}</strong>
          : <em key={match.index}>{italic || italicAlt}</em>)
    end = match.index + token.length
    if (index === matches.length - 1) parts.push(text.slice(end))
    return { parts, end }
  }, { parts: [], end: 0 }).parts
}

const listItem = /^\s*(?:(\d+)[.)]|[-*+])\s+(.+)/
const heading = /^\s{0,3}(#{1,6})\s+(.+)/
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((value) => value.trim())
const tableStart = (line, next = '') => line.includes('|') && next.includes('|') &&
  cells(line).length === cells(next).length && cells(next).every((cell) => /^:?-{3,}:?$/.test(cell))

export default function MarkdownLite({ text }) {
  const lines = text.split(/\r?\n/)
  const blocks = []
  for (let index = 0; index < lines.length;) {
    const key = index
    const line = lines[index]
    index += 1
    if (!line.trim()) continue
    const title = line.match(heading)
    const item = line.match(listItem)
    if (title) {
      const Heading = title[1].length === 1 ? 'h3' : 'h4'
      blocks.push(<Heading key={key}>{inline(title[2])}</Heading>)
    } else if (tableStart(line, lines[index])) {
      const head = cells(line)
      const rows = []
      index += 1
      while (index < lines.length && lines[index].includes('|') && cells(lines[index]).length === head.length) rows.push(cells(lines[index++]))
      blocks.push(<div className="chat-table-scroll" key={key} tabIndex={0} role="region" aria-label="Response table">
        <table><thead><tr>{head.map((cell, col) => <th scope="col" key={col}>{inline(cell)}</th>)}</tr></thead>
          <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, col) => <td key={col}>{inline(cell)}</td>)}</tr>)}</tbody>
        </table>
      </div>)
    } else if (item) {
      const ordered = Boolean(item[1])
      const entries = [item[2]]
      let following
      while ((following = lines[index]?.match(listItem)) && Boolean(following[1]) === ordered) {
        entries.push(following[2])
        index += 1
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={key} start={ordered ? Number(item[1]) : undefined}>
        {entries.map((entry, row) => <li key={row}>{inline(entry)}</li>)}
      </List>)
    } else {
      const paragraph = [line]
      while (lines[index]?.trim() && !heading.test(lines[index]) && !listItem.test(lines[index]) && !tableStart(lines[index], lines[index + 1])) {
        paragraph.push(lines[index++])
      }
      blocks.push(<p key={key}>{inline(paragraph.join('\n'))}</p>)
    }
  }
  return blocks
}
