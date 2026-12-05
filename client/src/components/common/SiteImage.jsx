import React from 'react'
import { useSiteContent } from '../../context/SiteContentContext'

export default function SiteImage({ src, imageKey, ...props }) {
  const { imageFor } = useSiteContent()
  const image = imageFor(src, imageKey)
  return <img {...props} src={image} referrerPolicy="no-referrer"
    onError={image !== src ? (event) => {
      if (event.currentTarget.getAttribute('src') !== src) event.currentTarget.src = src
      else props.onError?.(event)
    } : props.onError} />
}
