import { TRAVEL_GUIDE_IMAGES } from './travelGuide'

export const assetImage = (file) => '/assets/images/' + encodeURIComponent(file)
export const DEFAULT_HERO_VIDEO = '/assets/videos/gaya-hero.mp4'

export const BASE_VISITORS = [
  ['ambani', 'b.webp', 'Mukesh Ambani', 'Vishnupad Temple', 'Visited Gaya Ji with his son Anant for Pind Daan during Pitru Paksha.', 'https://www.youtube.com/watch?v=63D86rled1k'],
  ['murmu', 'a.jpg', 'President Droupadi Murmu', 'Vishnupad Temple', 'Offered Pind Daan for her ancestors at Vishnupad Temple in September 2025.', 'https://newsonair.gov.in/president-droupadi-murmu-to-be-on-visit-to-bihar-today/'],
  ['modi', 'g.jpg', 'Prime Minister Narendra Modi', 'Bodh Gaya · File image', 'Visited Mahabodhi Temple in September 2015 and addressed a gathering of Buddhist and Hindu leaders.', 'https://www.pmindia.gov.in/en/news_updates/text-of-pms-address-at-mahabodhi-temple-in-bodh-gaya/'],
  ['murmu-darshan', 'a.jpg', 'President Droupadi Murmu', 'Pitru Paksha', 'A closer look at the same September 2025 visit to Vishnupad Temple.', 'https://www.presidentofindia.gov.in/press_releases/president-india-visit-gaya-bihar-tomorrow'],
  ['dignitaries', 'e.jpg', 'Foreign Dignitaries', 'From the visit archive', 'Gaya Ji and Bodh Gaya welcome international visitors and pilgrims.'],
  ['priest', 'f.jpg', 'Chief Priest of Vishnupad Temple', 'Vishnupad Temple', 'Panda Ji guides visiting families through ancestral rites and offerings.'],
  ['shastri', 'h.jpg', 'Shri Dhirendra Krishna Shastri', 'Bageshwar Dham', 'An announcement for a Pitru Paksha programme in Gaya Ji.'],
  ['bageshwar', 'i.jpg', 'Bageshwar Baba', 'Bodh Gaya · File images', 'Dhirendra Krishna Shastri visited Gaya for Pind Daan and led a recitation for devotees.', 'https://www.news4nation.com/news/baba-bageshwar-recited-bhagwat-geeta-in-gaya-ji-the-city-of-salvation-and-knowledge-thousands-of-devotees-came-to-listen-694502'],
  ['guest', 'k.avif', 'Foreign Guest', 'From the visit archive', 'A photograph from the original visitor gallery.'],
  ['leader', 'c.avif', 'Indian Political Leader', 'From the visit archive', 'A photograph from the original visitor gallery.'],
].map(([id, file, title, place, description, source = '']) => ({ id: 'builtin-' + id, title, image: assetImage(file), place, description, source }))

export const BASE_GALLERY = [
  ['temple.jpeg', 'Vishnupad Temple', 'Holy Shrine of Lord Vishnu'],
  ['charan 2.jpeg', 'Charan Paduka', 'Footprint of Lord Vishnu'],
  ['temple 2.jpg', 'Vishnupad Temple', 'Upper view of Vishnupad Temple'],
  ['temple 3.webp', 'Vishnupad Temple', 'Side view of Vishnupad Temple'],
  ['temple 4.webp', 'Temple pillar', 'Inside the temple'],
  ['temple 5.webp', 'CharnaMitra', ''],
  ['inside temple.jpg', 'Inner Sanctum', 'Spiritual core of the shrine'],
  ['charan.jpg', 'Bhagwan Vishnu Charan', 'Holy footprints of divinity'],
  ['ss3.png', 'Sharad Puja', 'Sharad Puja'],
  ['3.webp', 'Sharad Puja', 'River Puja'],
  ['4.webp', 'Sharad Puja Ritual', 'Spiritual Ritual'],
  ['5.jpg', 'Sharad Ritual', 'Ritual Puja'],
  ['ss1.png', 'Bhagwan Statue', 'Bhagwan Vishnu Statue'],
  ['7.jpeg', 'Ritual', 'Sharad Ritual'],
  ['8.jpeg', 'Ritual', 'Sharad Ritual'],
  ['33.avif', 'River Ritual', 'River Puja Ritual'],
  ['ss2.png', 'Footprint', 'Bhagwan Vishnu Footprint'],
  ['ss4.png', 'Bhagwan Darshan', 'Bhagwan Vishnu Darshan'],
  ['ss5.png', 'Temple', 'Full Temple View'],
  ['11.jpg', 'Pilgrims', 'Public View'],
  ['manglaGauri.jpg', 'Mangla Gauri Temple', 'Shakti Peetha of Maa Gauri'],
  ['bharayonihill.jpg', 'Brahmayoni Hill', 'Sacred meditation site'],
  ['surya-kund.jpg', 'Surya Kund', 'Dedicated to Sun God'],
  ['pretshila.jpg', 'Pretshila Hill', 'Ritual site for peace of souls'],
  ['gaya-falgu-river.jpg', 'Falgu River', 'Sacred river near Vishnupad'],
  ['aarti.jpg', 'Evening Aarti', 'Devotional lamp ceremony'],
  ['mahabodhi.png', 'Mahabodhi Temple', 'Bodh Gaya'],
  ['bhatt.jpg', 'Akshay Vat', 'Sacred banyan tree'],
  ['sitakund.jpeg', 'Sita Kund', 'Sacred pond of Goddess Sita'],
].map(([file, title, description]) => ({ id: 'builtin-' + file.replace(/[^a-z0-9]+/gi, '-').toLowerCase(), title, description, image: assetImage(file) }))

export function mergeCards(defaults, records, kind) {
  const edits = new Map(records.filter((record) => record.kind === kind).map((record) => [record.id, record]))
  return [...defaults.map((card) => {
    const merged = { ...card, ...edits.get(card.id) }
    edits.delete(card.id)
    return merged
  }), ...edits.values()]
}

const extras = [
  ['navbarlogo.png', 'Site logo'], ['great-buddha-bodh-gaya.jpg', 'Great Buddha Statue'],
  ['user1.jpeg', 'Sample review 1'], ['user2.jpg', 'Sample review 2'], ['user3.jpeg', 'Sample review 3'],
]

const placements = [
  ['home-poster.jpg', 'Home video poster', 'temple.jpeg'],
  ['about-cover.jpg', 'About section photo', 'temple 3.webp'],
  ['ritual-cover.jpg', 'Ritual section photo', 'aarti.jpg'],
  ['history-cover.jpg', 'History section photo', 'temple.jpeg'],
  ['contact-cover.jpg', 'Contact section photo', 'gaya-falgu-river.jpg'],
  ['package-silver.jpg', 'Silver package photo', 'gaya-falgu-river.jpg'],
  ['package-gold.jpg', 'Gold package photo', 'temple 3.webp'],
  ['package-platinum.jpg', 'Platinum package photo', 'mahabodhi.png'],
  ['customer-access.jpg', 'Customer login and registration cover', 'gaya-falgu-river.jpg'],
  ['admin-access.jpg', 'Admin login cover', 'temple.jpeg'],
  ['dashboard-cover.jpg', 'My bookings cover', 'temple.jpeg'],
  ['trip-cover.jpg', 'Trip dashboard cover', 'mahabodhi.png'],
  ['trip-ritual.jpg', 'Trip itinerary photo', 'gaya-falgu-river.jpg'],
].map(([key, title, image]) => [key, title, assetImage(image)])

export const SITE_IMAGES = [...new Map([
  ...[...BASE_GALLERY, ...BASE_VISITORS].map((card) => [decodeURIComponent(card.image.split('/').at(-1)), card.title]),
  ...extras,
])].concat(placements, TRAVEL_GUIDE_IMAGES)
