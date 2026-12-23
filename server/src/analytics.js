// Iqra: admin analytics. Every route needs a logged-in admin.
// All pipelines are fixed here. The only user input is "limit", which is checked to be a small whole number.
import { Router } from "express";
import { db } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { need, queryStr } from "./util.js";

export const analyticsRoutes = Router();

const bookings = db.collection("bookings");
const events = db.collection("events");
const reviews = db.collection("reviews");
const summary = db.collection("mvEventSales"); // materialized view

const TZ = "Asia/Karachi";
const adminOnly = [requireAuth, requireRole("admin")];
// cancelled bookings are refunded, so they never count as sales
const CONFIRMED = { $match: { status: "confirmed" } };
const SALES = { bookings: { $sum: 1 }, ticketsSold: { $sum: "$quantity" }, revenue: { $sum: "$totalAmount" } };
const percent = (part, whole) => ({
  $cond: [{ $gt: [whole, 0] }, { $round: [{ $multiply: [{ $divide: [part, whole] }, 100] }, 2] }, 0],
});

// ?limit=5 (1 to 100)
function readLimit(req, fallback = 10) {
  const text = queryStr(req.query.limit, "limit");
  if (text === undefined) return fallback;
  need(/^\d{1,3}$/.test(text) && Number(text) >= 1 && Number(text) <= 100, "limit must be a number from 1 to 100");
  return Number(text);
}

// add one admin-only GET report: the pipeline is built here and the result sent as JSON
function report(path, collection, pipeline) {
  analyticsRoutes.get(path, ...adminOnly, async (req, res) => {
    res.json(await collection.aggregate(pipeline(req), { allowDiskUse: true }).toArray());
  });
}

// bookings keep a copy of the event's category and city, so no $lookup is needed
const salesBy = (field, name) => () => [
  CONFIRMED,
  { $group: { _id: { $ifNull: [field, "Unknown"] }, ...SALES } },
  { $sort: { revenue: -1, _id: 1 } },
  { $project: { _id: 0, [name]: "$_id", bookings: 1, ticketsSold: 1, revenue: 1 } },
];
report("/admin/analytics/revenue-by-category", bookings, salesBy("$eventCategory", "category"));
report("/admin/analytics/bookings-by-city", bookings, salesBy("$eventCity", "city"));

report("/admin/analytics/top-events", bookings, (req) => [
  CONFIRMED,
  { $group: { _id: "$eventId", title: { $last: "$eventTitle" }, ...SALES } },
  { $sort: { ticketsSold: -1, revenue: -1, _id: 1 } },
  { $limit: readLimit(req, 5) }, // top 5 unless ?limit= says otherwise
  { $project: { _id: 0, eventId: "$_id", title: 1, bookings: 1, ticketsSold: 1, revenue: 1 } },
]);

// fullest published events first
report("/admin/analytics/occupancy", events, (req) => [
  { $match: { status: "published" } },
  { $set: { ticketsSold: { $subtract: ["$capacity", "$seatsAvailable"] } } },
  { $set: { occupancyPercent: percent("$ticketsSold", "$capacity") } },
  { $sort: { occupancyPercent: -1, _id: 1 } },
  { $limit: readLimit(req, 20) },
  { $project: { _id: 0, eventId: "$_id", title: 1, city: 1, category: 1, capacity: 1, seatsAvailable: 1, ticketsSold: 1, occupancyPercent: 1 } },
]);

// which hour of the day (Pakistan time) people book most
const peakHours = () => [
  CONFIRMED,
  { $group: { _id: { $hour: { date: "$createdAt", timezone: TZ } }, ...SALES } },
  { $sort: { bookings: -1, _id: 1 } },
  { $project: { _id: 0, hour: "$_id", bookings: 1, ticketsSold: 1, revenue: 1 } },
];
report("/admin/analytics/peak-hours", bookings, peakHours);
report("/admin/analytics/peak-booking-hours", bookings, peakHours); // older name, same report

report("/admin/analytics/revenue-by-month", bookings, () => [
  CONFIRMED,
  { $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m", timezone: TZ } }, ...SALES } },
  { $sort: { _id: 1 } },
  { $project: { _id: 0, month: "$_id", bookings: 1, ticketsSold: 1, revenue: 1 } },
]);

report("/admin/analytics/average-ratings", reviews, (req) => [
  { $group: { _id: "$eventId", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
  { $sort: { averageRating: -1, reviewCount: -1, _id: 1 } },
  { $limit: readLimit(req) },
  { $lookup: { from: "events", localField: "_id", foreignField: "_id", pipeline: [{ $project: { title: 1 } }], as: "event" } },
  { $project: { _id: 0, eventId: "$_id", title: { $first: "$event.title" }, averageRating: { $round: ["$averageRating", 2] }, reviewCount: 1 } },
]);

report("/admin/analytics/top-spenders", bookings, (req) => [
  CONFIRMED,
  { $group: { _id: "$userId", ...SALES } },
  { $sort: { revenue: -1, _id: 1 } },
  { $limit: readLimit(req) },
  // only name and email, never the password hash
  { $lookup: { from: "users", localField: "_id", foreignField: "_id", pipeline: [{ $project: { _id: 0, name: 1, email: 1 } }], as: "user" } },
  { $project: { _id: 0, userId: "$_id", name: { $first: "$user.name" }, email: { $first: "$user.email" }, bookings: 1, ticketsSold: 1, revenue: 1 } },
]);

// ---- materialized view ----
// One document per event: all events, plus the totals of their confirmed bookings.
// $merge replaces the document with the same _id, so refreshing twice never doubles a number.
// the live calculation; refresh saves its result, the speed comparison only runs it
export const salesPipeline = (refreshedAt) => [
  { $project: { title: 1, category: 1, city: 1, status: 1, capacity: 1, isEvent: { $literal: true } } },
  { $unionWith: { coll: "bookings", pipeline: [CONFIRMED, { $group: { _id: "$eventId", ...SALES } }] } },
  { $group: {
    _id: "$_id",
    isEvent: { $max: "$isEvent" },
    title: { $max: "$title" }, category: { $max: "$category" }, city: { $max: "$city" },
    status: { $max: "$status" }, capacity: { $max: "$capacity" },
    bookings: { $sum: "$bookings" }, ticketsSold: { $sum: "$ticketsSold" }, revenue: { $sum: "$revenue" },
  } },
  { $match: { isEvent: true } }, // drop bookings whose event no longer exists
  { $set: { occupancyPercent: percent("$ticketsSold", "$capacity"), refreshedAt } },
  { $unset: "isEvent" },
];

export async function refreshSummary() {
  const refreshedAt = new Date();
  await events.aggregate([
    ...salesPipeline(refreshedAt),
    { $merge: { into: "mvEventSales", on: "_id", whenMatched: "replace", whenNotMatched: "insert" } },
  ], { allowDiskUse: true }).toArray();
  // remove rows of events that were deleted (for example after npm run seed)
  await summary.deleteMany({ refreshedAt: { $lt: refreshedAt } });
  return { refreshedAt, events: await summary.countDocuments() };
}

analyticsRoutes.post("/admin/refresh-summary", ...adminOnly, async (req, res) => {
  res.json({ ok: true, ...(await refreshSummary()) });
});

// reads only the saved summary: fast, but as old as the last refresh
analyticsRoutes.get("/admin/summary", ...adminOnly, async (req, res) => {
  const [result] = await summary.aggregate([
    { $facet: {
      totals: [
        { $group: { _id: null, events: { $sum: 1 }, bookings: { $sum: "$bookings" }, ticketsSold: { $sum: "$ticketsSold" }, revenue: { $sum: "$revenue" }, refreshedAt: { $max: "$refreshedAt" } } },
        { $project: { _id: 0 } },
      ],
      topEvents: [{ $sort: { revenue: -1, _id: 1 } }, { $limit: readLimit(req) }],
    } },
  ]).toArray();
  res.json({
    totals: result.totals[0] ?? { events: 0, bookings: 0, ticketsSold: 0, revenue: 0, refreshedAt: null },
    topEvents: result.topEvents,
  });
});
