import { act, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'
import { supabase, __setMockTable } from './supabaseClient'

jest.mock('./supabaseClient')
// Test the real App/search/list boundary without a Leaflet canvas in JSDOM.
jest.mock('./map', () => () => null)
jest.mock('./lib/supabase-tacos', () => ({
  fetchTacoPlaces: () => Promise.resolve({ data: [], error: null }),
}))

const row = (id, name) => ({
  id, name, city: 'Ann Arbor', state: 'MI', address: '605 Church St, Ann Arbor, MI',
  lat: 42.2747, lng: -83.7344, style: 'New York', status: 'visited', rating: 10,
})
const backRoom = row(15, 'Back Room Pizza')
const newPlace = row(112, 'Garden Pizza')
const courtyard = row(113, 'Courtyard Pizza')
const noResults = { data: [], error: null }
const data = rows => ({ data: rows, error: null })
const tick = async ms => {
  await act(async () => { jest.advanceTimersByTime(ms) })
}

// Keep ordinary map/summary requests on the existing fixture. Only public
// discovery search GETs wait for a controllable backend response.
function controlSearchRequests() {
  const originalFrom = supabase.from
  const requests = []
  supabase.from = table => {
    const q = originalFrom(table)
    const originalOr = q.or
    const originalIn = q.in
    const originalThen = q.then
    let filter = ''
    let scope = null
    q.or = value => { filter = value; return originalOr(value) }
    q.in = (column, values) => {
      if (column === 'state') scope = values
      return originalIn(column, values)
    }
    q.eq = () => q
    q.then = (resolve, reject) => {
      if (table !== 'pizza_places' || !filter.includes('name.ilike.')) return originalThen(resolve, reject)
      return new Promise(done => requests.push({ filter, scope, done })).then(resolve, reject)
    }
    return q
  }
  return {
    requests,
    restore: () => { supabase.from = originalFrom },
    respond: async (selected, response) => {
      await act(async () => { selected.forEach(request => request.done(response)) })
    },
  }
}

const expectPending = () => {
  expect(screen.getByText('Searching places')).toBeInTheDocument()
  expect(screen.getByText('Finding places…')).toBeInTheDocument()
  expect(screen.queryByText('No matching places found')).not.toBeInTheDocument()
  expect(screen.queryByText('No places match this view')).not.toBeInTheDocument()
  expect(screen.queryByText(/^0 places(?: found)?$/i)).not.toBeInTheDocument()
  expect(within(screen.getByRole('listbox', { name: 'Search results' })).queryAllByRole('option')).toHaveLength(0)
}

const expectResult = name => {
  expect(within(screen.getByRole('listbox', { name: 'Search results' })).getByRole('option', { name: new RegExp(name, 'i') })).toBeInTheDocument()
}

describe('public discovery search request lifecycle', () => {
  let search
  let warn
  beforeEach(() => {
    jest.useFakeTimers()
    __setMockTable('pizza_places', [])
    __setMockTable('taco_places', [])
    window.history.replaceState({}, '', '/')
    search = controlSearchRequests()
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    search.restore()
    warn.mockRestore()
    jest.useRealTimers()
  })

  test('direct link and Back to map remount show pending through debounce and settle cached results', async () => {
    window.history.replaceState({}, '', '/?q=Ann+Arbor')
    const view = render(<App />)
    expectPending()
    await tick(249)
    expect(search.requests).toHaveLength(0)
    expectPending()
    await tick(1)
    expect(search.requests.length).toBeGreaterThan(0)
    expectPending()
    await search.respond(search.requests, data([backRoom]))
    expectResult('Back Room Pizza')
    expect(screen.queryByText('Searching places')).not.toBeInTheDocument()
    view.unmount()
    // PlaceDetailPage's Back to map link restores this exact URL and mounts
    // the same App route again. The ranked public response is cached.
    window.history.replaceState({}, '', '/?q=Ann+Arbor')
    render(<App />)
    expectPending()
    const previousCount = search.requests.length
    await tick(250)
    expectResult('Back Room Pizza')
    expect(search.requests).toHaveLength(previousCount)
  })

  test('empty result is displayed only after its delayed request completes', async () => {
    window.history.replaceState({}, '', '/?q=DefinitelyMissingPlace')
    render(<App />)
    expectPending()
    await tick(250)
    expectPending()
    await tick(2000)
    expectPending()
    await search.respond(search.requests, noResults)
    expect(screen.getByText('No matching places found')).toBeInTheDocument()
    expect(screen.getByText('No places match this view')).toBeInTheDocument()
    expect(screen.queryByText('Searching places')).not.toBeInTheDocument()
  })

  test('failure is not zero matches, retry immediately clears error and settles', async () => {
    window.history.replaceState({}, '', '/?q=Garden+Pizza')
    render(<App />)
    await tick(250)
    const failed = search.requests.slice()
    await search.respond(failed, { data: null, error: { message: 'permission denied' } })
    expect(screen.getByText('Search is unavailable right now')).toBeInTheDocument()
    expect(screen.queryByText(/^0 places found$/i)).not.toBeInTheDocument()
    expect(screen.queryByText('No matching places found')).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Search results' })).getByRole('button', { name: 'Try again' }))
    expectPending()
    expect(screen.queryByText('Search is unavailable right now')).not.toBeInTheDocument()
    await tick(250)
    expect(search.requests.length).toBeGreaterThan(failed.length)
    await search.respond(search.requests.slice(failed.length), data([newPlace]))
    expectResult('Garden Pizza')
  })

  test('changing scope and query suppresses stale matches and ignores old responses, including clear', async () => {
    window.history.replaceState({}, '', '/?q=Courtyard+Pizza')
    render(<App />)
    await tick(250)
    await search.respond(search.requests, data([courtyard]))
    expectResult('Courtyard Pizza')
    const firstCount = search.requests.length
    fireEvent.click(screen.getByRole('button', { name: 'Search all markets' }))
    expectPending()
    await tick(250)
    const allMarkets = search.requests.slice(firstCount)
    expect(allMarkets.length).toBeGreaterThan(0)
    expect(allMarkets.every(request => request.scope === null)).toBe(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Search places' }), { target: { value: 'Racing Pizza' } })
    expectPending()
    await tick(250)
    const newer = search.requests.slice(firstCount + allMarkets.length)
    expect(newer.length).toBeGreaterThan(0)
    await search.respond(allMarkets, data([courtyard]))
    expectPending()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('combobox', { name: 'Search places' })).toHaveValue('')
    expect(screen.queryByText('Searching places')).not.toBeInTheDocument()
    await search.respond(newer, data([row(114, 'Racing Pizza')]))
    expect(screen.queryByRole('listbox', { name: 'Search results' })).not.toBeInTheDocument()
    expect(screen.queryByText('Racing Pizza')).not.toBeInTheDocument()
  })

  test('phone-sized list shows pending and never a false empty state when typing or reopening a URL', async () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = () => ({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() })
    try {
      window.history.replaceState({}, '', '/?q=Mobile+Pizza')
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'Places', exact: true }))
      expect(screen.getByText('Finding places…')).toBeInTheDocument()
      expect(screen.queryByText('No places match this view')).not.toBeInTheDocument()
      fireEvent.focus(screen.getByRole('combobox', { name: 'Search places' }))
      expectPending()
      await tick(250)
      const firstCount = search.requests.length
      await search.respond(search.requests, data([row(115, 'Mobile Pizza')]))
      expectResult('Mobile Pizza')
      fireEvent.change(screen.getByRole('combobox', { name: 'Search places' }), { target: { value: 'Another Pizza' } })
      expectPending()
      await tick(250)
      const pending = search.requests.slice(firstCount)
      expect(pending.length).toBeGreaterThan(0)
      fireEvent.change(screen.getByRole('combobox', { name: 'Search places' }), { target: { value: 'Mobile Pizza' } })
      expectPending()
      await search.respond(pending, { data: null, error: { message: 'permission denied' } })
      expectPending()
      await tick(250)
      expectResult('Mobile Pizza')
      expect(screen.queryByText('Search is unavailable right now')).not.toBeInTheDocument()
      fireEvent.change(screen.getByRole('combobox', { name: 'Search places' }), { target: { value: 'x' } })
      expect(screen.queryByText('Searching places')).not.toBeInTheDocument()
      expect(screen.queryByText('Finding places…')).not.toBeInTheDocument()
      const settledCount = search.requests.length
      await tick(1000)
      expect(search.requests).toHaveLength(settledCount)
      expect(screen.getByText('No matching places found')).toBeInTheDocument()
    } finally {
      window.matchMedia = originalMatchMedia
    }
  })
})
