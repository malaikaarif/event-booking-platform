// Creates collections with validators, indexes and the publicEvents view.
// Safe to run again and again (idempotent): existing collections get collMod, indexes are re-checked.
// evento.bookings already exists on the cluster and is SHARDED, so it is never re-created, only collMod.
//
// Run from the server folder:   npm run setup
import { MongoClient } from "mongodb";
import { validators } from "./schemas.js";

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db();

const exists = (name) => db.listCollections({ name }).hasNext();

// create the collection with its validator, or update the validator if it exists
async function ensureCollection(name) {
  const options = { validator: validators[name], validationLevel: "strict", validationAction: "error" };
  if (await exists(name)) {
    await db.command({ collMod: name, ...options });
    console.log(`  ${name}: validator updated`);
  } else {
    await db.createCollection(name, options);
    console.log(`  ${name}: created`);
  }
}

console.log("Collections and validators");
for (const name of ["users", "events", "bookings", "seatClaims", "reviews"]) await ensureCollection(name);

// Indexes (no custom names, so they match any index that already exists, like users.email)
console.log("Indexes");
await db.collection("users").createIndexes([
  { key: { email: 1 }, unique: true }, // one account per email
]);
await db.collection("events").createIndexes([
  { key: { city: 1, category: 1, startsAt: 1 } }, // compound: filter by city and category, sorted by date (ESR rule)
  { key: { title: "text", description: "text" }, weights: { title: 3, description: 1 } }, // text search
  { key: { startsAt: 1 }, partialFilterExpression: { status: "published" } }, // partial: small index, only published events
]);
await db.collection("bookings").createIndexes([
  { key: { userId: 1, createdAt: -1 } }, // "My bookings", newest first (userId is also the shard key)
]);
await db.collection("seatClaims").createIndexes([
  { key: { eventId: 1, seat: 1 }, unique: true }, // the final guard against double booking
]);
await db.collection("reviews").createIndexes([
  { key: { eventId: 1, createdAt: -1 } },
  { key: { eventId: 1, userId: 1 }, unique: true }, // one review per user per event
]);

// View: what the public may see (published events, without the organizer's id)
// "version" stays visible because the edit screen needs it for optimistic concurrency
console.log("View");
if (await exists("publicEvents")) {
  console.log("  publicEvents: already exists");
} else {
  await db.createCollection("publicEvents", {
    viewOn: "events",
    pipeline: [{ $match: { status: "published" } }, { $project: { organizerId: 0 } }],
  });
  console.log("  publicEvents: created");
}

for (const name of ["users", "events", "bookings", "seatClaims", "reviews"]) {
  const idx = await db.collection(name).indexes();
  console.log(`${name}: ${idx.map((i) => i.name).join(", ")}`);
}
console.log("\nSetup done. Next: npm run seed");
await client.close();
