// Fills the database with demo data. Run setup first:  npm run setup   then:  npm run seed
// It REPLACES events, bookings, seat claims, reviews and the seeded users (marked seed:true).
// Real accounts (for example the admin) are never deleted.
import { MongoClient } from "mongodb";
import bcrypt from "bcrypt";
import { generate, LAST_SEAT } from "./seed-data.js";

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db();

// setup.js must have created the collections (bookings is sharded on the cluster: never re-created here)
const have = (await db.listCollections().toArray()).map((c) => c.name);
for (const name of ["users", "events", "bookings", "seatClaims", "reviews"]) {
  if (!have.includes(name)) {
    console.error(`Collection "${name}" is missing. Run: npm run setup`);
    process.exit(1);
  }
}

console.log("Preparing data (this takes a few seconds)...");
// one bcrypt hash per password, shared by all users with that password (hashing 2000 times would be slow)
const hashes = {
  customer: await bcrypt.hash("password123", 10),
  demoCustomer: await bcrypt.hash("customer123", 10),
  organizer: await bcrypt.hash("organizer123", 10),
};
const data = generate({ hashes });

// admin: created only if missing, never overwritten (on the cluster Malaika's admin already exists)
const admin = await db.collection("users").updateOne(
  { email: "admin@evento.test" },
  { $setOnInsert: { name: "Admin", email: "admin@evento.test", passwordHash: await bcrypt.hash("admin12345", 10), role: "admin", createdAt: new Date() } },
  { upsert: true }
);
console.log(admin.upsertedCount ? "Admin created: admin@evento.test / admin12345" : "Admin already exists (kept as it is)");

console.log("Clearing old demo data...");
await db.collection("bookings").deleteMany({});
await db.collection("seatClaims").deleteMany({});
await db.collection("reviews").deleteMany({});
await db.collection("events").deleteMany({});
await db.collection("users").deleteMany({ seed: true });

// insert in batches; unordered so one batch is not blocked by a single problem
async function load(name, docs, size = 2000) {
  for (let i = 0; i < docs.length; i += size) {
    await db.collection(name).insertMany(docs.slice(i, i + size), { ordered: false });
    process.stdout.write(`\r  ${name}: ${Math.min(i + size, docs.length)} / ${docs.length}   `);
  }
  console.log();
}
console.log("Inserting...");
await load("users", data.users);
await load("events", data.events);
await load("bookings", data.bookings);
await load("seatClaims", data.seatClaims);
await load("reviews", data.reviews);

const published = data.events.filter((e) => e.status === "published").length;
console.log(`
Done.
  users ${data.users.length}, events ${data.events.length} (${published} published), bookings ${data.bookings.length},
  seat claims ${data.seatClaims.length}, reviews ${data.reviews.length}
Logins (password in brackets):
  admin@evento.test (admin12345)   organizer@evento.test (organizer123)
  customer@evento.test (customer123)   user0001@evento.test ... user2000@evento.test (password123)
Concurrency demo event: "${data.lastSeatEvent.title}", only seat ${LAST_SEAT} is free.
Next: npm start   then   npm run test:concurrency`);
await client.close();
