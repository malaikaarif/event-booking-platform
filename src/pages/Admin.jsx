import { useEffect, useState } from 'react'
import { api } from '../api'

// one plain table: title, column names, rows
function Table({ title, head, rows }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-white p-5 shadow-md">
      <h2 className="text-lg font-bold text-gray-800">{title}</h2>
      <table className="mt-3 w-full text-left text-sm text-gray-700">
        <thead>
          <tr>{head.map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((cell, j) => <td key={j} className="py-2 pr-3">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const money = (n) => `Rs. ${n.toLocaleString()}`

export default function Admin() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // summary comes from the materialized view; the others are live aggregations
  const load = () =>
    Promise.all([
      api('/admin/summary?limit=5'),
      api('/admin/analytics/revenue-by-category'),
      api('/admin/analytics/bookings-by-city'),
      api('/admin/analytics/occupancy?limit=5'),
      api('/admin/analytics/peak-hours'),
    ])
      .then(([summary, category, city, occupancy, hours]) => {
        setData({ summary, category, city, occupancy, hours })
        setError('')
      })
      .catch((e) => setError(e.message))

  useEffect(() => { load() }, [])

  // rebuild the materialized view, then read everything again
  const refresh = async () => {
    setBusy(true)
    try {
      await api('/admin/refresh-summary', { method: 'POST' })
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  const totals = data?.summary.totals
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-gray-800">Admin Dashboard</h1>
      {error && <p className="mt-3 text-red-500">{error}</p>}
      {data && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button onClick={refresh} disabled={busy} className="rounded-lg bg-purple-600 px-5 py-2 text-white hover:bg-purple-700 disabled:opacity-50">
              {busy ? 'Refreshing...' : 'Refresh summary'}
            </button>
            <span className="text-sm text-gray-500">
              {totals.refreshedAt ? `Summary last refreshed: ${new Date(totals.refreshedAt).toLocaleString()}` : 'Summary is empty. Click Refresh.'}
            </span>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[['Bookings', totals.bookings.toLocaleString()], ['Tickets sold', totals.ticketsSold.toLocaleString()], ['Revenue', money(totals.revenue)]].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-white p-5 shadow-md">
                <p className="text-sm text-gray-400">{label}</p>
                <p className="text-2xl font-bold text-purple-600">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Table title="Top events (summary)" head={['Event', 'Tickets', 'Revenue']}
              rows={data.summary.topEvents.map((e) => [e.title, e.ticketsSold, money(e.revenue)])} />
            <Table title="Revenue by category" head={['Category', 'Tickets', 'Revenue']}
              rows={data.category.map((c) => [c.category, c.ticketsSold, money(c.revenue)])} />
            <Table title="Bookings by city" head={['City', 'Bookings', 'Revenue']}
              rows={data.city.map((c) => [c.city, c.bookings, money(c.revenue)])} />
            <Table title="Fullest events" head={['Event', 'Sold', 'Occupancy']}
              rows={data.occupancy.map((e) => [e.title, `${e.ticketsSold}/${e.capacity}`, `${e.occupancyPercent}%`])} />
            <Table title="Peak booking hours" head={['Hour', 'Bookings', 'Tickets']}
              rows={data.hours.slice(0, 5).map((h) => [`${h.hour}:00`, h.bookings, h.ticketsSold])} />
          </div>
        </>
      )}
    </div>
  )
}
