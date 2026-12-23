import { useEffect, useState } from 'react'
import { api } from '../api'
import { useSearchParams } from 'react-router-dom'
import { categories } from '../data/events'
import EventCard from '../components/EventCard'

export default function Events() {
  const [params] = useSearchParams() // words and category sent from the Home page
  const [search, setSearch] = useState(params.get('q') || '')
  const [category, setCategory] = useState(params.get('category') || 'All')
  const [sort, setSort] = useState('date')

  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0 })
  const [error, setError] = useState('')

  useEffect(() => {
    let old = false // ignore a slow answer to an earlier search
    const query = new URLSearchParams({ sort, category, page, limit: 24 })
    if (search.trim()) query.set('q', search.trim())
    api(`/events?${query}`)
      .then((d) => { if (!old) { setData(d); setError('') } })
      .catch((e) => !old && setError(e.message))
    return () => { old = true }
  }, [search, category, sort, page])

  const filtered = data.items
  const pages = Math.max(1, Math.ceil(data.total / 24))

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-gray-800">All Events</h1>
      <p className="mt-1 text-gray-500">Find something you will love.</p>

      {/* Search and sort */}
      <div className="mt-6 flex flex-col gap-4 md:flex-row">
        <input
          type="text"
          placeholder="Search events..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          className="flex-1 rounded-lg border border-gray-300 bg-white px-4 py-3 outline-none focus:border-purple-500"
        />
        <select
          value={sort}
          onChange={(e) => { setSort(e.target.value); setPage(1) }}
          className="rounded-lg border border-gray-300 bg-white px-4 py-3 outline-none focus:border-purple-500"
        >
          <option value="date">Sort: Soonest</option>
          <option value="low">Sort: Price Low to High</option>
          <option value="high">Sort: Price High to Low</option>
        </select>
      </div>

      {/* Category buttons */}
      <div className="mt-6 flex flex-wrap gap-3">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => { setCategory(cat); setPage(1) }}
            className={
              category === cat
                ? 'rounded-full bg-purple-600 px-5 py-2 text-white'
                : 'rounded-full border border-purple-300 bg-white px-5 py-2 text-purple-700 hover:bg-purple-100'
            }
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Results */}
      <p className="mt-6 text-sm text-gray-500">
        {error || `Showing ${filtered.length} of ${data.total} events`}
      </p>

      {filtered.length > 0 ? (
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
      ) : (
        <div className="mt-16 text-center">
          <div className="text-6xl">😕</div>
          <h3 className="mt-3 text-xl font-bold text-gray-700">No events found</h3>
          <p className="text-gray-500">Try a different search or category.</p>
        </div>
      )}

      <div className="mt-8 flex items-center justify-center gap-4">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-purple-300 px-4 py-2 text-purple-700 disabled:opacity-40">Previous</button>
        <span className="text-sm text-gray-500">Page {page} of {pages}</span>
        <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-purple-300 px-4 py-2 text-purple-700 disabled:opacity-40">Next</button>
      </div>
    </div>
  )
}