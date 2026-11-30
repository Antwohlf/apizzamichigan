import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownUp,
  ArrowUpRight,
  List,
  ListFilter,
  Map as MapIcon,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react'
import { placeLocation, placePrice, placeRating } from '../lib/placeDisplay'
import './ProductionDiscoveryShell.css'

const sortValue = (place, mode) => {
  if (mode === 'name') return String(place?.name || '')
  if (mode === 'price') {
    const price = String(placePrice(place))
    return price ? price.replace(/[^$]/g, '').length : 99
  }
  return placeRating(place) ?? -1
}

export const sortProductionPlaces = (places, mode = 'recommended') => {
  const rows = Array.isArray(places) ? places.map((place, index) => ({ place, index })) : []
  return rows.sort((left, right) => {
    if (mode === 'recommended') return left.index - right.index
    if (mode === 'name') {
      const difference = sortValue(left.place, mode).localeCompare(sortValue(right.place, mode))
      return difference || left.index - right.index
    }
    if (mode === 'price') {
      const difference = sortValue(left.place, mode) - sortValue(right.place, mode)
      return difference || left.index - right.index
    }
    const difference = sortValue(right.place, mode) - sortValue(left.place, mode)
    return difference || left.index - right.index
  }).map(row => row.place)
}

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'price', label: 'Lowest price' },
]

// Match the CSS that switches between the map and list, including phone landscape.
const MOBILE_LAYOUT_QUERY = '(max-width: 820px), (max-width: 980px) and (max-height: 500px) and (pointer: coarse)'

function useMobileLayout() {
  const [mobileLayout] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MOBILE_LAYOUT_QUERY)
    : null)
  const [isMobile, setIsMobile] = useState(() => Boolean(mobileLayout?.matches))

  useEffect(() => {
    if (!mobileLayout) return undefined
    const update = () => setIsMobile(mobileLayout.matches)
    update()
    if (mobileLayout.addEventListener) {
      mobileLayout.addEventListener('change', update)
      return () => mobileLayout.removeEventListener('change', update)
    }
    mobileLayout.addListener?.(update)
    return () => mobileLayout.removeListener?.(update)
  }, [mobileLayout])

  return isMobile
}

const ResultCard = React.memo(function ResultCard({ place, selected, onSelect, iconPath, picksLabel, isPick }) {
  const rating = placeRating(place)
  const price = placePrice(place)
  const address = placeLocation(place)

  return (
    <button
      type="button"
      className={`production-result${selected ? ' is-selected' : ''}`}
      onClick={() => onSelect(place)}
      aria-pressed={selected}
    >
      <span className="production-result__media" aria-hidden="true">
        <img src={iconPath} alt="" />
      </span>
      <span className="production-result__body">
        <span className="production-result__heading">
          <strong>{place.name || 'Unnamed place'}</strong>
          {isPick ? (
            <span className="production-result__pick" title={picksLabel}>
              <Star size={12} fill="currentColor" aria-hidden="true" />
              Pick
            </span>
          ) : null}
        </span>
        <span className="production-result__meta">
          {rating !== null ? <b>{rating.toFixed(1)}</b> : null}
          {place.style ? <span>{place.style}</span> : null}
          {price ? <span>{price}</span> : null}
        </span>
        {address ? <span className="production-result__address">{address}</span> : null}
      </span>
      <ArrowUpRight className="production-result__arrow" size={16} aria-hidden="true" />
    </button>
  )
})

export default function ProductionDiscoveryShell({
  theme,
  entity,
  view,
  setView,
  mapLoading,
  mapError,
  onMapRetry,
  mapNode,
  renderMapControls,
  places,
  hasMapAggregates,
  searchActive,
  nearMeActive,
  searchLoading,
  searchError,
  onSearchRetry,
  selectedPlace,
  onPlaceClick,
  onPicksToggle,
  showPicks,
  picksLabel,
  isPickForPlace,
  sortMode,
  onSortChange,
  filterPanel,
  filtersOpen,
  onFiltersToggle,
  statsPanel,
  suggestionPanel,
  switchTarget,
  switchLabel,
  onSwitch,
  isPizza,
  scopeNotice,
  onSearchArea,
  frozenNode,
  utilityPanel,
}) {
  const [sortOpen, setSortOpen] = useState(false)
  const [suggestionOpen, setSuggestionOpen] = useState(false)
  const [mobilePanel, setMobilePanel] = useState('map')
  const isMobile = useMobileLayout()
  const showResultsList = !isMobile || mobilePanel === 'list'
  const [visibleLimit, setVisibleLimit] = useState(40)
  const suggestionCloseRef = useRef(null)
  const sortButtonRef = useRef(null)
  const sortMenuRef = useRef(null)
  const searchRef = useRef(null)
  const [focusSearch, setFocusSearch] = useState(false)
  const iconPath = isPizza ? '/pizza-icon.svg' : '/taco-icon.svg'
  const scopedPlaces = useMemo(() => showResultsList
    ? sortProductionPlaces(places, sortMode)
    : (Array.isArray(places) ? places : []), [places, sortMode, showResultsList])
  const visiblePlaces = showResultsList ? scopedPlaces.slice(0, visibleLimit) : []
  const title = theme.brandName
  const resultsLoading = searchActive ? searchLoading : mapLoading
  const resultsError = searchActive ? searchError : mapError

  useEffect(() => {
    // Leaflet needs a visible viewport to center and load nearby places.
    // On phones Near Me is launched from the list, where the map is hidden.
    if (nearMeActive) setMobilePanel('map')
  }, [nearMeActive])

  useEffect(() => {
    setVisibleLimit(40)
  }, [places, sortMode])

  useEffect(() => {
    if (!sortOpen) return undefined
    const menu = sortMenuRef.current
    ;(menu?.querySelector('[aria-checked="true"]') || menu?.querySelector('button'))?.focus()
    const closeOutside = event => {
      if (!menu?.contains(event.target) && !sortButtonRef.current?.contains(event.target)) setSortOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [sortOpen])

  const handleSortKeyDown = event => {
    if (!sortOpen && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      setSortOpen(true)
      return
    }
    if (!sortOpen) return
    const options = Array.from(sortMenuRef.current?.querySelectorAll('button') || [])
    const current = options.indexOf(document.activeElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setSortOpen(false)
      sortButtonRef.current?.focus()
    } else if (event.key === 'Tab') {
      // Return to the trigger before the browser advances to the next control.
      sortButtonRef.current?.focus()
      setSortOpen(false)
    } else if (['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      options[next]?.focus()
    }
  }

  const handlePlaceSelect = useCallback(place => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setMobilePanel('map')
    onPlaceClick(place)
  }, [onPlaceClick])

  useEffect(() => {
    if (mobilePanel === 'list' && focusSearch) {
      searchRef.current?.querySelector('input')?.focus()
      setFocusSearch(false)
    }
  }, [mobilePanel, focusSearch])

  useEffect(() => {
    if (!suggestionOpen) return undefined

    const previousActiveElement = document.activeElement
    const handleKeyDown = event => {
      if (event.key === 'Escape') setSuggestionOpen(false)
      if (event.key !== 'Tab') return
      const focusable = Array.from(document.querySelectorAll(
        '.production-discovery__dialog button, .production-discovery__dialog input, .production-discovery__dialog textarea, .production-discovery__dialog select, .production-discovery__dialog a[href]',
      )).filter(element => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true')
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.body.style.overflow = 'hidden'
    suggestionCloseRef.current?.focus()

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = ''
      if (previousActiveElement instanceof HTMLElement) previousActiveElement.focus()
    }
  }, [suggestionOpen])

  return (
    <div className={`production-discovery production-discovery--${entity}`}>
      <header className="production-discovery__topbar">
        <div className="production-discovery__mode-switch" aria-label="Content">
          <button type="button" className={view === 'map' ? 'is-active' : ''} onClick={() => {
            setMobilePanel('map')
            setView('map')
          }}>
            {isPizza ? 'Pizza Map' : 'Taco Map'}
          </button>
          <button
            type="button"
            className={view === 'frozen' ? 'is-active' : ''}
            onClick={() => setView('frozen')}
          >
            {isPizza ? 'Frozen Pizzas' : 'Recipes'}
          </button>
        </div>

        <a className="production-discovery__brand" href={isPizza ? '/' : '/tacos'} aria-label={`${title} home`}>
          <h1 className="title-gradient">{title}</h1>
          <small>by Anthony Wohlfeil</small>
        </a>

        <div className="production-discovery__actions">
          <a className="production-discovery__switch" href={switchTarget} onClick={onSwitch} aria-label={switchLabel}>
            <img src={isPizza ? '/taco-icon.svg' : '/pizza-icon.svg'} alt="" />
            <span>{switchLabel.replace('Check out ', '')}</span>
          </a>
          <button
            type="button"
            className="production-discovery__suggest"
            onClick={() => setSuggestionOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={suggestionOpen}
            aria-label="Suggest a place"
          >
            <span>Suggest a place</span>
            <Plus size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      {suggestionOpen ? (
        <div
          className="production-discovery__dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setSuggestionOpen(false)
          }}
        >
          <section
            className="production-discovery__dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="production-suggestion-title"
          >
            <div className="production-discovery__dialog-header">
              <div>
                <span>{isPizza ? 'Pizza recommendations' : 'Taco recommendations'}</span>
                <h2 id="production-suggestion-title">Suggest a place</h2>
              </div>
              <button
                type="button"
                className="production-discovery__dialog-close"
                ref={suggestionCloseRef}
                onClick={() => setSuggestionOpen(false)}
                aria-label="Close suggestion form"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="production-discovery__dialog-copy">
              Share a spot I should add to the map and what I should order there.
            </p>
            {suggestionPanel}
          </section>
        </div>
      ) : null}

      {view === 'frozen' ? (
        <main className="production-discovery__frozen">{frozenNode}</main>
      ) : (
        <main className="production-discovery__workspace" data-mobile-panel={mobilePanel}>
          <section className="production-discovery__results" aria-label={`${entity} places`}>
            <div className="production-discovery__mobile-view-switch" role="group" aria-label="Browse view">
              <button
                type="button"
                className={mobilePanel === 'map' ? 'is-active' : ''}
                onClick={() => setMobilePanel('map')}
                aria-pressed={mobilePanel === 'map'}
              >
                <MapIcon size={15} aria-hidden="true" />
                Map
              </button>
              <button
                type="button"
                className={mobilePanel === 'list' ? 'is-active' : ''}
                onClick={() => setMobilePanel('list')}
                aria-pressed={mobilePanel === 'list'}
              >
                <List size={15} aria-hidden="true" />
                Places
              </button>
            </div>
            <div className="production-discovery__search" ref={searchRef}>{renderMapControls?.(handlePlaceSelect)}</div>

            <div className="production-discovery__toolbar">
              <button
                type="button"
                className={`production-discovery__tool${filtersOpen ? ' is-active' : ''}`}
                onClick={onFiltersToggle}
                aria-expanded={filtersOpen}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Filters
              </button>
              <button
                type="button"
                className={`production-discovery__tool${showPicks ? ' is-active' : ''}`}
                onClick={() => onPicksToggle(!showPicks)}
                aria-pressed={showPicks}
              >
                <Star size={15} fill={showPicks ? 'currentColor' : 'none'} aria-hidden="true" />
                {picksLabel}
              </button>
              <div className="production-discovery__sort" onKeyDown={handleSortKeyDown}>
                <button
                  ref={sortButtonRef}
                  type="button"
                  className={`production-discovery__tool${sortOpen ? ' is-active' : ''}`}
                  onClick={() => setSortOpen(open => !open)}
                  aria-expanded={sortOpen}
                  aria-haspopup="menu"
                >
                  <ArrowDownUp size={15} aria-hidden="true" />
                  Sort
                </button>
                {sortOpen ? (
                  <div ref={sortMenuRef} className="production-discovery__sort-menu" role="menu" aria-label="Sort places">
                    {SORT_OPTIONS.map(option => (
                      <button
                        type="button"
                        key={option.value}
                        role="menuitemradio"
                        tabIndex={-1}
                        aria-checked={sortMode === option.value}
                        className={sortMode === option.value ? 'is-selected' : ''}
                        onClick={() => {
                          onSortChange(option.value)
                          setSortOpen(false)
                          sortButtonRef.current?.focus()
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {filtersOpen ? <div className="production-discovery__filter-drawer">{filterPanel}</div> : null}

            <div className="production-discovery__summary">
              <div>
                <span>{entity === 'pizza' ? 'Pizza worth knowing' : 'Tacos worth knowing'}</span>
                <h2>Explore the map</h2>
              </div>
              <strong>
                {scopedPlaces.length
                  ? `${scopedPlaces.length}${scopedPlaces.length >= 250 ? '+' : ''} places`
                  : resultsLoading ? 'Loading…' : resultsError ? 'Unavailable' : hasMapAggregates && !searchActive ? 'Zoom in to browse' : '0 places'}
              </strong>
            </div>
            {statsPanel}
            {scopeNotice ? <div className="production-discovery__scope-note">{scopeNotice}</div> : null}

            {showResultsList ? <div className={`production-discovery__list${visiblePlaces.length ? '' : ' is-empty'}`}>
              {visiblePlaces.length ? visiblePlaces.map(place => (
                <ResultCard
                  key={place.id}
                  place={place}
                  selected={selectedPlace?.id === place.id}
                  onSelect={handlePlaceSelect}
                  iconPath={iconPath}
                  picksLabel={picksLabel}
                  isPick={isPickForPlace ? Boolean(isPickForPlace(place)) : (placeRating(place) ?? -1) >= 8}
                />
              )) : resultsLoading ? (
                <div className="production-discovery__empty" role="status"><strong>Finding places…</strong><span>You can keep exploring the map.</span></div>
              ) : resultsError ? (
                <div className="production-discovery__empty" role="status"><strong>Places couldn’t load</strong><span>Check your connection and try again.</span><button type="button" onClick={searchActive ? onSearchRetry : onMapRetry}>Try again</button></div>
              ) : (
                <div className="production-discovery__empty">
                  <ListFilter size={22} aria-hidden="true" />
                  <strong>{hasMapAggregates && !searchActive ? (onSearchArea ? 'Search this map area' : 'Choose an area to browse') : 'No places match this view'}</strong>
                  <span>{hasMapAggregates && !searchActive
                    ? (onSearchArea ? 'Places are grouped on the map. Search this area to browse them.' : isMobile ? 'Open the map and zoom into an area to browse places.' : 'Select a group on the map or search for a place or city above.')
                    : 'Try changing your search or filters.'}</span>
                  {hasMapAggregates && !searchActive && onSearchArea ? (
                    <button type="button" onClick={onSearchArea}>
                      <Search size={15} aria-hidden="true" />
                      Search this area
                    </button>
                  ) : hasMapAggregates && !searchActive && isMobile ? (
                    <button type="button" onClick={() => setMobilePanel('map')}>
                      <MapIcon size={15} aria-hidden="true" />
                      Open map
                    </button>
                  ) : null}
                </div>
              )}
            </div> : null}
            {showResultsList && visiblePlaces.length < scopedPlaces.length ? (
              <button
                type="button"
                className="production-discovery__show-more"
                onClick={() => setVisibleLimit(limit => limit + 40)}
              >
                Show more places ({scopedPlaces.length - visiblePlaces.length} remaining)
              </button>
            ) : null}
            {utilityPanel ? <div className="production-discovery__utility">{utilityPanel}</div> : null}
          </section>

          <section className="production-discovery__map" aria-label={`Map of ${entity} places`}>
            {mapNode}
            {mapLoading ? <div className="production-discovery__status" role="status">Loading places… You can explore the map.</div> : null}
            {mapError ? (
              <div className="production-discovery__status is-error" role="status">
                <span>Some places couldn’t load. Check your connection and try again.</span>
                {onMapRetry ? <button type="button" onClick={onMapRetry}>Try again</button> : null}
              </div>
            ) : null}
            <button
              type="button"
              className="production-discovery__mobile-search"
              onClick={event => {
                // This launcher opens search; it must not also dismiss it as an outside click.
                event.stopPropagation()
                setMobilePanel('list')
                setFocusSearch(true)
              }}
            >
              <Search size={18} aria-hidden="true" />
              Search {entity === 'pizza' ? 'pizza' : 'tacos'}, places or cities
            </button>
            {onSearchArea ? (
              <button type="button" className="production-discovery__search-area" onClick={onSearchArea}>
                <Search size={15} aria-hidden="true" />
                Search this area
              </button>
            ) : null}
            <div className="production-discovery__mobile-map-dock">
              <button type="button" onClick={() => setMobilePanel('list')}>
                <List size={15} aria-hidden="true" />
                View places
              </button>
              {onSearchArea ? (
                <button type="button" onClick={onSearchArea}>
                  <Search size={15} aria-hidden="true" />
                  Search area
                </button>
              ) : null}
            </div>
          </section>
        </main>
      )}
    </div>
  )
}
