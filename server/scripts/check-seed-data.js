// Offline check (no database needed): builds the demo data in memory and checks that
//   - every document passes the same validators the database will use
//   - seat claims, seat counters and booking totals are consistent
//   - the last-seat event has exactly one seat free
// Run:  npm run check:seed
import { ObjectId } from "mongodb";
import { generate, LAST_SEAT } from "./seed-data.js";
import { validators } from "./schemas.js";
import { ALL_SEATS, priceBooking, priceTiers, seatPrice } from "../src/pricing.js";

// ---- a small $jsonSchema checker (enough for the keywords we use) ----
function typeOk(bson, v) {
  switch (bson) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "date": return v instanceof Date && !isNaN(v);
    case "objectId": return v instanceof ObjectId;
    case "object": return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof ObjectId);
    case "array": return Array.isArray(v);
    default: return false;
  }
}
function validate(schema, v, path = "doc") {
  const errs = [];
  if (schema.bsonType && !typeOk(schema.bsonType, v)) return [`${path}: expected ${schema.bsonType}`];
  if (schema.enum && !schema.enum.includes(v)) errs.push(`${path}: "${v}" not in enum`);
  if (schema.minimum !== undefined && v < schema.minimum) errs.push(`${path}: below minimum`);
  if (schema.maximum !== undefined && v > schema.maximum) errs.push(`${path}: above maximum`);
  if (schema.minLength !== undefined && v.length < schema.minLength) errs.push(`${path}: too short`);
  if (schema.maxLength !== undefined && v.length > schema.maxLength) errs.push(`${path}: too long`);
  if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(`${path}: pattern mismatch (${v})`);
  if (schema.bsonType === "object") {
    for (const k of schema.required ?? []) if (v[k] === undefined) errs.push(`${path}.${k}: missing`);
    for (const [k, sub] of Object.entries(schema.properties ?? {})) if (v[k] !== undefined) errs.push(...validate(sub, v[k], `${path}.${k}`));
  }
  if (schema.bsonType === "array") {
    if (schema.minItems !== undefined && v.length < schema.minItems) errs.push(`${path}: too few items`);
    if (schema.maxItems !== undefined && v.length > schema.maxItems) errs.push(`${path}: too many items`);
    if (schema.items) v.forEach((x, i) => errs.push(...validate(schema.items, x, `${path}[${i}]`)));
  }
  return errs;
}

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
  if (!ok) failed++;
};

const hashes = { customer: "x", demoCustomer: "x", organizer: "x" };
const t0 = Date.now();
const d = generate({ hashes });
console.log(`Generated in ${Date.now() - t0} ms: ${d.users.length} users, ${d.events.length} events, ${d.bookings.length} bookings, ${d.seatClaims.length} seat claims, ${d.reviews.length} reviews\n`);

// 1. validators
for (const [name, docs] of [["users", d.users], ["events", d.events], ["bookings", d.bookings], ["seatClaims", d.seatClaims], ["reviews", d.reviews]]) {
  let bad = 0;
  let first = "";
  for (const doc of docs) {
    const errs = validate(validators[name].$jsonSchema, doc, name);
    if (errs.length) { bad++; first ||= errs[0]; }
  }
  check(`${name}: all ${docs.length} documents pass the validator`, bad === 0, first);
}

// 2. unique seat per event
const seen = new Set();
let dup = 0;
for (const c of d.seatClaims) {
  const k = `${c.eventId}-${c.seat}`;
  if (seen.has(k)) dup++;
  seen.add(k);
}
check("seatClaims: no seat claimed twice for one event (unique index would hold)", dup === 0, dup ? `${dup} duplicates` : "");

// 3. counters match claims
const claimsPerEvent = new Map();
for (const c of d.seatClaims) claimsPerEvent.set(c.eventId.toString(), (claimsPerEvent.get(c.eventId.toString()) ?? 0) + 1);
const badCounter = d.events.filter((e) => e.seatsAvailable !== e.capacity - (claimsPerEvent.get(e._id.toString()) ?? 0));
check("events: seatsAvailable = capacity - claimed seats, for every event", badCounter.length === 0, badCounter.length ? `${badCounter.length} wrong` : "");

// 4. bookings consistent with their seat claims, prices and quantity
const eventById = new Map(d.events.map((e) => [e._id.toString(), e]));
const claimsByBooking = new Map();
for (const c of d.seatClaims) claimsByBooking.set(c.bookingId.toString(), (claimsByBooking.get(c.bookingId.toString()) ?? 0) + 1);
let badBooking = 0;
for (const b of d.bookings) {
  const e = eventById.get(b.eventId.toString());
  const money = priceBooking(e.priceTiers, b.seats);
  const claims = claimsByBooking.get(b._id.toString()) ?? 0;
  const ok = b.quantity === b.seats.length && b.totalAmount === money.totalAmount && b.subtotal + b.serviceFee === b.totalAmount && claims === (b.status === "confirmed" ? b.quantity : 0) && b.payment.amount === b.totalAmount;
  if (!ok) badBooking++;
}
check("bookings: quantity, totals, payment amount and seat claims all agree", badBooking === 0, badBooking ? `${badBooking} wrong` : "");

// 5. only published events have bookings, and never in the past
const badEvent = d.bookings.filter((b) => eventById.get(b.eventId.toString()).status !== "published" || b.eventStartsAt <= new Date("2026-12-24"));
check("bookings: only for published events that start after 24 Dec 2026", badEvent.length === 0);

// 6. last seat event
const ls = d.lastSeatEvent;
const taken = d.seatClaims.filter((c) => c.eventId.equals(ls._id)).map((c) => c.seat);
const free = ALL_SEATS.filter((s) => !taken.includes(s));
check(`last-seat event: exactly one free seat (${LAST_SEAT})`, free.length === 1 && free[0] === LAST_SEAT && ls.seatsAvailable === 1, `free=${free.join(",")} counter=${ls.seatsAvailable}`);

// 7. UI events keep seats free, all events in the future
const base = d.events.slice(0, 8);
check("the 8 UI events each have at least 45 free seats", base.every((e) => e.seatsAvailable >= 45), base.map((e) => e.seatsAvailable).join(","));
check("every event starts after 24 Dec 2026", d.events.every((e) => e.startsAt > new Date("2026-12-24")));

// 8. pricing rules match the UI (VIP rows A and B = 1.5 x Regular, Rs. 50 fee per seat)
const t = priceTiers(2000);
check("pricing: Regular 2000, VIP 3000, seat A1 = VIP, seat C1 = Regular", t[1].price === 3000 && seatPrice(t, "A1") === 3000 && seatPrice(t, "C1") === 2000);
const m = priceBooking(t, ["A1", "C1"]);
check("pricing: A1 + C1 = 5000 + Rs. 100 fee = 5100", m.subtotal === 5000 && m.serviceFee === 100 && m.totalAmount === 5100);

// 9. same seed gives the same content
const d2 = generate({ hashes });
const sig = (x) => x.events.slice(0, 50).map((e) => e.title + e.startsAt.toISOString() + e.priceTiers[0].price).join("|");
check("deterministic: a second run gives the same event content", sig(d) === sig(d2));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
