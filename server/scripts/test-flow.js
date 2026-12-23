// Full booking flow against the running API (npm start must be running):
// book, my bookings, price check, SEAT_TAKEN with rollback, cancel by the wrong user, cancel, cancel again.
//   node scripts/test-flow.js
import { ALL_SEATS, priceBooking, priceTiers } from "../src/pricing.js";

const API = process.env.API ?? "http://localhost:3000/api";
async function call(path, { method = "GET", token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); if (!ok) failed++; };
const login = async (email, password) => (await call("/auth/login", { method: "POST", body: { email, password } })).data.token;

const demo = await login("customer@evento.test", "customer123");
const other = await login("user0001@evento.test", "password123");
check("login works for two customers", !!demo && !!other);

// a normal UI event (it has plenty of free seats)
const list = await call("/events?category=Tech&city=Islamabad&limit=100");
const ev = list.data.items.find((e) => e.title === "Tech Summit 2026");
check("event list finds Tech Summit 2026", !!ev);
const eventId = ev.id;
const startSeats = await call(`/events/${eventId}/seats`);
const free = ALL_SEATS.filter((s) => !startSeats.data.taken.includes(s));
const pair = [free.find((s) => ["A", "B"].includes(s[0])) ?? free[0], free.find((s) => !["A", "B"].includes(s[0]))]; // one VIP seat if possible, one regular
const start = startSeats.data.seatsAvailable;
console.log(`Using seats ${pair.join(", ")}; seats available before: ${start}\n`);

// 1. book two seats, server calculates the total
const b1 = await call("/bookings", { method: "POST", token: demo, body: { eventId, seats: pair, payment: { method: "jazzcash" } } });
const expected = priceBooking(priceTiers(ev.price), pair).totalAmount;
check("book 2 seats -> 201", b1.status === 201, `status ${b1.status} ${b1.data.error ?? ""}`);
check("server total matches the UI rules (VIP x1.5 + Rs. 50 per seat)", b1.data.total === expected, `got ${b1.data.total}, expected ${expected}`);
const bookingId = b1.data.bookingId;

// 2. my bookings and seat map
const mine = await call("/bookings/mine", { token: demo });
check("my bookings lists the new booking first", mine.data[0]?.bookingId === bookingId && mine.data[0]?.status === "confirmed");
const afterBook = await call(`/events/${eventId}/seats`);
check("both seats now show as taken", pair.every((s) => afterBook.data.taken.includes(s)));
check("seat counter went down by 2", afterBook.data.seatsAvailable === start - 2, `${afterBook.data.seatsAvailable}`);

// 3. another user wants one of the same seats: unique index must refuse, and the counter must roll back
const clash = await call("/bookings", { method: "POST", token: other, body: { eventId, seats: [pair[0]], payment: { method: "card" } } });
check("same seat by another user -> 409 SEAT_TAKEN", clash.status === 409 && clash.data.error === "SEAT_TAKEN", `status ${clash.status} ${clash.data.error ?? ""}`);
const afterClash = await call(`/events/${eventId}/seats`);
check("rollback: counter unchanged after the failed booking", afterClash.data.seatsAvailable === start - 2, `${afterClash.data.seatsAvailable}`);

// 4. somebody else cannot cancel it
const steal = await call(`/bookings/${bookingId}/cancel`, { method: "POST", token: other });
check("other user cancelling it -> 404", steal.status === 404, `status ${steal.status}`);

// 5. owner cancels: seats are released and returned to the counter
const cancel = await call(`/bookings/${bookingId}/cancel`, { method: "POST", token: demo });
check("owner cancels -> 200", cancel.status === 200, `status ${cancel.status} ${cancel.data.error ?? ""}`);
const afterCancel = await call(`/events/${eventId}/seats`);
check("seats are free again", pair.every((s) => !afterCancel.data.taken.includes(s)));
check("counter is back to the start value", afterCancel.data.seatsAvailable === start, `${afterCancel.data.seatsAvailable}`);
const again = await call(`/bookings/${bookingId}/cancel`, { method: "POST", token: demo });
check("cancel twice -> 409 ALREADY_CANCELLED", again.status === 409 && again.data.error === "ALREADY_CANCELLED", `status ${again.status} ${again.data.error ?? ""}`);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll flow checks passed.");
process.exit(failed ? 1 : 0);