import { act, fireEvent, render, screen } from '@testing-library/react'
import PlaceDetailPage from './PlaceDetailPage'
import { supabase } from '../supabaseClient'

jest.mock('../supabaseClient', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../lib/supabaseRead', () => ({ readSupabase: factory => factory() }))
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: '123' }),
  Link: ({ to, children }) => <a href={to}>{children}</a>,
}))

const place = { id: 123, name: 'Audit Pizza', address: '123 Main St', lat: 42, lng: -83 }
const query = result => {
  const builder = { select: () => builder, eq: () => builder, order: () => result, maybeSingle: () => result }
  return builder
}

afterEach(() => jest.resetAllMocks())

test('shows the restaurant and directions while optional photos are still pending', async () => {
  let resolvePhotos
  const photos = new Promise(resolve => { resolvePhotos = resolve })
  supabase.from.mockImplementation(table => query(table === 'review-photos' ? photos : Promise.resolve({ data: place })))
  render(<PlaceDetailPage />)
  expect(await screen.findByRole('heading', { name: 'Audit Pizza' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute('href', expect.stringContaining('google.com/maps'))
  expect(screen.queryByText('Loading place details...')).not.toBeInTheDocument()
  await act(async () => resolvePhotos({ data: [] }))
})

test('a network failure offers retry and does not claim the place is missing', async () => {
  let failed = true
  supabase.from.mockImplementation(table => query(Promise.resolve(table === 'review-photos'
    ? { data: [] } : failed ? { error: { message: 'Network failure' } } : { data: place })))
  render(<PlaceDetailPage />)
  expect(await screen.findByRole('heading', { name: 'Couldn’t load this place' })).toBeInTheDocument()
  expect(screen.queryByText('Place not found')).not.toBeInTheDocument()
  failed = false
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('heading', { name: 'Audit Pizza' })).toBeInTheDocument()
})

test('a genuinely absent record shows the missing-place state', async () => {
  supabase.from.mockImplementation(() => query(Promise.resolve({ data: null })))
  render(<PlaceDetailPage />)
  expect(await screen.findByRole('heading', { name: 'Place not found' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

test('a saved pizza search does not send a direct taco link back to the wrong site', async () => {
  window.sessionStorage.setItem('apizza-map-return-state', JSON.stringify({ pathname: '/', search: '?q=Detroit', center: { lat: 42, lng: -83 }, zoom: 10 }))
  supabase.from.mockImplementation(table => query(Promise.resolve({ data: table === 'review-photos' ? [] : place })))
  render(<PlaceDetailPage themeKey="taco" />)
  expect(await screen.findByRole('link', { name: 'Back to map' })).toHaveAttribute('href', '/tacos')
  window.sessionStorage.clear()
})
