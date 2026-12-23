import { Router } from "express";
import { db } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { CATEGORIES, priceTiers } from "./pricing.js";
import { AppError, oid, need, isStr, queryStr } from "./util.js";

export const eventRoutes = Router();

const events = db.collection("events");
const publicEvents = db.collection("publicEvents"); // VIEW: only published events, private fields hidden
const seatClaims = db.collection("seatClaims");

const TZ = "Asia/Karachi";

// shape an event the way the React pages expect it (id, date, time, venue text, price, image)
function toUi(e) {
  const tier = (label) => e.priceTiers.find((t) => t.label === label)?.price;
  return {
    id: e._id.toString(),
    title: e.title,
    category: e.category,
    city: e.city,
    venue: `${e.venue.name}, ${e.city}`,
    date: e.startsAt.toLocaleDateString("en-CA", { timeZone: TZ }), // 2026-12-28
    time: e.startsAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " "), // 7:00 PM
    startsAt: e.startsAt,
    price: tier("Regular"),
    vipPrice: tier("VIP"),
    image: e.imageUrl?.replace(".jpg", ["", "2", "3"][[...String(e._id)].reduce((s, c) => s + c.charCodeAt(0), 0) % 3] + ".jpg"),
    description: e.description,
    capacity: e.capacity,
    seatsAvailable: e.seatsAvailable,
    ratingAvg: e.ratingAvg,
    ratingCount: e.ratingCount,
    status: e.status,
    version: e.version, // needed for the optimistic-concurrency edit
  };
}

// categories for the filter buttons
eventRoutes.get("/categories", (req, res) => res.json(["All", ...CATEGORIES]));

// list: filter, search, sort, page
eventRoutes.get("/events", async (req, res) => {
  const city = queryStr(req.query.city, "city");
  const category = queryStr(req.query.category, "category");
  const q = queryStr(req.query.q, "q");
  const sort = queryStr(req.query.sort, "sort") ?? "date";
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 24));

  const filter = { startsAt: { $gte: new Date() } }; // upcoming only
  if (city) filter.city = city;
  if (category && category !== "All") filter.category = category;

  // $text does not work on a view, so search reads the events collection directly
  // (with the same rules as the view: published only, private fields hidden)
  let source = publicEvents;
  let options = {};
  if (q) {
    source = events;
    filter.status = "published";
    filter.$text = { $search: q };
    options = { projection: { organizerId: 0 } };
  }

  // "priceTiers.price" is a multikey path: ascending uses the Regular price, descending the VIP price.
  // VIP is always 1.5 x Regular, so both give the same order of events
  const sorts = {
    date: { startsAt: 1, _id: 1 },
    low: { "priceTiers.price": 1, startsAt: 1 },
    high: { "priceTiers.price": -1, startsAt: 1 },
  };
  need(sorts[sort], "sort must be date, low or high");

  const [items, total] = await Promise.all([
    source.find(filter, options).sort(sorts[sort]).skip((page - 1) * limit).limit(limit).toArray(),
    source.countDocuments(filter),
  ]);
  res.json({ items: items.map(toUi), total, page, limit });
});

// one event
eventRoutes.get("/events/:id", async (req, res) => {
  const e = await publicEvents.findOne({ _id: oid(req.params.id) });
  if (!e) throw new AppError(404, "NOT_FOUND", "Event not found");
  res.json(toUi(e));
});

// seats already taken, for the seat map
eventRoutes.get("/events/:id/seats", async (req, res) => {
  const eventId = oid(req.params.id);
  const e = await publicEvents.findOne({ _id: eventId }, { projection: { capacity: 1, seatsAvailable: 1 } });
  if (!e) throw new AppError(404, "NOT_FOUND", "Event not found");
  const claims = await seatClaims.find({ eventId }, { projection: { seat: 1, _id: 0 } }).toArray();
  res.json({ taken: claims.map((c) => c.seat), capacity: e.capacity, seatsAvailable: e.seatsAvailable });
});

// ---- organizer / admin: create, edit, cancel an event ----

eventRoutes.post("/events", requireAuth, requireRole("organizer", "admin"), async (req, res) => {
  const b = req.body ?? {};
  need(isStr(b.title, 120), "title is required (max 120 characters)");
  need(isStr(b.description, 1000), "description is required (max 1000 characters)");
  need(CATEGORIES.includes(b.category), `category must be one of ${CATEGORIES.join(", ")}`);
  need(isStr(b.city, 50), "city is required");
  need(isStr(b.venueName, 100), "venueName is required");
  const startsAt = new Date(b.startsAt);
  need(typeof b.startsAt === "string" && !isNaN(startsAt) && startsAt > new Date(), "startsAt must be a future date (ISO text)");
  need(Number.isFinite(b.price) && b.price >= 0 && b.price <= 1000000, "price must be a number");

  const doc = {
    title: b.title.trim(),
    description: b.description.trim(),
    category: b.category,
    city: b.city.trim(),
    venue: { name: b.venueName.trim(), address: b.city.trim() },
    startsAt,
    priceTiers: priceTiers(b.price),
    capacity: 80,
    seatsAvailable: 80,
    imageUrl: `/images/${b.category.toLowerCase()}.jpg`,
    organizerId: oid(req.user.id),
    status: "published",
    ratingAvg: 0,
    ratingCount: 0,
    version: 1,
    createdAt: new Date(),
  };
  const r = await events.insertOne(doc);
  res.status(201).json(toUi({ ...doc, _id: r.insertedId }));
});

// optimistic concurrency: the caller sends the version it read.
// If someone else saved first, the version no longer matches and nothing is changed (409).
eventRoutes.put("/events/:id", requireAuth, requireRole("organizer", "admin"), async (req, res) => {
  const _id = oid(req.params.id);
  const b = req.body ?? {};
  need(Number.isInteger(b.version), "version is required (send the version you loaded)");

  const set = {};
  if (b.title !== undefined) { need(isStr(b.title, 120), "bad title"); set.title = b.title.trim(); }
  if (b.description !== undefined) { need(isStr(b.description, 1000), "bad description"); set.description = b.description.trim(); }
  if (b.category !== undefined) { need(CATEGORIES.includes(b.category), "bad category"); set.category = b.category; }
  if (b.price !== undefined) { need(Number.isFinite(b.price) && b.price >= 0 && b.price <= 1000000, "bad price"); set.priceTiers = priceTiers(b.price); }
  if (b.startsAt !== undefined) {
    const d = new Date(b.startsAt);
    need(typeof b.startsAt === "string" && !isNaN(d) && d > new Date(), "startsAt must be a future date");
    set.startsAt = d;
  }
  need(Object.keys(set).length > 0, "nothing to update");

  const filter = { _id, version: b.version };
  if (req.user.role === "organizer") filter.organizerId = oid(req.user.id); // organizers edit only their own events
  const updated = await events.findOneAndUpdate(filter, { $set: set, $inc: { version: 1 } }, { returnDocument: "after" });
  if (updated) return res.json(toUi(updated));

  // nothing matched: find out why
  const current = await events.findOne({ _id }, { projection: { organizerId: 1, version: 1 } });
  if (!current) throw new AppError(404, "NOT_FOUND", "Event not found");
  if (req.user.role === "organizer" && !current.organizerId.equals(oid(req.user.id))) throw new AppError(403, "FORBIDDEN", "Not your event");
  throw new AppError(409, "VERSION_CONFLICT", `Someone else changed this event. Reload it (current version ${current.version}).`);
});

// "delete" = cancel: the event disappears from the view, old bookings keep their history
eventRoutes.delete("/events/:id", requireAuth, requireRole("organizer", "admin"), async (req, res) => {
  const filter = { _id: oid(req.params.id) };
  if (req.user.role === "organizer") filter.organizerId = oid(req.user.id);
  const r = await events.updateOne(filter, { $set: { status: "cancelled" }, $inc: { version: 1 } });
  if (r.matchedCount === 0) throw new AppError(404, "NOT_FOUND", "Event not found");
  res.json({ ok: true });
});
