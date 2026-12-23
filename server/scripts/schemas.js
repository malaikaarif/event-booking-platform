// $jsonSchema validators: the database itself rejects wrong documents.
// Used by setup.js (collMod / createCollection) and by check-seed-data.js (offline check).
// Numeric fields use bsonType "number" so int, long and double are all accepted.
import { CATEGORIES, PAYMENT_METHODS } from "../src/pricing.js";

const SEAT_PATTERN = "^[A-H]([1-9]|10)$";

export const validators = {
  users: {
    $jsonSchema: {
      bsonType: "object",
      required: ["name", "email", "passwordHash", "role", "createdAt"],
      properties: {
        name: { bsonType: "string", minLength: 1 },
        email: { bsonType: "string", minLength: 3 },
        passwordHash: { bsonType: "string" },
        role: { enum: ["customer", "organizer", "admin"] },
        createdAt: { bsonType: "date" },
      },
    },
  },

  events: {
    $jsonSchema: {
      bsonType: "object",
      required: ["title", "description", "category", "city", "venue", "startsAt", "priceTiers", "capacity", "seatsAvailable", "organizerId", "status", "ratingAvg", "ratingCount", "version", "createdAt"],
      properties: {
        title: { bsonType: "string", minLength: 1, maxLength: 120 },
        description: { bsonType: "string" },
        category: { enum: CATEGORIES },
        city: { bsonType: "string" },
        venue: { bsonType: "object", required: ["name", "address"], properties: { name: { bsonType: "string" }, address: { bsonType: "string" } } },
        startsAt: { bsonType: "date" },
        priceTiers: {
          bsonType: "array",
          minItems: 1,
          items: { bsonType: "object", required: ["label", "price"], properties: { label: { enum: ["Regular", "VIP"] }, price: { bsonType: "number", minimum: 0 } } },
        },
        capacity: { bsonType: "number", minimum: 1 },
        seatsAvailable: { bsonType: "number", minimum: 0 }, // the database refuses a negative seat count
        imageUrl: { bsonType: "string" },
        organizerId: { bsonType: "objectId" },
        status: { enum: ["draft", "published", "cancelled"] },
        ratingAvg: { bsonType: "number", minimum: 0, maximum: 5 },
        ratingCount: { bsonType: "number", minimum: 0 },
        version: { bsonType: "number", minimum: 1 },
        createdAt: { bsonType: "date" },
      },
    },
  },

  bookings: {
    $jsonSchema: {
      bsonType: "object",
      required: ["userId", "eventId", "eventTitle", "eventStartsAt", "seats", "quantity", "subtotal", "serviceFee", "totalAmount", "status", "payment", "createdAt"],
      properties: {
        userId: { bsonType: "objectId" },
        eventId: { bsonType: "objectId" },
        eventTitle: { bsonType: "string" },
        eventStartsAt: { bsonType: "date" },
        eventVenue: { bsonType: "string" },
        eventImageUrl: { bsonType: "string" },
        eventCity: { bsonType: "string" },
        eventCategory: { enum: CATEGORIES },
        seats: { bsonType: "array", minItems: 1, maxItems: 6, items: { bsonType: "string", pattern: SEAT_PATTERN } },
        quantity: { bsonType: "number", minimum: 1, maximum: 6 },
        subtotal: { bsonType: "number", minimum: 0 },
        serviceFee: { bsonType: "number", minimum: 0 },
        totalAmount: { bsonType: "number", minimum: 0 },
        status: { enum: ["confirmed", "cancelled"] },
        payment: {
          bsonType: "object",
          required: ["method", "amount", "status"],
          properties: {
            method: { enum: PAYMENT_METHODS },
            amount: { bsonType: "number", minimum: 0 },
            status: { enum: ["paid", "refunded"] },
            paidAt: { bsonType: "date" },
          },
        },
        createdAt: { bsonType: "date" },
      },
    },
  },

  seatClaims: {
    $jsonSchema: {
      bsonType: "object",
      required: ["eventId", "seat", "bookingId", "userId", "createdAt"],
      properties: {
        eventId: { bsonType: "objectId" },
        seat: { bsonType: "string", pattern: SEAT_PATTERN },
        bookingId: { bsonType: "objectId" },
        userId: { bsonType: "objectId" },
        createdAt: { bsonType: "date" },
      },
    },
  },

  reviews: {
    $jsonSchema: {
      bsonType: "object",
      required: ["eventId", "userId", "rating", "createdAt"],
      properties: {
        eventId: { bsonType: "objectId" },
        userId: { bsonType: "objectId" },
        rating: { bsonType: "number", minimum: 1, maximum: 5 },
        comment: { bsonType: "string" },
        createdAt: { bsonType: "date" },
      },
    },
  },
};
