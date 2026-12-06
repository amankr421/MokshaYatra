import { useEffect } from 'react'

const origin = 'https://mokshayatra.pages.dev'

export function useTourismSeo({ title, description, path, photo }) {
  useEffect(() => {
    if (!title) return
    const previousTitle = document.title
    document.title = `${title} | MokshaYatra`
    const updates = [
      ['link[rel="canonical"]', 'href', origin + path, { rel: 'canonical' }],
      ['meta[name="description"]', 'content', description, { name: 'description' }],
      ['meta[property="og:title"]', 'content', document.title, { property: 'og:title' }],
      ['meta[property="og:description"]', 'content', description, { property: 'og:description' }],
      ['meta[property="og:url"]', 'content', origin + path, { property: 'og:url' }],
      ['meta[property="og:image"]', 'content', photo ? new URL(photo, origin).href : '', { property: 'og:image' }],
    ].filter(([, , value]) => value)
    const restore = updates.map(([selector, field, value, attributes]) => {
      const found = document.head.querySelector(selector)
      const element = found || document.createElement(selector.startsWith('link') ? 'link' : 'meta')
      const previous = element.getAttribute(field)
      for (const [attribute, setting] of Object.entries(attributes)) element.setAttribute(attribute, setting)
      element.setAttribute(field, value)
      if (!found) document.head.append(element)
      return () => { if (!found) element.remove(); else if (previous !== null) element.setAttribute(field, previous) }
    })
    return () => { document.title = previousTitle; restore.forEach((undo) => undo()) }
  }, [title, description, path, photo])
}
