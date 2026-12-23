import { ObjectId } from "mongodb";

// an error that carries the HTTP status and a short code for the UI
export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// turn a 24-character hex string into an ObjectId, reject anything else
// (own regex, because ObjectId.isValid accepts some odd inputs)
export function oid(value) {
  if (typeof value === "string" && /^[a-f\d]{24}$/i.test(value)) return new ObjectId(value);
  throw new AppError(400, "BAD_ID", "Invalid id");
}

// throw a 400 when a rule is broken
export function need(condition, message) {
  if (!condition) throw new AppError(400, "BAD_INPUT", message);
}

// non-empty string within a length limit
export const isStr = (v, max = 200) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

// query-string value: only a plain string is allowed.
// ?city[$ne]=x arrives as an object, so this blocks NoSQL injection through the URL
export function queryStr(v, name) {
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new AppError(400, "BAD_INPUT", `${name} must be text`);
  return v.trim() || undefined;
}
