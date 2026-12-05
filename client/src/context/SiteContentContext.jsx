import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { fetchSiteContent } from '../services/api'

const SiteContent = createContext({ records: [], loaded: true, heroVideo: '', imageFor: (src) => src })
export const cssImage = (src) => `url(${JSON.stringify(src)})`

export function SiteContentProvider({ children }) {
  const [records, setRecords] = useState([])
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetchSiteContent(controller.signal).then((data) => {
      if (!controller.signal.aborted && Array.isArray(data?.data)) setRecords(data.data)
    }).catch(() => {}).finally(() => {
      if (!controller.signal.aborted) setLoaded(true)
    })
    return () => controller.abort()
  }, [])
  const content = useMemo(() => {
    const images = new Map(records.filter(({ kind }) => kind === 'image').map(({ id, image }) => [id, image]))
    function imageFor(src, key) {
      const filename = src?.startsWith('/assets/images/') ? decodeURIComponent(src.slice('/assets/images/'.length)) : undefined
      return images.get(key) || images.get(filename) || src
    }
    const heroVideo = records.find(({ id, kind }) => kind === 'video' && id === 'hero')?.video || ''
    return { records, loaded, heroVideo, imageFor }
  }, [records, loaded])
  useEffect(() => {
    const icon = document.querySelector('link[rel="icon"]')
    const url = content.imageFor('/assets/images/navbarlogo.png')
    if (icon && url !== icon.getAttribute('href')) icon.setAttribute('href', url)
  }, [content])
  return <SiteContent.Provider value={content}>{children}</SiteContent.Provider>
}

export function useSiteContent() { return useContext(SiteContent) }
