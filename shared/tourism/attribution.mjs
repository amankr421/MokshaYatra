import plannerPhotos from './planner-photo-credits.json' with { type: 'json' }

export function inlineAttribution(photo) {
  return photo.inlineAttribution === true || Boolean(photo.license && !/^(CC BY(?:-SA)?\s|CC0|Public domain)/i.test(photo.license))
}

export function modificationNotice(photo) {
  const resized = photo.src.startsWith('/assets/tourism/') || photo.src.startsWith('/api/tourism/photos/')
  return [photo.modifications || photo.modificationNotice, resized ? 'Display copies may be resized and cropped to fit.' : ''].filter(Boolean).join(' ')
}

export function creditGroups({ destinations, packages, customTour }) {
  const tours = [...packages, ...(customTour ? [customTour] : [])]
  const groups = destinations.map((place) => ({
    id: place.id,
    title: place.title,
    photos: [
      ...place.photos.map((photo, index) => ({ ...photo, uses: index === 0 ? tours.filter((tour) => tour.image === place.id).map((tour) => tour.title) : [] })),
      ...(place.hotels || []).flatMap((hotel) => hotel.photo ? [{ ...hotel.photo, uses: [hotel.name] }] : []),
    ].filter((photo) => photo.author || photo.source || photo.license || photo.licenseUrl || photo.modifications || photo.modificationNotice),
  })).filter((group) => group.photos.length)
  return [...groups, { id: 'trip-planner', title: 'Trip planner vehicle and room photographs', photos: plannerPhotos }]
}
