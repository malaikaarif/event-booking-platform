// Iqra: NoSQL injection guard for every request.
// MongoDB operators start with "$" (for example {"$ne": null}). No normal request needs such a key,
// so any request that has one is refused before it reaches a route.
// Routes still check the type of every value (second line of defence).
import { AppError } from "./util.js";
import { demoEnabled, VULNERABLE_PATH } from "./demo.js";

// "$ne", "a.b" and the URL form "email[$ne]" are refused
const badKey = (key) => key.startsWith("$") || key.includes("[$") || key.includes(".");

function hasBadKey(value, depth = 0) {
  if (value === null || typeof value !== "object") return false;
  if (depth > 8) return true; // no real request is nested this deeply
  return Object.entries(value).some(([k, v]) => badKey(k) || hasBadKey(v, depth + 1));
}

export function blockOperators(req, res, next) {
  if (demoEnabled && req.path === VULNERABLE_PATH) return next(); // the one route left open on purpose
  if (hasBadKey(req.body) || hasBadKey(req.query)) throw new AppError(400, "BAD_INPUT", "MongoDB operators are not allowed");
  next();
}
