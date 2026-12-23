# Query optimization with explain()

Before = forced collection scan. After = the planner uses the index.

## Events by city and category, sorted by date (events)

| | Before | After |
|---|---|---|
| Stages | SORT, COLLSCAN | FETCH, IXSCAN |
| Index | none | city_1_category_1_startsAt_1 |
| Returned | 34 | 34 |
| Docs examined | 1000 | 34 |
| Keys examined | 0 | 34 |
| Time (ms) | 9 | 0 |

## My bookings, newest first (bookings)

| | Before | After |
|---|---|---|
| Stages | SORT, COLLSCAN | FETCH, IXSCAN |
| Index | none | userId_1_createdAt_-1 |
| Returned | 11 | 11 |
| Docs examined | 20035 | 11 |
| Keys examined | 0 | 11 |
| Time (ms) | 16 | 0 |

## Taken seats of one event (seatClaims)

| | Before | After |
|---|---|---|
| Stages | COLLSCAN | FETCH, IXSCAN |
| Index | none | eventId_1_seat_1 |
| Returned | 35 | 35 |
| Docs examined | 54042 | 35 |
| Keys examined | 0 | 35 |
| Time (ms) | 35 | 0 |
