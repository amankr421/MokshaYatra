import { destinationPath, packagePath, mapsDirections, mapLabel } from './catalog'

export function tourismAnswer(query, { destinations, packages, customTour }) {
  const q = query.toLowerCase()
  const hasTourIntent = /touris|sightsee|itinerar|monaster|best places|places to visit|visit in|private tour|airport|tour package|travel package|elderly|destinations|घूम|मठ|पर्यटन|टूर|ghum|ghoom/.test(q)
  if (!hasTourIntent && /pind\s*daan|shraddh|silver|gold|platinum|पिंड\s*दान/.test(q)) return null
  const place = destinations.find((item) => [item.title, ...item.aliases].some((name) => name.length > 4 && q.includes(name.toLowerCase())))
  if (place) {
    const rail = /station|junction|train|rail|रेल/.test(q)
    const airport = /airport|हवाई/.test(q)
    const external = rail || airport || /how far|distance|kitna dur|कितनी दूर/.test(q)
    return {
      content: external
        ? ((rail ? place.transport?.rail : airport ? place.transport?.airport : '') || 'Check current road distance and driving time in Maps for the exact pickup point.')
        : `${place.summary} ${place.hours || 'Check opening and access details before visiting.'}`,
      links: [
        { to: destinationPath(place.id), label: place.title },
        ...(external ? [{ to: mapsDirections(mapLabel(place), rail ? 'Gaya Junction, Bihar' : airport ? 'Gaya Airport, Bihar' : ''), label: 'Road directions' }] : []),
      ],
    }
  }
  if (!hasTourIntent || !destinations.length) return null
  if (/elderly|senior|wheelchair|mobility|बुजुर्ग/.test(q)) {
    return {
      content: 'For a gentler visit, ask about gate access and choose a single site with breaks. Avoid hill climbs if stairs are difficult. The destination pages list known access constraints and directions.',
      links: [{ to: '/destinations?location=Bodh%20Gaya', label: 'Check visitor information' }],
    }
  }
  const packageId = /custom|private|three\s*days?|3[ -]*day/.test(q) ? 'customized-private-tour'
    : /two\s*days?|2[ -]*day|both|दो दिन/.test(q) ? 'gaya-bodh-gaya-complete-tour'
      : /bodh|buddhist|monaster|meditat/.test(q) ? 'bodh-gaya-explorer' : 'gaya-ji-darshan'
  const tour = packageId === 'customized-private-tour' ? customTour : packages.find((item) => item.id === packageId)
  const places = destinations.filter((item) => /bodh|buddhist|monaster/.test(q) ? item.area === 'Bodh Gaya' : item.area === 'Gaya Ji')
    .filter((item) => /monaster/.test(q) ? item.category === 'Monasteries' : item.featured)
  if (tour && /package|tour|itinerar|days?|custom|घूम|टूर/.test(q)) {
    return {
      content: `${tour.title} · ${tour.duration}. ${tour.summary} Review the itinerary and request an itemized quote for your date.`,
      links: [{ to: packagePath(tour.id), label: tour.title }],
    }
  }
  return {
    content: places.length ? `Start with ${places.slice(0, 3).map((item) => item.title).join(', ')}. Allow time for queues and check each site’s access before deciding on the route.` : 'Explore the destination directory and filter by location or attraction type.',
    links: [{ to: '/destinations', label: 'Explore destinations' }, ...places.slice(0, 3).map((item) => ({
      to: destinationPath(item.id), label: item.title,
    }))],
  }
}
