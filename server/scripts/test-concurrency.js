// LAST-SEAT RACE: 20 different users try to book the same last seat at the same moment.
// Expected: exactly 1 booking succeeds (201), the other 19 are refused (409). No double booking.
// The backend must be running (npm start). It talks to the real API, so it also tests the full path.
//
//   npm run test:concurrency
//   (optional) API=http://localhost:3000/api   EVENT_ID=<id of another event with one seat left>
import { ALL_SEATS } from "../src/pricing.js";

const API = process.env.API ?? "http://localhost:3000/api";
const USERS = 20;

async function call(path, { method = "GET", token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

// 1. find the demo event (the seed script makes exactly one seat free)
let eventId = process.env.EVENT_ID;
if (!eventId) {
  const list = await call("/events?category=Music&city=Lahore&limit=100");
  eventId = list.data.items?.find((e) => e.title === "Last Seat Demo Night")?.id;
}
if (!eventId) {
  console.error('Could not find "Last Seat Demo Night". Is the server running, and did you run npm run seed?');
  process.exit(1);
}
const before = await call(`/events/${eventId}/seats`);
const free = ALL_SEATS.filter((s) => !before.data.taken.includes(s));
console.log(`Event ${eventId}: ${free.length} seat(s) free before the race: ${free.join(", ")}`);
if (free.length !== 1) {
  console.error("This test needs exactly 1 free seat. Run npm run seed again to reset the demo event.");
  process.exit(1);
}
const seat = free[0];

// 2. log in 20 customers
const tokens = await Promise.all(
  Array.from({ length: USERS }, async (_, i) => {
    const email = `user${String(i + 1).padStart(4, "0")}@evento.test`;
    const r = await call("/auth/login", { method: "POST", body: { email, password: "password123" } });
    if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status}`);
    return r.data.token;
  })
);
console.log(`${USERS} users logged in. Everybody books seat ${seat} now...`);

// 3. fire all requests at the same time
const t0 = Date.now();
const results = await Promise.all(
  tokens.map((token) => call("/bookings", { method: "POST", token, body: { eventId, seats: [seat], payment: { method: "card" } } }))
);
const ms = Date.now() - t0;

// 4. count the answers
const tally = {};
for (const r of results) {
  const key = r.status === 201 ? "201 booked" : `${r.status} ${r.data.error ?? "?"}`;
  tally[key] = (tally[key] ?? 0) + 1;
}
console.log(`\nAnswers after ${ms} ms:`);
for (const [k, v] of Object.entries(tally)) console.log(`  ${String(v).padStart(2)} x ${k}`);

// 5. check the database state through the API
const after = await call(`/events/${eventId}/seats`);
const winners = results.filter((r) => r.status === 201).length;
const refused = results.filter((r) => r.status === 409).length;
const seatTakenOnce = after.data.taken.filter((s) => s === seat).length === 1;
const counterOk = after.data.seatsAvailable === 0;

console.log(`\nSeat ${seat} taken once: ${seatTakenOnce}   seats available counter: ${after.data.seatsAvailable}`);
const pass = winners === 1 && refused === USERS - 1 && seatTakenOnce && counterOk;
console.log(pass ? "\nPASS: exactly one winner, no double booking." : "\nFAIL: check the numbers above.");
process.exit(pass ? 0 : 1);
