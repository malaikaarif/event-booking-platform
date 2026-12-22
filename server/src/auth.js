import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { ObjectId } from "mongodb";
import { db } from "./db.js";

export const authRoutes = Router();
const users = db.collection("users");

// send back a token (valid 1 day) and safe user fields, never the hash
function reply(res, status, u) {
  const user = { id: u._id.toString(), name: u.name, email: u.email, role: u.role };
  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1d" });
  res.status(status).json({ token, user });
}
const fail = (res, status, error, message) => res.status(status).json({ error, message });

authRoutes.post("/auth/register", async (req, res) => {
  const { name, email, password } = req.body ?? {};
  // only strings: blocks NoSQL injection such as {"$ne": null}
  if (![name, email, password].every((v) => typeof v === "string") || !name.trim() || !email.includes("@") || password.length < 8)
    return fail(res, 400, "BAD_INPUT", "Name, valid email and 8+ character password required");
  const user = { name: name.trim(), email: email.trim().toLowerCase(), passwordHash: await bcrypt.hash(password, 10), role: "customer", createdAt: new Date() };
  try {
    const r = await users.insertOne(user); // unique index rejects a repeated email
    reply(res, 201, { ...user, _id: r.insertedId });
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, "EMAIL_TAKEN", "Email already registered");
    throw e;
  }
});

authRoutes.post("/auth/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") return fail(res, 400, "BAD_INPUT", "Email and password required");
  const u = await users.findOne({ email: email.trim().toLowerCase() });
  if (!u || !(await bcrypt.compare(password, u.passwordHash))) return fail(res, 401, "BAD_LOGIN", "Wrong email or password");
  reply(res, 200, u);
});

// middleware: the team puts this before any protected route
export function requireAuth(req, res, next) {
  try {
    req.user = jwt.verify((req.headers.authorization ?? "").replace("Bearer ", ""), process.env.JWT_SECRET);
    next();
  } catch {
    fail(res, 401, "NO_AUTH", "Please log in");
  }
}
// middleware: allow only some roles, e.g. requireRole("admin")
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : fail(res, 403, "FORBIDDEN", "Not allowed");

authRoutes.get("/me", requireAuth, async (req, res) => {
  const u = await users.findOne({ _id: new ObjectId(req.user.id) }, { projection: { passwordHash: 0 } });
  res.json(u);
});
