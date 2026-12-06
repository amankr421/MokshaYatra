import React from 'react'
import { useSiteContent } from '../../context/SiteContentContext'
import { BASE_GALLERY, mergeCards } from '../../utils/siteContentDefaults'
import GalleryCarousel from '../common/GalleryCarousel'

export default function Gallery() {
  const { records } = useSiteContent()
  const photos = mergeCards(BASE_GALLERY, records, 'gallery').filter((photo) => !photo.hidden)
  return photos.length > 0 && <GalleryCarousel key={photos.map(({ id }) => id).join('|')} photos={photos} />
}
