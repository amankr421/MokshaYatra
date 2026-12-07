import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { TourismCatalogAdmin, TourismInbox } from './TourismAdmin'
import { getTourAdminCatalog, saveTourCatalog } from './api'

vi.mock('./api', () => ({
  getTourAdminCatalog: vi.fn(),
  saveTourCatalog: vi.fn(),
  tourInbox: vi.fn().mockResolvedValue({ data: [], total: 0, page: 1, limit: 12, stats: { newEnquiries: 0, quotations: 0, accepted: 0, linkedBookings: 0 } }),
}))
vi.mock('../services/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { destinations: [], packages: [] } }) } }))

test('opens the Tourism Enquiries inbox and loads the results', async () => {
  render(<TourismInbox sessionExpired={vi.fn()} onOpenBooking={vi.fn()} />)
  expect(await screen.findByText('No tourism enquiries match these filters.')).toBeInTheDocument()
  expect(screen.getByLabelText('Enquiry stage')).toHaveValue('')
  expect(screen.getByText('New enquiries')).toBeInTheDocument()
})

const cover = { src: '/assets/tourism/test.webp', caption: 'Temple courtyard', author: 'Photographer', license: 'CC BY 4.0' }
const destinations = [
  { id: 'great-buddha', title: 'Great Buddha', summary: 'A seated statue.', history: 'Existing history.', address: 'Temple Street',
    source: 'https://example.com', verifiedOn: '2026-12-01', published: true, photos: [cover] },
  { id: 'thai-temple', title: 'Thai Temple', published: false, photos: [] },
]
const startingPackage = { id: 'bodh-gaya', title: 'Bodh Gaya Explorer', summary: 'A day in Bodh Gaya.', duration: '1 day',
  enabled: true, pricePaise: 299900, priceApproved: true, image: destinations[0].id,
  days: [{ title: 'Day 1', text: 'Visit the temples.', stops: [destinations[0].id] }] }
const openTab = (name) => fireEvent.click(screen.getByRole('tab', { name }))

test('filters destinations and keeps all edits and photo metadata when switching tabs and saving', async () => {
  getTourAdminCatalog.mockResolvedValue({ destinations, packages: [] })
  saveTourCatalog.mockImplementation(async (_kind, _id, fields) => ({ data: fields }))
  render(<TourismCatalogAdmin kind="destinations" sessionExpired={vi.fn()} />)
  const edit = await screen.findByRole('button', { name: 'Edit Great Buddha' })
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search destinations' }), { target: { value: 'buddha' } })
  expect(screen.queryByRole('button', { name: 'Edit Thai Temple' })).not.toBeInTheDocument()
  fireEvent.click(edit)
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Great Buddha Statue' } })
  openTab('History')
  const history = within(screen.getByRole('tabpanel'))
  fireEvent.change(history.getByLabelText('History and significance'), { target: { value: 'Updated history.' } })
  openTab('Photos')
  const photos = within(screen.getByRole('tabpanel'))
  expect(photos.getByRole('img', { name: 'Temple courtyard' })).toBeInTheDocument()
  fireEvent.change(photos.getByLabelText('Photo Title / Caption'), { target: { value: 'Courtyard' } })
  openTab('Basic Info')
  expect(within(screen.getByRole('tabpanel')).getByLabelText('Title')).toHaveValue('Great Buddha Statue')
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  await waitFor(() => expect(saveTourCatalog).toHaveBeenCalledWith('destinations', 'great-buddha', expect.objectContaining({
    title: 'Great Buddha Statue', history: 'Updated history.', photos: [{ ...cover, caption: 'Courtyard' }],
  })))
})

test('edits package stops with search and opens hidden tabs with invalid fields', async () => {
  getTourAdminCatalog.mockResolvedValue({ destinations, packages: [startingPackage] })
  saveTourCatalog.mockClear()
  render(<TourismCatalogAdmin kind="packages" sessionExpired={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Bodh Gaya Explorer' }))
  openTab('Itinerary')
  const itinerary = within(screen.getByRole('tabpanel'))
  const mainStops = within(itinerary.getByRole('group', { name: 'Main itinerary stops' }))
  const alternativeStops = within(itinerary.getByRole('group', { name: 'Alternative stops' }))
  fireEvent.change(mainStops.getByRole('searchbox'), { target: { value: 'thai' } })
  expect(mainStops.queryByRole('checkbox', { name: 'Great Buddha' })).not.toBeInTheDocument()
  fireEvent.click(mainStops.getByRole('checkbox', { name: 'Thai Temple (draft)' }))
  fireEvent.click(alternativeStops.getByRole('checkbox', { name: 'Great Buddha' }))
  openTab('Photos')
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Destination cover image'), { target: { value: '' } })
  openTab('Basic Info')
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  expect(screen.getByRole('tab', { name: 'Photos', selected: true })).toBeInTheDocument()
  expect(saveTourCatalog).not.toHaveBeenCalled()
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Destination cover image'), { target: { value: 'great-buddha' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
  await waitFor(() => expect(saveTourCatalog).toHaveBeenCalledWith('packages', 'bodh-gaya', expect.objectContaining({
    pricePaise: 299900, priceApproved: true, days: [{ ...startingPackage.days[0], stops: ['great-buddha', 'thai-temple'], alternatives: ['great-buddha'] }],
  })))
})
