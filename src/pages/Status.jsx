import { useEffect, useState } from 'react'
import { api } from '../api'

export default function Status() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  // load now, then every 3 seconds, so a failover appears by itself
  useEffect(() => {
    const load = () =>
      api('/admin/system-status')
        .then((d) => { setData(d); setError('') })
        .catch((e) => setError(e.message))
    load()
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [])

  const table = (title, head, rows) => (
    <div className="mt-6 overflow-x-auto rounded-xl bg-white p-6 shadow-md">
      <h2 className="text-xl font-bold text-gray-800">{title}</h2>
      <table className="mt-3 w-full text-left text-gray-700">
        <thead>
          <tr>{head.map((h) => <th key={h} className="py-2">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t">
              {r.map((cell, i) => <td key={i} className="py-2">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-bold text-gray-800">System Status</h1>
      {error && <p className="mt-3 text-red-500">{error}</p>}
      {data && table('Shard 1 replica set', ['Port', 'Role'], data.members.map((m) => [m.port, m.state]))}
      {data && table('Shards', ['Name', 'Servers'], data.shards.map((s) => [s.id, s.host]))}
    </div>
  )
}
