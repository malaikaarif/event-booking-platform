import { useParams, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { api } from '../api'

export default function EventDetail() {
  const { id } = useParams()
  const [event, setEvent] = useState(null)
  const [related, setRelated] = useState([])
  const [error, setError] = useState('')
  const [reviews, setReviews] = useState([])
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [message, setMessage] = useState('')

  const loadReviews = () => api(`/events/${id}/reviews`).then(setReviews).catch(() => {})

  const addReview = async (e) => {
    e.preventDefault()
    if (!localStorage.getItem('token')) return setMessage('Please log in to write a review.')
    try {
      await api(`/events/${id}/reviews`, { method: 'POST', body: { rating, comment } })
      setComment('')
      setMessage('Thank you for your review!')
      setEvent(await api(`/events/${id}`)) // new average and count
      loadReviews()
    } catch (ex) {
      setMessage(ex.message) // e.g. already reviewed
    }
  }

  useEffect(() => {
    setEvent(null)
    setError('')
    setReviews([])
    setMessage('')
    loadReviews()
    api(`/events/${id}`)
      .then((e) => {
        setEvent(e)
        return api(`/events?category=${e.category}&limit=3`)
      })
      .then((d) => setRelated(d.items.filter((e) => e.id !== id).slice(0, 2)))
      .catch((e) => setError(e.message))
  }, [id])

  if (!event) {
    return (
      <div className="mt-20 text-center">
                <h2 className="mt-3 text-2xl font-bold text-gray-700">{error || 'Loading...'}</h2>
        <Link to="/events" className="mt-4 inline-block text-purple-600 hover:underline">
          ← Back to events
        </Link>
      </div>
    )
  }

  const info = [
    { icon: '📅', label: 'Date', value: event.date },
    { icon: '⏰', label: 'Time', value: event.time },
    { icon: '📍', label: 'Venue', value: event.venue },
    { icon: '🏷️', label: 'Category', value: event.category },
  ]

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link to="/events" className="text-sm text-purple-600 hover:underline">
        ← Back to events
      </Link>

      <div className="mt-4 grid gap-8 lg:grid-cols-3">
        {/* Left side */}
        <div className="lg:col-span-2">
          <img
            src={event.image}
            alt={event.title}
            className="h-80 w-full rounded-xl object-cover shadow-md"
          />

          <span className="mt-6 inline-block rounded-full bg-purple-100 px-3 py-1 text-sm font-semibold text-purple-700">
            {event.category}
          </span>
          <h1 className="mt-3 text-3xl font-bold text-gray-800">{event.title}</h1>

          <h2 className="mt-6 text-xl font-bold text-gray-800">About this event</h2>
          <p className="mt-2 text-gray-600">{event.description}</p>
          <p className="mt-2 text-gray-600">
            Doors open 30 minutes early. Please bring a valid ID and your ticket.
            Food and drinks will be available at the venue.
          </p>

          {/* Reviews */}
          <h2 className="mt-8 text-xl font-bold text-gray-800">Reviews</h2>
          <p className="mt-2 text-gray-600">
            {event.ratingCount ? `★ ${event.ratingAvg} from ${event.ratingCount} reviews` : 'No reviews yet'}
          </p>

          <form onSubmit={addReview} className="mt-4 space-y-3 rounded-lg bg-white p-4 shadow-sm">
            <select value={rating} onChange={(e) => setRating(Number(e.target.value))} className="rounded-lg border border-gray-300 px-3 py-2">
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
            </select>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder="Write your review..." className="w-full rounded-lg border border-gray-300 px-3 py-2" />
            <button type="submit" className="rounded-lg bg-purple-600 px-5 py-2 text-white hover:bg-purple-700">Add Review</button>
            {message && <p className="text-sm text-purple-700">{message}</p>}
          </form>

          <div className="mt-4 space-y-4">
            {reviews.slice(0, 10).map((r) => (
              <div key={r.id} className="rounded-lg bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-gray-800">{r.name}</span>
                  <span className="text-yellow-500">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                </div>
                <p className="mt-1 text-gray-600">{r.comment}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right side: booking card */}
        <div className="h-fit rounded-xl bg-white p-6 shadow-lg lg:sticky lg:top-24">
          <p className="text-sm text-gray-500">Ticket price</p>
          <p className="text-3xl font-bold text-purple-600">Rs. {event.price}</p>

          <div className="mt-5 space-y-3 border-t pt-5">
            {info.map((i) => (
              <div key={i.label} className="flex items-start gap-3">
                <span className="text-xl">{i.icon}</span>
                <div>
                  <p className="text-xs text-gray-400">{i.label}</p>
                  <p className="font-medium text-gray-800">{i.value}</p>
                </div>
              </div>
            ))}
          </div>

          <Link
            to={`/seats/${event.id}`}
            className="mt-6 block rounded-lg bg-purple-600 py-3 text-center font-semibold text-white hover:bg-purple-700"
          >
            Select Seats
          </Link>
        </div>
      </div>

      {/* Related events */}
      {related.length > 0 && (
        <div className="mt-14">
          <h2 className="mb-4 text-xl font-bold text-gray-800">You may also like</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((e) => (
              <Link
                key={e.id}
                to={`/events/${e.id}`}
                className="flex overflow-hidden rounded-xl bg-white shadow-md hover:shadow-xl"
              >
                <img src={e.image} alt={e.title} className="h-28 w-28 object-cover" />
                <div className="p-3">
                  <h3 className="font-bold text-gray-800">{e.title}</h3>
                  <p className="text-sm text-gray-500">{e.date}</p>
                  <p className="font-semibold text-purple-600">Rs. {e.price}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}