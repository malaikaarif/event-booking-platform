// Iqra: NoSQL injection DEMO. This route is unsafe ON PURPOSE, to show the attack next to the real login.
// It exists only when DEMO_ROUTES=on is in .env, only answers this computer, and never gives a token.
import { Router } from "express";
import { db } from "./db.js";

export const demoEnabled = process.env.DEMO_ROUTES === "on";
export const VULNERABLE_PATH = "/api/demo/vulnerable-login";
export const demoRoutes = Router();

const LOCAL = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

if (demoEnabled) {
  demoRoutes.post("/demo/vulnerable-login", async (req, res) => {
    if (!LOCAL.includes(req.socket.remoteAddress)) return res.status(403).json({ error: "FORBIDDEN", message: "Local demo only" });
    // THE BUG: the request body goes straight into the query, so {"$ne": null} matches any user
    const user = await db.collection("users").findOne(
      { email: req.body?.email, passwordHash: req.body?.password },
      { projection: { _id: 0, name: 1, email: 1, role: 1 } }
    );
    if (!user) return res.status(401).json({ error: "BAD_LOGIN", message: "No matching user" });
    res.json({ warning: "Logged in without knowing any password", user });
  });
}
