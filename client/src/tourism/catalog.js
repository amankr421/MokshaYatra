import { useEffect, useState } from 'react'
import destinations from '../../../shared/tourism/destinations.json'
import packages from '../../../shared/tourism/packages.json'
import api from '../services/api'

const published = destinations.filter((item) => item.published && item.photos.length)
const ids = new Set(published.map((item) => item.id))
const seed = { destinations: published, packages: packages.filter((item) => item.enabled && ids.has(item.image))
  .map(({ priceApproved, pricePaise, ...item }) => ({ ...item, pricePaise: priceApproved ? pricePaise : null })),
  customTour: packages.find((item) => item.quoteOnly) }
let latest = seed
let fetchedAt = 0
let pending

export function useTourismCatalog(enabled = true, fresh = false) {
  const [data, setData] = useState(latest)
  useEffect(() => {
    if (!enabled) return
    if (fresh) {
      const controller = new AbortController()
      api.get('/api/tourism/catalog?fresh=1', { signal: controller.signal }).then(({ data }) => {
        if (!controller.signal.aborted) setData(data)
      }).catch(() => {})
      return () => controller.abort()
    }
    if (Date.now() - fetchedAt < 60_000) { setData(latest); return }
    pending ||= api.get('/api/tourism/catalog').then(({ data }) => {
      latest = data
      fetchedAt = Date.now()
      return data
    }).finally(() => { pending = null })
    let active = true
    pending.then((data) => { if (active) setData(data) }).catch(() => {})
    return () => { active = false }
  }, [enabled, fresh])
  return data
}

export const categories = ['Hindu Temples', 'Buddhist Temples', 'Monasteries', 'Hills and Mountains', 'Historical Attractions', 'Museums', 'Parks and Sacred Water Bodies', 'Sacred Rivers and Ghats']
export const areas = ['Gaya Ji', 'Bodh Gaya']
export const tourStatuses = {
  received: 'Enquiry received', under_review: 'Under review', quoted: 'Quotation sent',
  accepted: 'Quotation accepted', declined: 'Quotation declined', payment_pending: 'Payment pending',
  payment_verification: 'Payment verification', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled',
}

const normalize = (value) => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\d]+/gu, ' ').trim()

export function findDestinations(items, query) {
  const normalized = normalize(query)
  if (!normalized) return items
  const words = normalized.split(' ')
  return items.map((item) => {
    const names = normalize([item.title, ...item.aliases].join(' '))
    const searchable = normalize([names, item.area, item.category, item.address, item.summary].join(' '))
    const title = normalize(item.title)
    const score = title === normalized ? 80 : names.includes(normalized) ? 40
      : words.every((word) => searchable.includes(word)) ? 20 + words.filter((word) => names.includes(word)).length : 0
    return { item, score }
  }).filter(({ score }) => score).sort((a, b) => b.score - a.score).map(({ item }) => item)
}

export const destinationPath = (id) => '/destinations/' + id
export const packagePath = (id) => '/travel-packages/' + id
export const mapsSearch = (query) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query)
export const mapsDirections = (query, origin) => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query) +
  (origin ? '&origin=' + encodeURIComponent(origin) + '&travelmode=driving' : '')
export const mapLabel = (item) => item.coordinates?.join(',') || `${item.title}, ${item.address}`
