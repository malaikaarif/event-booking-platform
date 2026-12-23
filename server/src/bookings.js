import { Router } from "express";
import { ObjectId } from "mongodb";
import { client, db } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { SEAT_RE, MAX_SEATS, PAYMENT_METHODS, priceBooking } from "./pricing.js";
import { AppError, oid, need } from "./util.js";

export const bookingRoutes = Router();

const events = db.collection("events");
const bookings = db.collection("bookings"); // sharded on hashed userId
const seatClaims = db.collection("seatClaims"); // one document per booked seat, unique {eventId, seat}

const TZ = "Asia/Karachi";

// shape a booking for the React pages
function toUi(b) {
  return {
    bookingId: b._id.toString(),
    eventId: b.eventId.toString(),
    eventTitle: b.eventTitle,
    date: b.eventStartsAt.toLocaleDateString("en-CA", { timeZone: TZ }),
    time: b.eventStartsAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " "),
    venue: b.eventVenue,
    image: b.eventImageUrl,
    seats: b.seats,
    quantity: b.quantity,
    subtotal: b.subtotal,
    serviceFee: b.serviceFee,
    total: b.totalAmount,
    status: b.status,
    payment: { method: b.payment.method, status: b.payment.status },
    createdAt: b.createdAt,
  };
}

// the options every transaction here uses
const TXN = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } };

// duplicate key (E11000) from the unique index on seatClaims
const isDuplicate = (e) => e?.code === 11000 || e?.writeErrors?.some((w) => w.code === 11000);

// ---- book seats ----
// Three writes must succeed together or not at all:
//   1) take the seats off the counter   2) claim each seat   3) create the booking
// Double booking is stopped twice: the conditional update (seatsAvailable >= n)
// and the unique index {eventId, seat} on seatClaims.
bookingRoutes.post("/bookings", requireAuth, requireRole("customer"), async (req, res) => {
  const { eventId: rawEventId, seats, payment } = req.body ?? {};
  const eventId = oid(rawEventId);
  need(
    Array.isArray(seats) && seats.length >= 1 && seats.length <= MAX_SEATS &&
      seats.every((s) => typeof s === "string" && SEAT_RE.test(s)) && new Set(seats).size === seats.length,
    `choose 1 to ${MAX_SEATS} different seats (A1 to H10)`
  );
  need(typeof payment?.method === "string" && PAYMENT_METHODS.includes(payment.method), "payment method must be card, jazzcash or easypaisa");

  const userId = oid(req.user.id);
  const bookingId = new ObjectId(); // made up front so the seat claims can point to the booking
  let booking;

  const session = client.startSession();
  try {
    // withTransaction retries by itself on temporary errors (for example two people writing the same event at once)
    await session.withTransaction(async () => {
      // read the event inside the transaction so the price and the seat count come from one snapshot
      const ev = await events.findOne({ _id: eventId, status: "published" }, { session });
      if (!ev) throw new AppError(404, "NOT_FOUND", "Event not found");
      if (ev.startsAt <= new Date()) throw new AppError(400, "EVENT_STARTED", "This event has already started");

      const n = seats.length;
      const money = priceBooking(ev.priceTiers, seats); // server calculates the total

      // 1) atomic check-and-take: only succeeds if enough seats remain
      const r = await events.updateOne(
        { _id: eventId, status: "published", seatsAvailable: { $gte: n } },
        { $inc: { seatsAvailable: -n } },
        { session }
      );
      if (r.modifiedCount !== 1) throw new AppError(409, "SOLD_OUT", "Not enough seats left for this event");

      const now = new Date();
      // 2) claim every seat: the unique index rejects a seat somebody else already holds
      await seatClaims.insertMany(
        seats.map((seat) => ({ eventId, seat, bookingId, userId, createdAt: now })),
        { session }
      );

      // 3) the booking itself (payment is embedded; no card data is ever stored)
      booking = {
        _id: bookingId,
        userId,
        eventId,
        eventTitle: ev.title, // snapshot copies: My Bookings needs no lookup
        eventStartsAt: ev.startsAt,
        eventVenue: `${ev.venue.name}, ${ev.city}`,
        eventImageUrl: ev.imageUrl,
        eventCity: ev.city,
        eventCategory: ev.category,
        seats,
        quantity: n,
        ...money,
        status: "confirmed",
        payment: { method: payment.method, amount: money.totalAmount, status: "paid", paidAt: now },
        createdAt: now,
      };
      await bookings.insertOne(booking, { session });
    }, TXN);
  } catch (e) {
    if (isDuplicate(e)) throw new AppError(409, "SEAT_TAKEN", "One of these seats was just taken. Please pick other seats.");
    throw e;
  } finally {
    await session.endSession();
  }
  res.status(201).json(toUi(booking));
});

// ---- my bookings (targeted to one shard because the filter has the shard key userId) ----
bookingRoutes.get("/bookings/mine", requireAuth, requireRole("customer"), async (req, res) => {
  const list = await bookings.find({ userId: oid(req.user.id) }).sort({ createdAt: -1 }).limit(100).toArray();
  res.json(list.map(toUi));
});

// ---- cancel: the reverse transaction (booking status, release seats, give the seats back to the counter) ----
bookingRoutes.post("/bookings/:id/cancel", requireAuth, requireRole("customer"), async (req, res) => {
  const _id = oid(req.params.id);
  const userId = oid(req.user.id); // always in the filter: it is the shard key and it stops cancelling other people's bookings

  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const b = await bookings.findOne({ _id, userId }, { session });
      if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found");
      if (b.status !== "confirmed") throw new AppError(409, "ALREADY_CANCELLED", "This booking is already cancelled");
      if (b.eventStartsAt <= new Date()) throw new AppError(400, "EVENT_STARTED", "This event has already started");

      await bookings.updateOne({ _id, userId, status: "confirmed" }, { $set: { status: "cancelled", "payment.status": "refunded" } }, { session });
      await seatClaims.deleteMany({ bookingId: _id }, { session });
      await events.updateOne({ _id: b.eventId }, { $inc: { seatsAvailable: b.quantity } }, { session });
    }, TXN);
  } finally {
    await session.endSession();
  }
  res.json({ ok: true, bookingId: _id.toString(), status: "cancelled" });
});
