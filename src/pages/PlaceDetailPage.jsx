import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTheme } from '../themes/ThemeProvider'
import { ThemeKeys } from '../themes/siteTheme'
import { supabase } from '../supabaseClient'
import { buildGoogleMapsUrl } from '../lib/buildGoogleMapsUrl'
import ReviewGallery from '../components/ReviewGallery'
import { publicPlaceDetailSelectForTable, publicPlaceLegacyDetailSelectForTable, publicPizzaPlaceDetailSelect } from '../lib/publicPlaceFields'
import { mapReturnPath, readMapReturnState } from '../map/mapReturnState'
import { entityConfigForTheme, normalizeEntityStyle } from '../config/entityConfig'
import { lifecycleCopy, normalizeLifecycleStatus, replacementCopy } from '../lib/lifecycle'
import { readSupabase } from '../lib/supabaseRead'
import { normalizeRating } from '../lib/ratings'
import { formatHours, formatHoursEntries, normalizePhone, phoneHref } from '../lib/placeContact'
import { isLegacyPublicSchema, markLegacyPublicSchema } from '../lib/publicSchemaCapabilities'
import '../styles/place-detail.css'

export const PUBLIC_PLACE_DETAIL_SELECT = publicPizzaPlaceDetailSelect

export function isMissingPublicColumnError(error) {
  const message = String(error?.message || error?.details || error || '').toLowerCase()
  return (
    (message.includes('column') && message.includes('does not exist')) ||
    (message.includes('could not find') && message.includes('column') && message.includes('schema cache'))
  )
}

export { lifecycleCopy, normalizeLifecycleStatus, replacementCopy }

export const displayPlaceRating = value => normalizeRating(value)

export { formatHours, formatHoursEntries, normalizePhone, phoneHref }

function normalizeLocationPart(value) {
  return String(value || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

function addressContainsPart(address, part) {
  const normalizedAddress = normalizeLocationPart(address)
  const normalizedPart = normalizeLocationPart(part)
  if (!normalizedAddress || !normalizedPart) return false
  return ` ${normalizedAddress} `.includes(` ${normalizedPart} `)
}

function distinctIdentityLabel(value, name, otherValue = '') {
  const label = String(value || '').trim()
  if (!label) return ''
  const normalized = normalizeLocationPart(label)
  if (normalized === normalizeLocationPart(name) || normalized === normalizeLocationPart(otherValue)) return ''
  return label
}

export function formatPlaceLocation({ address, city, state } = {}) {
  const parts = [address, city, state].map(value => String(value || '').trim()).filter(Boolean)
  if (!parts.length) return ''
  if (!address) return parts.join(', ')
  return parts.filter((part, index) => index === 0 || !addressContainsPart(address, part)).join(', ')
}

export function displayPlaceStyle(style, themeKey = ThemeKeys.PIZZA) {
  const normalized = normalizeEntityStyle(entityConfigForTheme(themeKey).entity, style)
  return normalized && normalized !== 'Unknown' ? normalized : ''
}

export function displayEditorialStatus(status) {
  const normalized = String(status || '').trim().toLowerCase()
  if (normalized.startsWith('golden')) return "Anthony's Pick"
  if (normalized.startsWith('visited')) return 'Anthony reviewed'
  return ''
}

export function placePageTitle(placeName, brandName) {
  const name = String(placeName || '').trim()
  const brand = String(brandName || '').trim()
  if (name && brand) return `${name} | ${brand}`
  return name || brand || 'Place details'
}

export function normalizeExternalUrl(value) {
  const raw = String(value || '').trim()
  if (!raw || /^javascript:/i.test(raw)) return null
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(candidate)
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch (error) {
    return null
  }
}

async function readOptionalDetailData(queryFactory, label) {
  try {
    return await readSupabase(queryFactory)
  } catch (error) {
    // Photos and successor metadata improve a detail page but are not part of
    // the canonical record. Keep the page usable when either side table is
    // unavailable or briefly fails.
    console.warn(`[PlaceDetailPage] Optional ${label} lookup failed:`, error)
    return { data: null, error }
  }
}

const photoUrl = storagePath => {
  if (!storagePath) return null
  const { data } = supabase.storage.from('review-photos').getPublicUrl(storagePath)
  return data?.publicUrl || null
}

export default function PlaceDetailPage({ themeKey = ThemeKeys.PIZZA }) {
  const { id } = useParams()
  const { theme } = useTheme()
  const entity = entityConfigForTheme(themeKey)
  const table = entity.table
  const [place, setPlace] = useState(null)
  const [replacementPlace, setReplacementPlace] = useState(null)
  const [photos, setPhotos] = useState([])
  const [state, setState] = useState('loading')
  const [retryToken, setRetryToken] = useState(0)
  const [returnPath] = useState(() => {
    const saved = readMapReturnState()
    return mapReturnPath(saved?.pathname === entity.publicRoute ? saved : null, entity.publicRoute)
  })
  const themeStyles = {
    '--app-bg': theme.palette.bg,
    '--app-card': theme.palette.card,
    '--app-text': theme.palette.text,
    '--app-text-muted': theme.palette.mutedText,
    '--app-border': theme.palette.border,
    '--app-accent': theme.palette.accent,
    '--detail-accent': theme.palette.accent,
  }

  useEffect(() => {
    let active = true
    async function load() {
      setState('loading')
      setPhotos([])
      setReplacementPlace(null)
      const placeSelect = isLegacyPublicSchema(supabase.from, table)
        ? publicPlaceLegacyDetailSelectForTable(table)
        : publicPlaceDetailSelectForTable(table)
      let placeResult = await readSupabase(() => supabase
        .from(table)
        .select(placeSelect)
        .eq('id', id)
        .maybeSingle())

      // Search already supports older public schemas. Direct links need the
      // same compatibility so a missing lifecycle migration does not make a
      // valid place appear to be missing.
      if (placeResult.error && isMissingPublicColumnError(placeResult.error)) {
        markLegacyPublicSchema(supabase.from, table)
        placeResult = await readSupabase(() => supabase
          .from(table)
          .select(publicPlaceLegacyDetailSelectForTable(table))
          .eq('id', id)
          .maybeSingle())
      }

      const { data, error } = placeResult
      if (!active) return
      if (error || !data) {
        setState(error ? 'error' : 'missing')
        return
      }
      setPlace(data)
      // Restaurant information is useful immediately; photos and successor
      // metadata should never hold it behind a loading screen.
      setState('ready')

      const replacementId = data.lifecycle_replaced_by_id || data.lifecycleReplacedById
      const replacementRequest = replacementId
        ? readOptionalDetailData(() => supabase
          .from(table)
          .select('id, name, address, state')
          .eq('id', replacementId)
          .maybeSingle(), 'replacement')
        : Promise.resolve({ data: null })

      const [photoResult, replacementResult] = await Promise.all([
        readOptionalDetailData(() => supabase
          .from('review-photos')
          .select('id, storage_path, sort_order')
          .eq('entity_type', entity.entity)
          .eq('place_id', id)
          .order('sort_order', { ascending: true }), 'photo'),
        replacementRequest,
      ])
      if (!active) return
      setReplacementPlace(replacementResult?.data || null)
      setPhotos((photoResult?.data || []).map(photo => ({
        id: photo.id,
        publicUrl: photoUrl(photo.storage_path),
        sortOrder: photo.sort_order,
      })).filter(photo => photo.publicUrl))
    }

    load().catch(() => active && setState('error'))
    return () => { active = false }
  }, [entity.entity, id, table, themeKey, retryToken])

  useEffect(() => {
    if (state !== 'ready' || !place) return undefined
    const previousTitle = document.title
    document.title = placePageTitle(place.name, theme.brandName)
    return () => {
      document.title = previousTitle
    }
  }, [place, state, theme.brandName])

  if (state === 'loading') {
    return (
      <main className="place-detail-state place-detail-state--loading" style={themeStyles} aria-busy="true">
        <div className="place-detail-skeleton" role="status" aria-live="polite">
          <span className="place-detail-skeleton__eyebrow">{theme.brandName}</span>
          <span className="place-detail-skeleton__title" />
          <span className="place-detail-skeleton__line" />
          <span className="place-detail-skeleton__line place-detail-skeleton__line--short" />
          <p>Loading place details...</p>
        </div>
      </main>
    )
  }
  if (state === 'error' || state === 'missing' || !place) {
    return (
      <main className="place-detail-state" style={themeStyles}>
        <h1>{state === 'error' ? 'Couldn’t load this place' : 'Place not found'}</h1>
        {state === 'error' ? <><p>Check your connection and try again.</p><button className="place-detail__action" type="button" onClick={() => setRetryToken(value => value + 1)}>Try again</button></> : null}
        <Link to={entity.publicRoute}>Back to the map</Link>
      </main>
    )
  }

  const location = formatPlaceLocation(place)
  const mapsUrl = buildGoogleMapsUrl({ ...place, type: entity.entity })
  const websiteUrl = normalizeExternalUrl(place.website_url)
  const menuUrl = normalizeExternalUrl(place.menu_url)
  const lifecycleStatus = normalizeLifecycleStatus(place.lifecycle_status || place.lifecycleStatus)
  const lifecycle = lifecycleCopy(lifecycleStatus)
  const displayStyle = displayPlaceStyle(place.style, themeKey)
  const editorialStatus = displayEditorialStatus(place.status)
  const brand = distinctIdentityLabel(place.brand, place.name)
  const operator = distinctIdentityLabel(place.operator, place.name, brand)
  const replacementId = place.lifecycle_replaced_by_id || place.lifecycleReplacedById
  const replacementHref = replacementId
    ? `${entity.placeRoute}/${encodeURIComponent(String(replacementId))}`
    : null
  const replacementLocation = replacementPlace ? formatPlaceLocation(replacementPlace) : ''
  const phone = normalizePhone(place.phone)
  const phoneUrl = phoneHref(phone)
  const formattedHours = formatHours(place.hours)
  const hoursEntries = formatHoursEntries(place.hours)

  return (
    <main className="place-detail" style={themeStyles}>
      <header className="place-detail__header">
        <Link className="place-detail__back" to={returnPath}>Back to map</Link>
        <span className="place-detail__eyebrow">{theme.brandName}</span>
      </header>
      <article className="place-detail__card">
        <div className="place-detail__hero">
          <div>
            <h1>{place.name}</h1>
            {location ? <p className="place-detail__location">{location}</p> : null}
          </div>
          <div className="place-detail__badges">
            {displayStyle ? <span>{displayStyle}</span> : null}
            {(place.price_range || place.price) ? <span>{place.price_range || place.price}</span> : null}
            {editorialStatus ? <span>{editorialStatus}</span> : null}
          </div>
        </div>
        {lifecycle ? (
          <section className={`place-detail__lifecycle place-detail__lifecycle--${lifecycleStatus}`} aria-label={lifecycle.label}>
            <strong>{lifecycle.label}</strong>
            <p>{lifecycle.message}</p>
            {lifecycleStatus === 'replaced' ? (
              <div className="place-detail__replacement">
                <strong>{replacementCopy(replacementPlace?.name, replacementId, place.name)}</strong>
                {replacementLocation ? <span className="place-detail__replacement-location">{replacementLocation}</span> : null}
                {replacementHref ? <Link to={replacementHref}>View current place</Link> : null}
              </div>
            ) : null}
          </section>
        ) : null}
        {displayPlaceRating(place.rating) !== null ? <p className="place-detail__rating">★ {displayPlaceRating(place.rating).toFixed(1)}</p> : null}
        {photos.length ? <ReviewGallery photos={photos} placeName={place.name} /> : null}
        {(phone || websiteUrl || menuUrl || place.hours || location) ? (
          <dl className="place-detail__facts">
            {location ? <><dt>Address</dt><dd>{location}</dd></> : null}
            {brand ? <><dt>Brand</dt><dd>{brand}</dd></> : null}
            {operator ? <><dt>Operator</dt><dd>{operator}</dd></> : null}
            {phone && phoneUrl ? <><dt>Phone</dt><dd><a href={phoneUrl}>{phone}</a></dd></> : null}
            {formattedHours ? <><dt>Hours</dt><dd>{hoursEntries.length ? (
              <ul className="place-detail__hours" aria-label="Opening hours">
                {hoursEntries.map(({ label, value }, index) => (
                  <li key={`${label}-${index}`}>
                    {label ? <strong>{label}</strong> : null}<span>{value}</span>
                  </li>
                ))}
              </ul>
            ) : formattedHours}</dd></> : null}
          </dl>
        ) : null}
        <div className="place-detail__actions">
          <a className="place-detail__action place-detail__action--primary" href={mapsUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
          {phoneUrl ? <a className="place-detail__action" href={phoneUrl}>Call restaurant</a> : null}
          {websiteUrl ? <a className="place-detail__action" href={websiteUrl} target="_blank" rel="noopener noreferrer">Official website</a> : null}
          {menuUrl ? <a className="place-detail__action" href={menuUrl} target="_blank" rel="noopener noreferrer">View menu</a> : null}
        </div>
      </article>
    </main>
  )
}
