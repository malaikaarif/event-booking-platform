# Evento database design (database `evento`)

Written by Aleena. Every embed or reference choice has a reason, so it can be explained in the viva.

## Collections

| Collection | Sharded? | Holds |
|---|---|---|
| `users` | no | accounts: name, email, bcrypt hash, role |
| `events` | no | one document per event, with venue and price tiers inside |
| `bookings` | yes, hashed `userId` | one document per booking, with the payment inside |
| `seatClaims` | no | one document per booked seat |
| `reviews` | no | ratings and comments |
| `publicEvents` | view | published events only, `organizerId` hidden |

## Embed or reference, and why

| Choice | Decision | Reason |
|---|---|---|
| `events.venue` | **embedded** | Always read together with the event. Small. Belongs to one event only. |
| `events.priceTiers` | **embedded** | Two entries (Regular, VIP). Read with every event, never alone. |
| `bookings.payment` | **embedded** | Exactly one payment per booking. Never read without the booking. |
| `bookings.seats` | **embedded array** | Maximum 6 seat labels. Always read with the booking. |
| `events.organizerId` | **reference** | A user is shared and changes on its own. We do not copy a whole user into every event. |
| `bookings.userId`, `bookings.eventId` | **reference** | Users and events live and change independently. |
| `seatClaims` | **separate collection** | See "Why seatClaims" below. |
| `reviews` | **separate collection** | Grows without limit. An array inside `events` would grow toward the 16 MB document limit and slow every event read. |

## Copies on purpose (denormalization) and the trade-off

| Copy | Where | Why | Trade-off |
|---|---|---|---|
| `eventTitle`, `eventStartsAt`, `eventVenue`, `eventImageUrl`, `eventCity`, `eventCategory` | inside `bookings` | "My bookings" and revenue reports need no `$lookup`. Bookings are a sharded collection and events are not, so avoiding the lookup keeps queries on one shard. The booking also keeps the title it was bought under. | If an event is renamed, old bookings keep the old title. This is wanted: a ticket is a record of what was bought. |
| `ratingAvg`, `ratingCount` | inside `events` | The event list shows stars. Without these, every list request would aggregate all reviews. | Must be updated when a review is added. The seed script computes them. |

## Why `seatClaims`

Two people must never get the same seat. We use two guards:

1. **Counter guard**: `events.updateOne({ seatsAvailable: { $gte: n } }, { $inc: { seatsAvailable: -n } })`. The check and the change happen in one atomic step, so the counter never goes below zero. The validator also refuses a negative `seatsAvailable`.
2. **Seat guard**: a unique index on `seatClaims { eventId, seat }`. Even if the counter was wrong, a second claim for the same seat fails with a duplicate key error.

`seatClaims` is not sharded on purpose. A unique index on a sharded collection must contain the shard key. The seat rule is about `eventId` and `seat`, not `userId`, so sharding it by user would break the guarantee.

## The booking transaction (`POST /api/bookings`)

Inside one transaction (snapshot read, majority write):
1. read the event (price and seat count from one snapshot)
2. take the seats off the counter (conditional update)
3. insert one `seatClaims` document per seat
4. insert the booking

If any step fails, nothing is saved. `withTransaction` retries temporary errors (for example two buyers writing the same event at the same moment) by itself.
Cancel is the reverse in one transaction: mark the booking cancelled, delete its claims, give the seats back to the counter.

Why a replica set is needed: transactions use the oplog and snapshot reads, which only exist on replica sets.

## Sharding choice

`bookings` is sharded on **hashed `userId`**:
- "My bookings" filters by `userId`, so it goes to one shard only (targeted query).
- New users get random hash values, so writes spread evenly.
- A normal (ranged) key such as `createdAt` would send every new booking to the same shard.

A query without `userId` (for example all bookings of one event) must ask every shard (scatter-gather). That is acceptable because those are admin reports.

## Indexes and the reason for each

| Index | Why |
|---|---|
| `users { email }` unique | one account per email, fast login |
| `events { city, category, startsAt }` | filter by city and category, results already sorted by date |
| `events { title: text, description: text }` | the search box |
| `events { startsAt }` partial (published only) | small index for upcoming published events |
| `bookings { userId, createdAt: -1 }` | My bookings, newest first, also starts with the shard key |
| `seatClaims { eventId, seat }` unique | final guard against double booking, also finds taken seats of one event |
| `reviews { eventId, createdAt: -1 }` | latest reviews of an event |
| `reviews { eventId, userId }` unique | one review per user per event |

## Validation

Every collection has a `$jsonSchema` validator (`validationLevel: strict`, `validationAction: error`), see `server/scripts/schemas.js`. The database refuses a wrong type, a missing field, an unknown status, a seat label outside A1 to H10, or a negative seat counter.

## Changes compared with the project brief

- The view `publicEvents` hides only `organizerId`. `version` stays visible because the edit screen must send it back (optimistic concurrency).
- `bookings` also stores `eventCity` and `eventCategory`, for Iqra's reports without a lookup.
- Search (`?q=`) reads `events` directly, because `$text` does not work on a view. It applies the same rules as the view.
- Event images are local files in `public/images/` (the demo has no internet).
- Admin editing events: `PUT /api/events/:id` needs the `version` that was read. If another user saved first, the answer is 409 `VERSION_CONFLICT`.
