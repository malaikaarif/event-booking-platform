import express from "express";
import { client, db } from "./db.js";
import { authRoutes } from "./auth.js";
import { statusRoutes } from "./status.js";
import { eventRoutes } from "./events.js"; // Aleena: events, seats, organizer edit
import { bookingRoutes } from "./bookings.js"; // Aleena: book (transaction), my bookings, cancel
import { reviewRoutes } from "./reviews.js"; // Aleena: reviews
import { analyticsRoutes } from "./analytics.js"; // Iqra: reports and summary
import { blockOperators } from "./security.js"; // Iqra: NoSQL injection guard
import { demoRoutes } from "./demo.js"; // Iqra: injection demo
import { AppError } from "./util.js";

const app = express();
app.use(express.json()); // read JSON request bodies
app.use(blockOperators); // must run before every route
app.use("/api", authRoutes); // register, login, me
app.use("/api", eventRoutes);
app.use("/api", bookingRoutes);
app.use("/api", reviewRoutes);

app.use("/api", statusRoutes); // admin only
app.use("/api", analyticsRoutes); // admin only
app.use("/api", demoRoutes); // off unless DEMO_ROUTES=on

app.get("/api/health", async (req, res) => {
  const info = await db.command({ hello: 1 });
  res.json({ ok: true, replicaSet: info.setName });
});

// one place that turns errors into JSON the UI can show (Express 5 sends async errors here)
app.use((err, req, res, next) => {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.code, message: err.message });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "BAD_JSON", message: "Request body is not valid JSON" });
  console.error(err);
  res.status(500).json({ error: "SERVER_ERROR", message: "Something went wrong on the server" });
});

await client.connect();
await db.collection("users").createIndex({ email: 1 }, { unique: true }); // one account per email
app.listen(3000, () => console.log("API on http://localhost:3000"));