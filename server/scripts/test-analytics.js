// Checks every report against totals calculated here in JavaScript (npm start must be running):
//   npm run test:analytics
import { MongoClient } from "mongodb";

const API = process.env.API ?? "http://localhost:3000/api";
const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db();

let token;
async function call(path, method = "GET", body) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) failed++; };
const sum = (list, field) => list.reduce((t, x) => t + x[field], 0);

token = (await call("/auth/login", "POST", { email: "admin@evento.test", password: "admin12345" })).data.token;
check("admin login", !!token);

const confirmed = await db.collection("bookings").find({ status: "confirmed" }).toArray();
const revenue = sum(confirmed, "totalAmount");
const tickets = sum(confirmed, "quantity");
const eventCount = await db.collection("events").countDocuments();
check("seed data is present", confirmed.length > 0 && eventCount > 0);

for (const name of ["revenue-by-category", "bookings-by-city", "peak-hours", "revenue-by-month"]) {
  const r = await call(`/admin/analytics/${name}`);
  check(`${name}: revenue and tickets match the bookings`, r.status === 200 && sum(r.data, "revenue") === revenue && sum(r.data, "ticketsSold") === tickets);
}
const top = await call("/admin/analytics/top-events");
check("top-events: 5 rows, most tickets sold first", top.status === 200 && top.data.length === 5 && top.data.every((e, i) => i === 0 || top.data[i - 1].ticketsSold >= e.ticketsSold));
const occ = await call("/admin/analytics/occupancy");
check("occupancy: percentages are correct", occ.status === 200 && occ.data.length > 0 && occ.data.every((e) => Math.abs(e.occupancyPercent - (e.ticketsSold / e.capacity) * 100) < 0.01));
for (const name of ["peak-booking-hours", "average-ratings", "top-spenders"]) {
  const r = await call(`/admin/analytics/${name}`);
  check(`${name}: returns data`, r.status === 200 && r.data.length > 0);
}
check("bad limit is refused", (await call("/admin/analytics/top-events?limit=abc")).status === 400);

const first = await call("/admin/refresh-summary", "POST");
const second = await call("/admin/refresh-summary", "POST");
check("refresh twice works", first.status === 200 && second.status === 200 && second.data.events === eventCount);
const s = await call("/admin/summary");
check("summary totals match after two refreshes (nothing doubled)", s.status === 200 && s.data.totals.revenue === revenue && s.data.totals.ticketsSold === tickets && s.data.totals.events === eventCount);

const hidden = await db.collection("publicEvents").countDocuments({ $or: [{ status: { $ne: "published" } }, { organizerId: { $exists: true } }] });
const published = await db.collection("events").countDocuments({ status: "published" });
check("publicEvents view: only published events, no organizerId", hidden === 0 && (await db.collection("publicEvents").countDocuments()) === published);

await client.close();
console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll analytics checks passed.");
process.exit(failed ? 1 : 0);
