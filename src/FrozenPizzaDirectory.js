// src/FrozenPizzaDirectory.js
import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import { DEFAULT_THEME_KEY } from './themes/siteTheme'
import { frozenTacosFallback } from './data/frozenTacos'
import { entityConfigForTheme } from './config/entityConfig'
import './FrozenPizzaDirectory.css'

export default function FrozenPizzaDirectory({ filters, theme, themeKey = DEFAULT_THEME_KEY }) {
  const [pizzas, setPizzas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [sortConfig, setSortConfig] = useState({ key: 'Brand', direction: 'asc' })

  useEffect(() => {
    setSortConfig({ key: 'Brand', direction: 'asc' })
  }, [themeKey])

  useEffect(() => {
    async function fetchPizzas() {
      setLoading(true)
      const entity = entityConfigForTheme(themeKey || DEFAULT_THEME_KEY)
      const table = entity.frozenTable
      const fallbackRows = entity.entity === 'taco' ? frozenTacosFallback : []

      const canQuery = typeof supabase?.from === 'function'
      let data = null
      let error = null

      if (canQuery) {
        try {
          const fromResult = supabase.from(table)
          if (fromResult && typeof fromResult.select === 'function') {
            const selectResult = fromResult.select('*')
            if (selectResult && typeof selectResult.order === 'function') {
              const response = await selectResult.order('Brand', { ascending: true })
              data = response?.data ?? null
              error = response?.error ?? null
            } else {
              const response = await selectResult
              data = response?.data ?? response ?? null
              error = response?.error ?? null
            }
          } else {
            error = new Error('Query builder missing select method')
          }
        } catch (err) {
          error = err
        }
      }

      if (!canQuery || error) {
        setPizzas(fallbackRows)
        setError(canQuery ? error : null)
      } else {
        const normalized = (data || []).map(p => ({
          ...p,
          Type: p.Type === 'Standard' || p.Type === 'Traditional' ? 'Standard Round' : p.Type,
        }))
        if (normalized.length === 0 && entity.entity === 'taco') {
          setPizzas(frozenTacosFallback)
          setError(null)
        } else {
          setPizzas(normalized)
          setError(null)
        }
      }
      setLoading(false)
    }
    fetchPizzas()
  }, [themeKey])

  // sort first
  const sortedPizzas = useMemo(() => {
    const { key, direction } = sortConfig
    return [...pizzas].sort((a, b) => {
      let aVal = a[key] ?? ''
      let bVal = b[key] ?? ''
      if (typeof aVal === 'string') {
        aVal = aVal.toLowerCase()
      }
      if (typeof bVal === 'string') {
        bVal = bVal.toLowerCase()
      }
      if (aVal < bVal) return direction === 'asc' ? -1 : 1
      if (aVal > bVal) return direction === 'asc' ? 1 : -1
      return 0
    })
  }, [pizzas, sortConfig])

  // then filter by sidebar selections
  const displayedPizzas = useMemo(() => {
    return sortedPizzas.filter(p =>
      (filters.styles.length === 0 || filters.styles.includes(p.Type)) &&
      (filters.prices.length === 0 || filters.prices.includes(String(p.Price ?? '')))
    )
  }, [sortedPizzas, filters])

  const requestSort = key => {
    const sortable = ['Brand','Type','Price','Rating']
    if (!sortable.includes(key)) return
    setSortConfig(prev =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' }
    )
  }

  if (loading) return <div style={{ padding: '2rem', color: theme.palette.accent }}>Loading…</div>
  if (error)   return <div style={{ padding: '2rem', color: '#c0392b' }}>{theme.copy.errorPrefix}: {error.message}</div>
  if (displayedPizzas.length === 0)
    return <div style={{ padding: '2rem', color: theme.palette.mutedText }}>Nothing matches your filters.</div>

  const headers = ['Brand','Type','Price','Rating','Notes']

  return (
    <div
      className="frozen-directory"
      style={{
        width: '100%',
        height: '100%',
        '--frozen-directory-border': theme.palette.border,
        '--frozen-directory-card': theme.palette.card,
        '--frozen-directory-muted': theme.palette.mutedText,
        background: theme.palette.card,
        color: theme.palette.text,
        overflowY: 'auto',
        boxSizing: 'border-box',
      }}
    >
      <h2 style={{ color: theme.palette.accent, margin: '0 auto 1rem', textAlign: 'center' }}>
        {entityConfigForTheme(themeKey).frozenDirectoryTitle}
      </h2>
      <label className="frozen-directory__sort">
        Sort by
        <select
          value={`${sortConfig.key}:${sortConfig.direction}`}
          onChange={event => {
            const [key, direction] = event.target.value.split(':')
            setSortConfig({ key, direction })
          }}
        >
          <option value="Brand:asc">Brand: A to Z</option>
          <option value="Brand:desc">Brand: Z to A</option>
          <option value="Type:asc">Type: A to Z</option>
          <option value="Type:desc">Type: Z to A</option>
          <option value="Price:asc">Price: low to high</option>
          <option value="Price:desc">Price: high to low</option>
          <option value="Rating:desc">Rating: highest first</option>
          <option value="Rating:asc">Rating: lowest first</option>
        </select>
      </label>
      <ul className="frozen-directory__cards">
        {displayedPizzas.map((p, i) => (
          <li className="frozen-directory__card" key={p.id ?? i}>
            <h3>{p.Brand}</h3>
            {p.Type ? <p className="frozen-directory__type">{p.Type}</p> : null}
            <dl>
              <div><dt>Price</dt><dd>{p.Price ?? 'Not listed'}</dd></div>
              <div><dt>Rating</dt><dd>{p.Rating ?? 'Not rated'}</dd></div>
            </dl>
            {p.Notes ? <p className="frozen-directory__notes">{p.Notes}</p> : null}
          </li>
        ))}
      </ul>
      <table className="frozen-directory__table" style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1rem' }}>
        <thead>
          <tr>
            {headers.map(h => {
              const isSorted = sortConfig.key === h
              const arrow = isSorted
                ? sortConfig.direction === 'asc' ? '▲' : '▼'
                : ''
              const isSortable = h !== 'Notes'
              return (
                <th
                  key={h}
                  aria-sort={isSortable ? (isSorted ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                  style={{
                    textAlign: h === 'Price' || h === 'Rating' ? 'center' : 'left',
                    padding: '.5rem',
                    borderBottom: `1px solid ${theme.palette.border}`,
                    cursor: isSortable ? 'pointer' : 'default',
                    color: isSortable ? theme.palette.text : theme.palette.mutedText,
                    userSelect: 'none'
                  }}
                >
                  {isSortable ? <button type="button" className="frozen-directory__sort-button" onClick={() => requestSort(h)}>{h}<span aria-hidden="true"> {arrow}</span></button> : h}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {displayedPizzas.map((p, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${theme.palette.border}` }}>
              <td style={{ padding: '.5rem' }}>{p.Brand}</td>
              <td style={{ padding: '.5rem' }}>{p.Type}</td>
              <td style={{ padding: '.5rem', textAlign: 'center' }}>{p.Price}</td>
              <td style={{ padding: '.5rem', textAlign: 'center' }}>{p.Rating}</td>
              <td style={{ padding: '.5rem' }}>{p.Notes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
