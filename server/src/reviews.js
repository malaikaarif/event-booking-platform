// Event reviews (section 11): anyone can read, a logged-in customer can add one per event.
import { Router } from "express";
import { client, db } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { AppError, oid, need, isStr } from "./util.js";

export const reviewRoutes = Router();
const events = db.collection("events");
const reviews = db.collection("reviews");

// list, newest first (uses the index {eventId: 1, createdAt: -1})
reviewRoutes.get("/events/:id/reviews", async (req, res) => {
  const eventId = oid(req.params.id);
  const list = await reviews.aggregate([
    { $match: { eventId } },
    { $sort: { createdAt: -1 } },
    { $limit: 50 },
    // join only the reviewer's name, never email or password hash
    { $lookup: { from: "users", localField: "userId", foreignField: "_id", pipeline: [{ $project: { name: 1 } }], as: "user" } },
  ]).toArray();
  res.json(list.map((r) => ({ id: r._id, name: r.user[0]?.name ?? "User", rating: r.rating, comment: r.comment ?? "", createdAt: r.createdAt })));
});

// add: the review and the event's average change together (transaction)
reviewRoutes.post("/events/:id/reviews", requireAuth, requireRole("customer"), async (req, res) => {
  const eventId = oid(req.params.id);
  const { rating, comment } = req.body ?? {};
  need(Number.isInteger(rating) && rating >= 1 && rating <= 5, "rating must be a whole number from 1 to 5");
  need(comment === undefined || comment === "" || isStr(comment, 500), "comment must be text (max 500 characters)");

  const review = { eventId, userId: oid(req.user.id), rating, comment: (comment ?? "").trim(), createdAt: new Date() };
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      // pipeline update: new average is computed inside the database from the old values
      const r = await events.updateOne(
        { _id: eventId, status: "published" },
        [{ $set: {
          ratingAvg: { $round: [{ $divide: [{ $add: [{ $multiply: ["$ratingAvg", "$ratingCount"] }, rating] }, { $add: ["$ratingCount", 1] }] }, 2] },
          ratingCount: { $add: ["$ratingCount", 1] },
        } }],
        { session });
      if (r.matchedCount === 0) throw new AppError(404, "NOT_FOUND", "Event not found");
      await reviews.insertOne({ ...review }, { session });
    });
  } catch (e) {
    // unique index {eventId, userId}: second review by the same user, whole transaction is undone
    if (e.code === 11000) throw new AppError(409, "ALREADY_REVIEWED", "You already reviewed this event");
    throw e;
  } finally {
    await session.endSession();
  }
  res.status(201).json({ ok: true });
});