export const PACKAGE_DETAILS = [
  {
    key: 'Silver',
    features: [
      { icon: 'fa-bed', label: 'Comfortable Accommodation' },
      { icon: 'fa-user', label: 'Basic Panda Ji Assistance' },
      { icon: 'fa-car', label: 'Local Transport' },
    ],
  },
  {
    key: 'Gold',
    features: [
      { icon: 'fa-bed', label: 'Premium Accommodation' },
      { icon: 'fa-user', label: 'Experienced Panda Ji' },
      { icon: 'fa-car', label: 'AC Transport' },
      { icon: 'fa-utensils', label: 'Satvik Meals' },
    ],
    featured: true,
  },
  {
    key: 'Platinum',
    features: [
      { icon: 'fa-hotel', label: 'Luxury Accommodation' },
      { icon: 'fa-user-tie', label: 'Senior Panda Ji' },
      { icon: 'fa-car-alt', label: 'Premium AC Transport' },
      { icon: 'fa-utensils', label: 'All Meals Included' },
      { icon: 'fa-concierge-bell', label: 'Complete Ritual Management' },
    ],
  },
]

const tourism = 'https://tourism.bihar.gov.in/en/destinations/gaya'
const assets = '/assets/images/'
const hotels = {
  supreme: {
    imageKey: 'hotel-supreme.jpg',
    name: 'The Supreme Hotel and Banquet', area: 'Gaya city', address: 'Police Line Road, Gaya, Bihar 823001',
    url: 'https://www.hotels.com/ho3796674528/', photo: 'https://images.trvl-media.com/lodging/119000000/118620000/118614900/118614829/47f483a4.jpg?impolicy=resizecrop&ra=fit&rw=598',
    credit: 'Hotels.com property gallery',
  },
  maya: {
    imageKey: 'hotel-maya.jpg',
    name: 'Maya Heritage', area: 'Bodh Gaya', address: 'Near Indian Bank, opposite Thai Temple, Bodh Gaya, Bihar 824231',
    url: 'https://hotelmayaheritage.com/gallery.html', photo: 'https://hotelmayaheritage.com/img/gallery/h_1.jpg',
  },
  bodhi: {
    imageKey: 'hotel-bodhi-palace.jpg',
    name: 'The Bodhi Palace Resort', area: 'Gaya–Bodh Gaya road', address: 'Gaya–Dobhi Road, near Gaya International Airport, Bihar 823004',
    url: 'https://thebodhipalace.com/gallery/', photo: 'https://thebodhipalace.com/wp-content/uploads/2024/01/room.png',
  },
  hyatt: {
    imageKey: 'hotel-hyatt.jpg',
    name: 'Hyatt Place Bodh Gaya', area: 'Bodh Gaya', address: 'Katorwa Road, Bodh Gaya, Bihar 824231',
    url: 'https://www.hyatt.com/hyatt-place/en-US/gayzb-hyatt-place-bodh-gaya/gallery',
    photo: 'https://images.trvl-media.com/lodging/100000000/99490000/99482300/99482254/f53242a5.jpg?impolicy=resizecrop&ra=fit&rw=598',
    photoSource: 'https://www.expedia.com/Gaya-Hotels-Hyatt-Place-Bodh-Gaya.h99482254.Hotel-Information',
    credit: 'Expedia property gallery',
  },
  marasa: {
    imageKey: 'hotel-marasa.jpg',
    name: 'Marasa Sarovar Premiere, Bodhgaya', area: 'Bodh Gaya', address: '7, Newtapur, behind Block Office, Bodh Gaya, Bihar 824231',
    url: 'https://www.marasaindia.com/marasa-sarovar-hotel-in-bodhgaya/gallery.html',
    photo: 'https://assets.simplotel.com/simplotel/image/upload/x_0%2Cy_263%2Cw_4608%2Ch_2594%2Cr_0%2Cc_crop%2Cq_80%2Cfl_progressive/w_900%2Cf_auto%2Cc_fit/marasa-bodhgaya/Facade_Marasa_Bodhgaya_Hotels_in_Bodhgaya_rnn37r',
  },
}

const hotelOrder = {
  Silver: ['supreme', 'maya', 'bodhi'],
  Gold: ['maya', 'bodhi', 'hyatt', 'supreme'],
  Platinum: ['marasa', 'hyatt', 'bodhi'],
}
export function hotelOptions(packageType) {
  return (hotelOrder[packageType] || hotelOrder.Silver).map((id) => hotels[id])
}
export function findHotel(name) {
  return Object.values(hotels).find((hotel) => hotel.name.toLowerCase() === name?.trim().toLowerCase())
}

const cabOptionsByPackage = {
  Silver: ['Local AC hatchback', 'AC sedan', 'AC MPV / SUV', 'Two cabs for a larger group'],
  Gold: ['AC sedan', 'AC MPV / SUV', 'AC traveller van', 'Two AC cabs'],
  Platinum: ['Premium AC sedan', 'Premium AC MPV / SUV', 'Premium AC traveller van', 'Two premium cabs'],
}
export function cabOptions(packageType, peopleCount) {
  const options = cabOptionsByPackage[packageType] || cabOptionsByPackage.Silver
  const first = peopleCount > 6 ? 2 : peopleCount > 4 ? options.findIndex((option) => option.includes('MPV')) : 0
  return [...options.slice(first), ...options.slice(0, first)]
}
export const TRANSPORT_GUIDE = 'https://pinddaangaya.bihar.gov.in/how-to-reach'
export const CAB_EXAMPLE = {
  imageKey: 'cab-example.jpg',
  photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Toyota_Innova_Crysta.jpg/960px-Toyota_Innova_Crysta.jpg',
  url: 'https://commons.wikimedia.org/wiki/File:Toyota_Innova_Crysta.jpg',
  license: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

export const PLACES_TO_VISIT = [
  { name: 'Vishnupad Temple', area: 'Gaya', photo: assets + 'temple.jpeg', url: tourism + '/vishnupad-temple', description: 'A riverside shrine associated with Pind Daan and visits to the Falgu ghats.' },
  { name: 'Mangla Gauri Mandir', imageKey: 'mangla-gauri-guide.jpg', area: 'Gaya', photo: 'https://tourism.bihar.gov.in/content/dam/bihar-tourism-aem/destination-detail/mangala-gauri/Photo%20gallery%20%20(1).jpg', url: tourism + '/mangala-gauri', credit: 'Bihar Tourism', description: 'A hilltop Shakti Peetha. Ask the coordinator about stairs and drop-off access.' },
  { name: 'Sita Kund', area: 'Gaya', photo: assets + 'sitakund.jpeg', url: tourism, description: 'A sacred stop across the Falgu River from the Vishnupad area.' },
  { name: 'Mahabodhi Temple', area: 'Bodh Gaya', photo: assets + 'mahabodhi.png', url: tourism + '/mahabodhi-temple', description: 'The temple complex commemorates the Buddha’s enlightenment under the Bodhi Tree.' },
  { name: 'Great Buddha Statue', area: 'Bodh Gaya', photo: assets + 'great-buddha-bodh-gaya.jpg', url: 'https://tourism.bihar.gov.in/en/circuits/buddhist-circuit', description: 'An outdoor statue of the seated Buddha, a short drive from the Mahabodhi Temple area.', photoSource: 'https://commons.wikimedia.org/wiki/File:Great_Buddha_statue_at_Bodh_Gaya_(4),_Bihar,_India.jpg', credit: 'K. Venkataramana (CC0)' },
]

export const DEFAULT_PICKUP = 'Gaya Junction railway station'
export const TRAVEL_GUIDE_IMAGES = [...Object.values(hotels), ...PLACES_TO_VISIT, { ...CAB_EXAMPLE, name: 'Cab example' }]
  .filter(({ imageKey }) => imageKey)
  .map(({ imageKey, name, photo }) => [imageKey, name, photo])

export const PICKUP_OPTIONS = [DEFAULT_PICKUP, 'Gaya International Airport arrivals', 'Hotel reception', 'Vishnupad Temple area, Chand Chaura']
export const RITUAL_POINTS = ['Vishnupad Temple entrance', 'Falgu River ghat near Vishnupad', 'Akshayavat meeting area', 'Sita Kund entrance']
export const TRAVEL_NOTES = [
  'Keep your booking reference and identity document ready. Share your train or flight arrival details with the coordinator.',
  'Tell the coordinator about mobility needs, luggage and any dietary requirements before travel.',
  'Confirm the ritual sequence, samagri and timing with Panda Ji before your arrival.',
  'Confirm your departure transfer with the coordinator when you arrive.',
]

export function dayPlanOptions(packageType) {
  const arrival = [
    'Meet the coordinator on arrival and check in. Visit Vishnupad Temple if the timing allows.',
    'Meet at the pickup point, drop your bags and visit Mangla Gauri Mandir and Sita Kund as time allows.',
    'Check in and rest after arrival. Meet Panda Ji for a briefing and confirm the ritual meeting point.',
    'Check in, then visit Mahabodhi Temple and the Great Buddha Statue in Bodh Gaya if arrival is early.',
  ]
  const ritual = [
    'Meet Panda Ji for Pind Daan at the agreed time. Visit Mangla Gauri Mandir if time allows, then arrange departure.',
    'Complete Pind Daan with Panda Ji, then visit Mahabodhi Temple and the Great Buddha Statue before departure if time permits.',
    'Follow Panda Ji’s ritual schedule. Keep the rest of the day flexible for the Falgu area and departure.',
    'Complete Pind Daan, rest at the hotel and take the confirmed railway station or airport transfer.',
  ]
  const first = packageType === 'Platinum' ? 3 : packageType === 'Gold' ? 1 : 0
  return {
    dayOne: [arrival[first], ...arrival.filter((_, index) => index !== first)],
    dayTwo: packageType === 'Silver' ? ritual : [ritual[1], ritual[0], ritual[2], ritual[3]],
  }
}
